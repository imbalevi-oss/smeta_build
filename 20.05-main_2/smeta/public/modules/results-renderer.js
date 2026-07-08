// public/modules/results-renderer.js
// Рендеринг результатов анализа (с поддержкой всех деталей, группировка по типам)

import { AppState, updateState } from './state.js';
import { safeArray, safeNumber, escapeHtml, formatNumber, getProblemReason, safeString } from '../utils/helpers.js';

let activePopup = null;

// ================================================================
// ========== ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ ДЛЯ ISSUES ==========
// ================================================================

/**
 * Приоритеты проблем (0 — самый высокий)
 */
const ISSUE_PRIORITY = {
    'restoration': 0,
    'forbidden': 1,
    'trigger_blocked': 2,
    'not_found': 3,
    'coefficient_mismatch': 4,
    'multiple_coefficients': 5,
    'trigger_required': 6,
    'text': 7,
    'warning_general': 8,
    'comment': 9
};

/**
 * Собирает все проблемы для одной позиции (если их нет)
 */
function collectIssuesForPosition(pos) {
    const issues = [];
    
    // Если issues уже есть — возвращаем их
    if (pos.issues && pos.issues.length > 0) {
        return pos.issues;
    }
    
    // ========== 1. РЕСТАВРАЦИОННЫЕ РАБОТЫ ==========
    if (pos.isRestoration || pos.is_restoration === 1) {
        issues.push({
            type: 'restoration',
            severity: 'error',
            message: 'Реставрационные работы (отделы 51-59)',
            details: 'Применение запрещено для объектов образования'
        });
    }
    
    // ========== 2. КОД ЗАПРЕЩЁН ==========
    if (pos.status === 'Нельзя применять' && !pos.isRestoration && !pos.is_restoration) {
        issues.push({
            type: 'forbidden',
            severity: 'error',
            message: 'Код запрещён к применению',
            details: pos.description || ''
        });
    }
    
    // ========== 3. ТРИГГЕР: БЛОКИРОВКА ==========
    if (pos.isTriggerBlocked || pos.triggerInfo?.mode === 'block') {
        issues.push({
            type: 'trigger_blocked',
            severity: 'error',
            message: pos.triggerInfo?.description || 'Заблокирован триггерным правилом',
            details: pos.triggerInfo?.triggerCode ? `Триггер: ${pos.triggerInfo.triggerCode}` : ''
        });
    }
    
    // ========== 4. ТРИГГЕР: ТРЕБОВАНИЕ ==========
    if (pos.isTriggerRequired || pos.triggerInfo?.mode === 'require') {
        issues.push({
            type: 'trigger_required',
            severity: 'warning',
            message: pos.triggerInfo?.description || 'Требуется добавить по триггеру',
            details: pos.triggerInfo?.triggerCode ? `Триггер: ${pos.triggerInfo.triggerCode}` : ''
        });
    }
    
    // ========== 5. КОД НЕ НАЙДЕН ==========
    if (pos.status === 'НЕ НАЙДЕН' || pos.found === false) {
        issues.push({
            type: 'not_found',
            severity: 'error',
            message: 'Код отсутствует в базе данных',
            details: 'Требуется добавить код в справочник'
        });
    }
    
    // ========== 6. НЕСОВПАДЕНИЕ КОЭФФИЦИЕНТА ==========
    if (pos.coefficientMatch === false || pos.coefficient_match === -1) {
        const actual = pos.actualCoefficient || pos.actual_coefficient || 1;
        const expected = pos.expectedCoefficient || pos.expected_coefficient || 1;
        const diff = Math.abs(actual - expected);
        const isHigh = actual > expected;
        const diffPercent = expected !== 0 ? ((diff / expected) * 100) : 0;
        
        issues.push({
            type: 'coefficient_mismatch',
            severity: 'warning',
            message: `Коэффициент ${Number(actual).toFixed(3)} ${isHigh ? 'выше' : 'ниже'} нормы ${Number(expected).toFixed(3)}`,
            details: `Отклонение: ${diff.toFixed(3)} (${diffPercent.toFixed(1)}%)`
        });
    }
    
    // ========== 7. ТЕКСТОВАЯ ПОЗИЦИЯ (ЦЕНА ПОСТАВЩИКА) ==========
    if (pos.isText || pos.isTextPosition || pos.is_text === 1) {
        const nameForCheck = pos.name || pos.original_name || '';
        const hasEquivalent = nameForCheck.toLowerCase().includes('или эквивалент');
        const messages = ['Цена поставщика — требуется проверка'];
        
        if (!hasEquivalent && !(pos.description || '').includes('44-ФЗ')) {
            messages.push('Отсутствует указание "или эквивалент" (ч.1 ст.33 44-ФЗ)');
        }
        
        issues.push({
            type: 'text',
            severity: 'warning',
            message: messages.join('. '),
            details: pos.description || ''
        });
    }
    
    // ========== 8. СТАТУС "ОБРАТИТЕ ВНИМАНИЕ" (общий) ==========
    if (pos.status === 'Обратите внимание' && issues.length === 0) {
        issues.push({
            type: 'warning_general',
            severity: 'warning',
            message: 'Требуется проверка',
            details: pos.description || ''
        });
    }
    
    // ========== 9. МНОЖЕСТВЕННЫЕ КОЭФФИЦИЕНТЫ ==========
    if (pos.coefficientChecks && pos.coefficientChecks.length > 1) {
        const matched = pos.coefficientChecks.filter(ch => ch.isMatch === true).length;
        const total = pos.coefficientChecks.length;
        
        if (matched < total) {
            const mismatchedNames = pos.coefficientChecks
                .filter(ch => !ch.isMatch)
                .map(ch => ch.coefficientName || ch.expectedValue?.toFixed(2) || '?')
                .join(', ');
            
            issues.push({
                type: 'multiple_coefficients',
                severity: 'warning',
                message: `Не все коэффициенты совпадают (${matched}/${total})`,
                details: `Не совпадают: ${mismatchedNames}`
            });
        }
    }
    
    // Сортируем по приоритету
    issues.sort((a, b) => (ISSUE_PRIORITY[a.type] ?? 99) - (ISSUE_PRIORITY[b.type] ?? 99));
    
    return issues;
}

/**
 * Определяет итоговый статус по списку проблем
 */
function determineFinalStatus(issues) {
    // Если есть хоть одна ошибка (error) → "Нельзя применять"
    if (issues.some(i => i.severity === 'error')) {
        return {
            status: 'Нельзя применять',
            statusCategory: 'notallowed',
            icon: '❌',
            badgeClass: 'badge-danger'
        };
    }
    
    // Если есть предупреждения (warning) → "Обратите внимание"
    if (issues.some(i => i.severity === 'warning')) {
        return {
            status: 'Обратите внимание',
            statusCategory: 'warning',
            icon: '⚠️',
            badgeClass: 'badge-warning'
        };
    }
    
    // Всё хорошо
    return {
        status: 'Доступен',
        statusCategory: 'ok',
        icon: '✅',
        badgeClass: 'badge-success'
    };
}

// ================================================================
// ========== ОСТАЛЬНЫЕ ФУНКЦИИ ==========
// ================================================================

export function isProblemPosition(pos) {
    if (!pos) return false;
    if (pos.isTextPosition === true || pos.isText === true || pos.is_text === 1) return true;
    if (pos.statusCategory === 'text') return true;
    return pos.statusCategory === 'warning' || pos.statusCategory === 'notallowed';
}

export function showEstimateResultsView() {
    const estimateView = document.getElementById('estimateResultsView');
    const ks2View = document.getElementById('ks2ResultsView');
    if (estimateView) {
        estimateView.classList.remove('hidden');
        estimateView.style.display = 'block';
    }
    if (ks2View) {
        ks2View.classList.add('hidden');
        ks2View.style.display = 'none';
    }
    updateState('currentResultsType', 'estimate');
}

export function showKs2ResultsView() {
    const estimateView = document.getElementById('estimateResultsView');
    const ks2View = document.getElementById('ks2ResultsView');
    if (estimateView) {
        estimateView.classList.add('hidden');
        estimateView.style.display = 'none';
    }
    if (ks2View) {
        ks2View.classList.remove('hidden');
        ks2View.style.display = 'block';
    }
    updateState('currentResultsType', 'ks2');
}

function formatCoefficient(value) {
    if (value === null || value === undefined) return '';
    const num = parseFloat(value);
    if (isNaN(num)) return String(value);
    let formatted = num.toFixed(2).replace(/\.?0+$/, '');
    if (formatted === '') formatted = '0';
    return formatted;
}

function getCoefficientStatusHtml(actualCoeff, expectedCoeff, code, position) {
    if (!actualCoeff && actualCoeff !== 0) return '';
    const actual = parseFloat(actualCoeff);
    const actualFormatted = formatCoefficient(actual);
    if (!expectedCoeff || expectedCoeff === 1) {
        if (actual === 1) {
            return `<div style="margin-top: 6px; font-size: 11px; color: #10b981;">
                        <i class="fas fa-check"></i> Коэф: ${actualFormatted}
                    </div>`;
        } else if (actual > 1) {
            return `<div style="margin-top: 6px; font-size: 11px; color: #ef4444;">
                        <i class="fas fa-exclamation-triangle"></i> Коэф: ${actualFormatted} (норма 1)
                    </div>`;
        } else {
            return `<div style="margin-top: 6px; font-size: 11px; color: #f59e0b;">
                        <i class="fas fa-arrow-down"></i> Коэф: ${actualFormatted} (норма 1)
                    </div>`;
        }
    }
    const expected = parseFloat(expectedCoeff);
    const expectedFormatted = formatCoefficient(expected);
    const isMatch = Math.abs(actual - expected) <= 0.01;
    if (isMatch) {
        return `<div style="margin-top: 6px; font-size: 11px; color: #10b981;">
                    <i class="fas fa-check-circle"></i> Коэф: ${actualFormatted} = ${expectedFormatted}
                </div>`;
    } else {
        const diff = actual - expected;
        const sign = diff > 0 ? '+' : '';
        const diffFormatted = formatCoefficient(Math.abs(diff));
        return `<div class="coefficient-status" data-actual="${actual}" data-expected="${expected}" data-code="${escapeHtml(String(code))}" data-position="${position}" style="margin-top: 6px; font-size: 11px; cursor: pointer;">
                    <span style="color: #ef4444; font-weight: 500;">⚠️ Коэф: ${actualFormatted}</span>
                    <span style="color: #64748b;"> (норма ${expectedFormatted})</span>
                    <span style="color: ${diff > 0 ? '#ef4444' : '#f59e0b'}; margin-left: 4px;">(${sign}${diffFormatted})</span>
                </div>`;
    }
}

function closeActivePopup() {
    if (activePopup) {
        activePopup.remove();
        activePopup = null;
    }
}

function showCoefficientPopup(event, actual, expected, code, position) {
    event.stopPropagation();
    closeActivePopup();
    const actualFormatted = formatCoefficient(actual);
    const expectedFormatted = expected ? formatCoefficient(expected) : '1';
    const isMatch = expected ? Math.abs(actual - expected) <= 0.01 : actual === 1;
    let severityClass = '', severityText = '', recommendation = '';
    if (!expected || expected === 1) {
        if (actual > 1.3) {
            severityClass = 'critical'; severityText = 'КРИТИЧЕСКОЕ ЗАВЫШЕНИЕ';
            recommendation = 'Коэффициент значительно превышает норму. Требуется срочное обоснование.';
        } else if (actual > 1.1) {
            severityClass = 'warning'; severityText = 'ЗНАЧИТЕЛЬНОЕ ЗАВЫШЕНИЕ';
            recommendation = 'Рекомендуется предоставить обоснование применения повышенного коэффициента.';
        } else if (actual > 1.01) {
            severityClass = 'warning'; severityText = 'НЕБОЛЬШОЕ ЗАВЫШЕНИЕ';
            recommendation = 'Убедитесь, что применение обосновано условиями работ.';
        } else if (actual < 0.9) {
            severityClass = 'info'; severityText = 'ПОНИЖАЮЩИЙ КОЭФФИЦИЕНТ';
            recommendation = 'Понижающий коэффициент применен. Проверьте корректность.';
        } else {
            severityClass = 'perfect'; severityText = 'В НОРМЕ';
            recommendation = 'Коэффициент соответствует норме, обоснование не требуется.';
        }
    } else {
        const deviation = ((actual - expected) / expected) * 100;
        if (deviation > 30) {
            severityClass = 'critical'; severityText = 'КРИТИЧЕСКОЕ ОТКЛОНЕНИЕ';
            recommendation = `Коэффициент превышает норму на ${deviation.toFixed(1)}%. Требуется срочная проверка.`;
        } else if (deviation > 15) {
            severityClass = 'critical'; severityText = 'СИЛЬНОЕ ОТКЛОНЕНИЕ';
            recommendation = `Коэффициент превышает норму на ${deviation.toFixed(1)}%. Необходимо обоснование.`;
        } else if (deviation > 5) {
            severityClass = 'warning'; severityText = 'УМЕРЕННОЕ ОТКЛОНЕНИЕ';
            recommendation = `Коэффициент отличается от нормы на ${deviation.toFixed(1)}%. Рекомендуется проверка.`;
        } else if (deviation < -15) {
            severityClass = 'warning'; severityText = 'ЗНАЧИТЕЛЬНОЕ ЗАНИЖЕНИЕ';
            recommendation = `Коэффициент ниже нормы на ${Math.abs(deviation).toFixed(1)}%. Проверьте полноту применения коэффициентов.`;
        } else if (deviation < -5) {
            severityClass = 'info'; severityText = 'НЕБОЛЬШОЕ ЗАНИЖЕНИЕ';
            recommendation = `Коэффициент ниже нормы на ${Math.abs(deviation).toFixed(1)}%.`;
        } else if (isMatch) {
            severityClass = 'perfect'; severityText = 'ТОЧНО СООТВЕТСТВУЕТ';
            recommendation = 'Коэффициент полностью соответствует норме.';
        } else {
            severityClass = 'perfect'; severityText = 'В ДОПУСТИМЫХ ПРЕДЕЛАХ';
            recommendation = 'Отклонение в пределах допустимого (до 5%).';
        }
    }
    const colors = {
        perfect: { bg: '#dcfce7', border: '#10b981', text: '#166534' },
        good: { bg: '#d1fae5', border: '#34d399', text: '#065f46' },
        warning: { bg: '#fed7aa', border: '#f59e0b', text: '#9a3412' },
        critical: { bg: '#fee2e2', border: '#ef4444', text: '#991b1b' },
        info: { bg: '#dbeafe', border: '#3b82f6', text: '#1e40af' }
    };
    const color = colors[severityClass] || colors.info;
    let deviationHtml = '';
    if (expected && expected !== 1 && !isMatch) {
        const diff = actual - expected;
        const diffPercent = (diff / expected) * 100;
        const sign = diff > 0 ? '+' : '';
        deviationHtml = `
            <div style="display: flex; justify-content: space-between; align-items: baseline; margin-top: 8px; padding-top: 8px; border-top: 1px solid #e2e8f0;">
                <span style="font-size: 12px; color: #475569;">Отклонение:</span>
                <span style="font-weight: 600; color: ${diff > 0 ? '#ef4444' : '#f59e0b'};">
                    ${sign}${formatCoefficient(Math.abs(diff))} (${sign}${diffPercent.toFixed(1)}%)
                </span>
            </div>
        `;
    }
    const popup = document.createElement('div');
    popup.className = 'coefficient-popup';
    popup.style.cssText = `
        position: fixed;
        z-index: 10000;
        background: white;
        border-radius: 16px;
        box-shadow: 0 20px 25px -5px rgba(0,0,0,0.1), 0 10px 10px -5px rgba(0,0,0,0.04);
        padding: 16px 20px;
        min-width: 280px;
        max-width: 360px;
        animation: fadeIn 0.2s ease;
        border: 1px solid #e2e8f0;
    `;
    popup.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
            <div style="display: flex; align-items: center; gap: 8px;">
                <i class="fas fa-chart-line" style="color: #667eea;"></i>
                <span style="font-weight: 600; font-size: 14px;">Анализ коэффициента</span>
            </div>
            <button class="close-popup-btn" style="background: none; border: none; cursor: pointer; color: #94a3b8; font-size: 16px;">
                <i class="fas fa-times"></i>
            </button>
        </div>
        ${code ? `<div style="font-size: 12px; color: #64748b; margin-bottom: 8px;">Код: <code style="font-family: monospace;">${escapeHtml(String(code))}</code></div>` : ''}
        ${position ? `<div style="font-size: 12px; color: #64748b; margin-bottom: 12px;">Позиция: №${escapeHtml(String(position))}</div>` : ''}
        <div style="background: ${color.bg}; border-radius: 12px; padding: 12px; margin-bottom: 12px; border-left: 3px solid ${color.border};">
            <div style="font-size: 13px; font-weight: 600; color: ${color.text}; margin-bottom: 8px;">
                ${severityText}
            </div>
            <div style="display: flex; justify-content: space-between; align-items: baseline;">
                <span style="font-size: 12px; color: #475569;">Фактический:</span>
                <span style="font-weight: 700; font-size: 20px; color: ${color.text};">${actualFormatted}</span>
            </div>
            ${expected ? `
            <div style="display: flex; justify-content: space-between; align-items: baseline; margin-top: 6px;">
                <span style="font-size: 12px; color: #475569;">Ожидаемый:</span>
                <span style="font-weight: 500; font-size: 14px;">${expectedFormatted}</span>
            </div>
            ` : ''}
            ${deviationHtml}
        </div>
        <div style="font-size: 12px; color: #475569; line-height: 1.5;">
            ${recommendation}
        </div>
    `;
    const rect = event.target.getBoundingClientRect();
    const scrollTop = window.scrollY || document.documentElement.scrollTop;
    const scrollLeft = window.scrollX || document.documentElement.scrollLeft;
    let top = rect.bottom + scrollTop + 8;
    let left = rect.left + scrollLeft;
    const popupHeight = 320;
    const viewportHeight = window.innerHeight;
    if (top + popupHeight > scrollTop + viewportHeight) {
        top = rect.top + scrollTop - popupHeight - 8;
    }
    if (left + 360 > scrollLeft + window.innerWidth) {
        left = scrollLeft + window.innerWidth - 380;
    }
    if (left < scrollLeft) left = scrollLeft + 10;
    popup.style.top = `${top}px`;
    popup.style.left = `${left}px`;
    const closeBtn = popup.querySelector('.close-popup-btn');
    closeBtn.addEventListener('click', () => closeActivePopup());
    document.body.appendChild(popup);
    activePopup = popup;
    const clickOutsideHandler = (e) => {
        if (!popup.contains(e.target) && !event.target.contains(e.target)) {
            closeActivePopup();
            document.removeEventListener('click', clickOutsideHandler);
        }
    };
    setTimeout(() => document.addEventListener('click', clickOutsideHandler), 100);
}

// ================================================================
// ========== ГРУППИРОВКА ДЕТАЛЕЙ ==========
// ================================================================

function groupDetailsByType(details) {
    const groups = {
        'ЗП': { amount: 0, items: [], icon: 'fa-user-hard-hat', color: '#2563eb' },
        'ЭМ': { amount: 0, items: [], icon: 'fa-industry', color: '#d97706' },
        'МР': { amount: 0, items: [], icon: 'fa-cubes', color: '#059669' },
        'НР': { amount: 0, items: [], icon: 'fa-percent', color: '#db2777' },
        'СП': { amount: 0, items: [], icon: 'fa-chart-simple', color: '#7c3aed' },
        'ЗТР': { amount: 0, items: [], icon: 'fa-clock', color: '#4b5563' },
        'Прочие': { amount: 0, items: [], icon: 'fa-gear', color: '#6b7280' }
    };

    for (const detail of details) {
        const typeRaw = (detail.type || '').toUpperCase();
        let groupKey = 'Прочие';
        if (typeRaw === 'ЗП' || typeRaw.startsWith('ЗП ') || typeRaw.includes('ЗАРАБОТНАЯ ПЛАТА')) groupKey = 'ЗП';
        else if (typeRaw === 'ЭМ' || typeRaw.startsWith('ЭМ ') || typeRaw.includes('ЭКСПЛУАТАЦИЯ МАШИН')) groupKey = 'ЭМ';
        else if (typeRaw === 'МР' || typeRaw.startsWith('МР ') || typeRaw.includes('МАТЕРИАЛЬНЫЕ РЕСУРСЫ') || typeRaw.includes('МАТЕРИАЛ')) groupKey = 'МР';
        else if (typeRaw === 'НР' || typeRaw.startsWith('НР ') || typeRaw.includes('НАКЛАДНЫЕ РАСХОДЫ')) groupKey = 'НР';
        else if (typeRaw === 'СП' || typeRaw.startsWith('СП ') || typeRaw.includes('СМЕТНАЯ ПРИБЫЛЬ')) groupKey = 'СП';
        else if (typeRaw === 'ЗТР' || typeRaw.startsWith('ЗТР ') || typeRaw.includes('ЗАТРАТЫ ТРУДА')) groupKey = 'ЗТР';

        groups[groupKey].amount += (detail.amount || 0);
        groups[groupKey].items.push(detail);
    }

    return groups;
}

function renderDetailsBlock(details, totalAmount, idx, colspan = 6) {
    if (!details || details.length === 0) return '';
    
    const groups = groupDetailsByType(details);
    let groupsHtml = '';
    let allDetailsTotal = 0;
    
    for (const [groupName, groupData] of Object.entries(groups)) {
        if (groupData.amount === 0) continue;
        allDetailsTotal += groupData.amount;
        groupsHtml += `
            <div style="background: ${groupData.color}08; border-radius: 8px; padding: 8px 12px; margin-bottom: 8px; border-left: 3px solid ${groupData.color};">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                    <span style="font-weight: 600; color: ${groupData.color};">
                        <i class="fas ${groupData.icon}" style="margin-right: 6px;"></i>
                        ${groupName}
                    </span>
                    <span style="font-weight: 700; color: ${groupData.color};">
                        ${groupData.amount.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₽
                    </span>
                </div>
                <div style="display: flex; flex-wrap: wrap; gap: 12px; font-size: 11px; color: #4b5563;">
                    ${groupData.items.map(d => {
                        let detailText = d.type;
                        if (d.quantity && d.unit) {
                            detailText += ` (${d.quantity} ${d.unit})`;
                        }
                        return `<span>${escapeHtml(detailText)}: ${(d.amount || 0).toLocaleString('ru-RU')} ₽</span>`;
                    }).join('')}
                </div>
            </div>
        `;
    }

    return `
        <tr id="details-row-${idx}" style="display:none; background:#f8fafc;">
            <td colspan="${colspan}" style="padding:0;">
                <div style="margin:8px 12px 12px 50px; background:#ffffff; border-radius:12px; overflow:hidden; border:1px solid #eef2f6;">
                    <div style="background:#f1f5f9; padding:10px 16px; font-weight:600; font-size:13px; border-bottom:1px solid #e2e8f0;">
                        <i class="fas fa-list-ul" style="margin-right:8px; color:#667eea;"></i> 
                        Состав работ и затрат (ЗП, ЭМ, МР, НР, СП)
                        <span style="float:right; color:#10b981;">
                            Итого деталей: ${allDetailsTotal.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₽
                        </span>
                    </div>
                    <div style="padding: 12px;">
                        ${groupsHtml}
                    </div>
                    <div style="background:#eef2ff; padding:8px 12px; border-top:1px solid #e2e8f0; text-align:right;">
                        <span style="font-weight:600;">ВСЕГО ПОЗИЦИЯ:</span>
                        <span style="font-weight:700; color:#667eea; margin-left:12px;">
                            ${totalAmount.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₽
                        </span>
                    </div>
                </div>
             </td>
         </tr>
    `;
}

// ================================================================
// ========== ОСНОВНАЯ ФУНКЦИЯ РЕНДЕРИНГА ==========
// ================================================================

export function renderUnifiedTable(positions) {
    showEstimateResultsView();
    const tableBody = document.getElementById('estimateTableBody');
    if (!tableBody) return;
    
    const safePositions = safeArray(positions);
    
    if (safePositions.length === 0) {
        tableBody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:60px;color:#9ca3af;">✅ Проблемные позиции не найдены</td></tr>';
        return;
    }
    
    // Проверяем, есть ли у позиций поле fileName
    const hasFileNames = safePositions.some(p => p.fileName);
    
    // Показываем/скрываем колонку "Файл"
    const fileNameHeader = document.getElementById('fileNameHeader');
    if (fileNameHeader) {
        fileNameHeader.style.display = hasFileNames ? 'table-cell' : 'none';
    }
    
    let html = '';
    
    for (let idx = 0; idx < safePositions.length; idx++) {
        const pos = safePositions[idx];
        if (!pos) continue;
        
        // ================================================================
        // ========== 1. СОБИРАЕМ ВСЕ ПРОБЛЕМЫ ==========
        // ================================================================
        const issues = collectIssuesForPosition(pos);
        const finalStatus = determineFinalStatus(issues);
        
        // ================================================================
        // ========== 2. БАЗОВЫЕ ДАННЫЕ ==========
        // ================================================================
        const positionNumber = pos.positionNumber || (idx + 1);
        const code = pos.code || '—';
        const totalCost = safeNumber(pos.total_amount || pos.totalAmount, 0);
        const totalFormatted = totalCost.toLocaleString('ru-RU', { 
            minimumFractionDigits: 2, 
            maximumFractionDigits: 2 
        });
        
        const name = safeString(pos.name || pos.original_name || pos.position_name || pos.description || pos.code, '').substring(0, 100);
        
        // ================================================================
        // ========== 3. СТАТУС ==========
        // ================================================================
        let statusHtml = `<span class="badge ${finalStatus.badgeClass}">${finalStatus.icon} ${finalStatus.status}</span>`;
        
        // ================================================================
        // ========== 4. ПРИЧИНЫ (все проблемы) ==========
        // ================================================================
        let reasonsHtml = '';
        if (issues.length > 0) {
            const reasonsList = issues.map(issue => {
                const icon = issue.severity === 'error' ? '🔴' : '🟡';
                const details = issue.details ? `<span style="color:#6b7280;font-size:11px;margin-left:6px;">— ${escapeHtml(issue.details)}</span>` : '';
                return `<div style="display:flex; align-items:baseline; gap:6px; margin-top:2px; font-size:12px;">
                    <span>${icon}</span>
                    <span style="color:#4b5563;">${escapeHtml(issue.message)}</span>
                    ${details}
                </div>`;
            }).join('');
            
            reasonsHtml = `<div style="margin-top:4px;">${reasonsList}</div>`;
        }
        
        // Основная причина (первая) для краткого отображения
        const primaryReason = issues.length > 0 ? issues[0].message : '';
        
        // ================================================================
        // ========== 5. КОЛОНКА С ИМЕНЕМ ФАЙЛА ==========
        // ================================================================
        let fileNameCell = '';
        if (hasFileNames && pos.fileName) {
            fileNameCell = `<td style="padding:12px; font-size:12px; color:#6b7280;">${escapeHtml(pos.fileName)}</td>`;
        }
        
        // ================================================================
        // ========== 6. СТРОКА ТАБЛИЦЫ ==========
        // ================================================================
        html += `
            <tr class="position-row" data-idx="${idx}" style="cursor:pointer;">
                <td style="padding:12px; vertical-align:middle; white-space:nowrap;">
                    ${pos.hasDetails ? `<i class="fas fa-chevron-right toggle-icon" id="toggle-icon-${idx}" style="margin-right:8px;"></i>` : ''}
                    <span class="position-badge">${escapeHtml(String(positionNumber))}</span>
                </td>
                ${hasFileNames ? fileNameCell : ''}
                <td style="padding:12px; font-family:monospace; word-break:break-all;">${escapeHtml(code)}</td>
                <td style="padding:12px; max-width:400px;">
                    <div style="font-weight:500;">${escapeHtml(name)}</div>
                    ${pos.formattedVolume ? `<div style="font-size:11px; color:#059669; margin-top:4px;"><i class="fas fa-calculator"></i> ${escapeHtml(pos.formattedVolume)}</div>` : ''}
                </td>
                <td style="padding:12px; white-space:nowrap;">${statusHtml}</td>
                <td style="padding:12px; max-width:350px; font-size:12px; color:#4b5563; word-break:break-word;">
                    ${primaryReason ? `<div><strong>${escapeHtml(primaryReason)}</strong></div>` : ''}
                    ${reasonsHtml}
                </td>
                <td style="padding:12px; text-align:right; font-weight:700; white-space:nowrap;">${totalFormatted} ₽</td>
            </tr>
        `;
        
        // Детали (если есть)
        if (pos.hasDetails && pos.details && pos.details.length > 0) {
            const colspan = hasFileNames ? 7 : 6;
            html += renderDetailsBlock(pos.details, totalCost, idx, colspan);
        }
    }
    
    tableBody.innerHTML = html;
    
    setTimeout(() => {
        attachRowClickHandlers();
    }, 50);
}

// ================================================================
// ========== ОБРАБОТЧИКИ СОБЫТИЙ ==========
// ================================================================

function attachCoefficientClickHandlers() {
    const coeffElements = document.querySelectorAll('.coefficient-status');
    coeffElements.forEach(el => {
        el.removeEventListener('click', handleCoefficientClick);
        el.addEventListener('click', handleCoefficientClick);
    });
}

function attachRowClickHandlers() {
    const rows = document.querySelectorAll('#estimateResultsView .position-row');
    rows.forEach(row => {
        row.removeEventListener('click', handleRowClick);
        row.addEventListener('click', handleRowClick);
    });
}

function handleCoefficientClick(event) {
    event.stopPropagation();
    const el = event.currentTarget;
    const actual = parseFloat(el.dataset.actual);
    const expected = el.dataset.expected ? parseFloat(el.dataset.expected) : null;
    const code = el.dataset.code || '';
    const position = el.dataset.position || '';
    if (!isNaN(actual)) {
        showCoefficientPopup(event, actual, expected, code, position);
    }
}

function handleRowClick(event) {
    if (event.target.closest('.coefficient-status')) return;
    const row = event.currentTarget;
    const idx = row.dataset.idx;
    if (idx !== undefined) {
        window.togglePositionDetails(parseInt(idx));
    }
}

// ================================================================
// ========== ФИЛЬТРАЦИЯ И ОТОБРАЖЕНИЕ ==========
// ================================================================

export function filterAndDisplayResults() {
    if (!AppState.currentResults) updateState('currentResults', []);
    if (!Array.isArray(AppState.currentResults) || AppState.currentResults.length === 0) {
        showEstimateResultsView();
        const tableBody = document.getElementById('estimateTableBody');
        if (tableBody) {
            tableBody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:60px;color:#9ca3af;">Нет данных для отображения</td></tr>';
        }
        return;
    }
    
    let filtered = [...AppState.currentResults];
    switch (AppState.currentFilter) {
        case 'warning':
            filtered = AppState.currentResults.filter(c => {
                if (!c) return false;
                if (c.isTextPosition === true) return false;
                const reason = getProblemReason(c);
                return reason.severity === 'warning' && reason.type !== 'text' && reason.type !== 'not_found';
            });
            break;
        case 'notallowed':
            filtered = AppState.currentResults.filter(c => {
                if (!c) return false;
                if (c.isTextPosition === true) return false;
                const reason = getProblemReason(c);
                return reason.severity === 'error' || c.isRestoration || c.status === 'Нельзя применять';
            });
            break;
        case 'textonly':
            filtered = AppState.currentResults.filter(c => {
                if (!c) return false;
                return c.isTextPosition === true || c.isText === true || c.statusCategory === 'text';
            });
            break;
        case 'all':
        default:
            filtered = AppState.currentResults.filter(c => c);
            break;
    }
    
    renderUnifiedTable(filtered);
    showReasonsSummary(filtered);
    updateFilterChipsActive();
}

function updateFilterChipsActive() {
    document.querySelectorAll('.chip').forEach(chip => {
        chip.classList.remove('active');
        if (chip.dataset.status === AppState.currentFilter) chip.classList.add('active');
    });
}

function showReasonsSummary(positions) {
    const safePositions = safeArray(positions);
    let summaryContainer = document.getElementById('reasonsSummary');
    if (!summaryContainer) {
        const resultsCard = document.querySelector('.results-card');
        if (resultsCard) {
            summaryContainer = document.createElement('div');
            summaryContainer.id = 'reasonsSummary';
            summaryContainer.style.cssText = 'margin-bottom: 16px;';
            const filterBar = resultsCard.querySelector('.filter-bar');
            if (filterBar) filterBar.insertAdjacentElement('afterend', summaryContainer);
            else resultsCard.insertBefore(summaryContainer, resultsCard.firstChild);
        }
    }
    if (!summaryContainer) return;
    if (safePositions.length === 0) {
        summaryContainer.classList.add('hidden');
        return;
    }
    
    // Собираем статистику по проблемам
    const reasonsCount = {
        restoration: 0, forbidden: 0, trigger_blocked: 0, trigger_required: 0,
        coefficient_mismatch: 0, text: 0, not_found: 0, warning_general: 0
    };
    
    for (const pos of safePositions) {
        const issues = collectIssuesForPosition(pos);
        for (const issue of issues) {
            if (reasonsCount[issue.type] !== undefined) {
                reasonsCount[issue.type]++;
            }
        }
    }
    
    const summaryHtml = `
        <div style="display:flex; flex-wrap:wrap; gap:10px; margin-bottom:16px; padding:8px 0;">
            ${reasonsCount.trigger_blocked > 0 ? `<div style="background:#fee2e2; border-radius:10px; padding:8px 14px; display:flex; align-items:center; gap:8px;"><span>🚫</span><div><div style="font-weight:700; color:#991b1b;">${reasonsCount.trigger_blocked}</div><div style="font-size:10px; color:#7f1d1d;">Заблокированы</div></div></div>` : ''}
            ${reasonsCount.restoration > 0 ? `<div style="background:#fee2e2; border-radius:10px; padding:8px 14px; display:flex; align-items:center; gap:8px;"><span>🏛️</span><div><div style="font-weight:700; color:#991b1b;">${reasonsCount.restoration}</div><div style="font-size:10px; color:#7f1d1d;">Реставрационные</div></div></div>` : ''}
            ${reasonsCount.forbidden > 0 ? `<div style="background:#fee2e2; border-radius:10px; padding:8px 14px; display:flex; align-items:center; gap:8px;"><span>❌</span><div><div style="font-weight:700; color:#991b1b;">${reasonsCount.forbidden}</div><div style="font-size:10px; color:#7f1d1d;">Запрещены</div></div></div>` : ''}
            ${reasonsCount.not_found > 0 ? `<div style="background:#fef3c7; border-radius:10px; padding:8px 14px; display:flex; align-items:center; gap:8px;"><span>🔍</span><div><div style="font-weight:700; color:#92400e;">${reasonsCount.not_found}</div><div style="font-size:10px; color:#78350f;">Не найдены</div></div></div>` : ''}
            ${reasonsCount.coefficient_mismatch > 0 ? `<div style="background:#fef3c7; border-radius:10px; padding:8px 14px; display:flex; align-items:center; gap:8px;"><span>📊</span><div><div style="font-weight:700; color:#92400e;">${reasonsCount.coefficient_mismatch}</div><div style="font-size:10px; color:#78350f;">Коэффициенты</div></div></div>` : ''}
            ${reasonsCount.trigger_required > 0 ? `<div style="background:#fef3c7; border-radius:10px; padding:8px 14px; display:flex; align-items:center; gap:8px;"><span>📌</span><div><div style="font-weight:700; color:#92400e;">${reasonsCount.trigger_required}</div><div style="font-size:10px; color:#78350f;">Требуются</div></div></div>` : ''}
            ${reasonsCount.text > 0 ? `<div style="background:#ede9fe; border-radius:10px; padding:8px 14px; display:flex; align-items:center; gap:8px;"><span>📝</span><div><div style="font-weight:700; color:#6d28d9;">${reasonsCount.text}</div><div style="font-size:10px; color:#4c1d95;">Цена поставщика</div></div></div>` : ''}
            ${reasonsCount.warning_general > 0 ? `<div style="background:#fef3c7; border-radius:10px; padding:8px 14px; display:flex; align-items:center; gap:8px;"><span>⚠️</span><div><div style="font-weight:700; color:#92400e;">${reasonsCount.warning_general}</div><div style="font-size:10px; color:#78350f;">Требуют внимания</div></div></div>` : ''}
        </div>
    `;
    summaryContainer.innerHTML = summaryHtml;
    summaryContainer.classList.remove('hidden');
}

// ================================================================
// ========== КС-2 ФУНКЦИИ ==========
// ================================================================

export function renderKs2Table(items) {
    showKs2ResultsView();
    const tableBody = document.getElementById('ks2TableBody');
    if (!tableBody) return;
    
    const safeItems = safeArray(items);
    
    if (safeItems.length === 0) {
        tableBody.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:60px;color:#9ca3af;">📄 Нет данных КС-2</td></tr>';
        return;
    }
    
    let html = '';
    
    for (let idx = 0; idx < safeItems.length; idx++) {
        const item = safeItems[idx];
        if (!item) continue;
        
        const positionNumber = item.ks2_position_number || item.position || (idx + 1);
        const code = item.code || '—';
        const name = item.name || '—';
        const totalAmount = item.total || 0;
        const coefficient = item.coefficient;
        
        const totalFormatted = totalAmount.toLocaleString('ru-RU', { 
            minimumFractionDigits: 2, 
            maximumFractionDigits: 2 
        });
        
        const expected = item.expectedCoefficient;
        const mismatch = item.coefficientMatch === false;
        let coeffHtml = '—';
        if (coefficient && coefficient !== 0 && coefficient !== 1) {
            const coeffValue = coefficient.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 3 });
            const coeffColor = mismatch ? '#ef4444' : (coefficient > 1 ? '#ef4444' : '#10b981');
            coeffHtml = `<span style="color: ${coeffColor}; font-weight: 600;">${coeffValue}</span>`;
            if (expected && expected !== 1 && Math.abs(coefficient - expected) > 0.01) {
                coeffHtml += `<div style="font-size:10px;color:#6b7280;">норма ${expected.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 3 })}</div>`;
            }
        } else if (expected && expected !== 1) {
            coeffHtml = `<span style="color:#ef4444;font-weight:600;">⚠️</span><div style="font-size:10px;">ожид. ${expected.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 3 })}</div>`;
        }
        
        let volumeHtml = '';
        if (item.volume) {
            volumeHtml = `<div style="font-size: 11px; color: #059669; margin-top: 4px;"><i class="fas fa-calculator"></i> ${escapeHtml(item.volume)}</div>`;
        }
        
        const details = Array.isArray(item.details) ? item.details : [];
        const hasDetails = details.length > 0 || item.hasDetails === true;
        
        html += `
            <tr class="position-row" data-idx="${idx}" data-is-ks2="true" style="cursor:pointer;">
                <td style="padding: 12px; vertical-align: middle;">
                    ${hasDetails ? `<i class="fas fa-chevron-right toggle-icon" id="toggle-icon-ks2-${idx}" style="margin-right: 8px;"></i>` : ''}
                    <span class="position-badge">${escapeHtml(String(positionNumber))}</span>
                    ${item.estimate_position_number ? `<div style="font-size:10px;color:#6b7280;margin-top:4px;">поз. ${escapeHtml(item.estimate_position_number)}</div>` : ''}
                </td>
                <td style="padding: 12px; font-family: monospace;">${escapeHtml(code)}</td>
                <td style="padding: 12px;">
                    <div style="font-weight: 500;">${escapeHtml(name)}</div>
                    ${volumeHtml}
                    ${mismatch && item.description ? `<div style="font-size:11px;color:#b45309;margin-top:4px;">${escapeHtml(String(item.description).substring(0, 80))}</div>` : ''}
                </td>
                <td style="padding: 12px; text-align: center;">${coeffHtml}</td>
                <td style="padding: 12px; text-align: right; font-weight: 700;">${totalFormatted} ₽</td>
            </tr>
        `;
        
        if (hasDetails) {
            html += renderKs2DetailsBlock(details, item.total, idx);
        }
    }
    
    tableBody.innerHTML = html;
    
    setTimeout(() => {
        attachKs2RowClickHandlers();
    }, 50);
}

function renderKs2DetailsBlock(details, totalAmount, idx) {
    if (!details || details.length === 0) return '';
    
    const groups = {
        'ЗП': { amount: 0, items: [], icon: 'fa-user-hard-hat', color: '#2563eb' },
        'ЭМ': { amount: 0, items: [], icon: 'fa-industry', color: '#d97706' },
        'МР': { amount: 0, items: [], icon: 'fa-cubes', color: '#059669' },
        'НР': { amount: 0, items: [], icon: 'fa-percent', color: '#db2777' },
        'СП': { amount: 0, items: [], icon: 'fa-chart-simple', color: '#7c3aed' },
        'Прочие': { amount: 0, items: [], icon: 'fa-gear', color: '#6b7280' }
    };
    
    for (const detail of details) {
        const typeRaw = (detail.type || '').toUpperCase();
        let groupKey = 'Прочие';
        if (typeRaw === 'ЗП' || typeRaw.startsWith('ЗП ')) groupKey = 'ЗП';
        else if (typeRaw === 'ЭМ' || typeRaw.startsWith('ЭМ ')) groupKey = 'ЭМ';
        else if (typeRaw === 'МР' || typeRaw.startsWith('МР ')) groupKey = 'МР';
        else if (typeRaw === 'НР' || typeRaw.startsWith('НР ')) groupKey = 'НР';
        else if (typeRaw === 'СП' || typeRaw.startsWith('СП ')) groupKey = 'СП';
        
        groups[groupKey].amount += (detail.amount || 0);
        groups[groupKey].items.push(detail);
    }
    
    let groupsHtml = '';
    for (const [groupName, groupData] of Object.entries(groups)) {
        if (groupData.amount === 0) continue;
        groupsHtml += `
            <div style="background: ${groupData.color}08; border-radius: 8px; padding: 8px 12px; margin-bottom: 8px; border-left: 3px solid ${groupData.color};">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                    <span style="font-weight: 600; color: ${groupData.color};">
                        <i class="fas ${groupData.icon}" style="margin-right: 6px;"></i>
                        ${groupName}
                    </span>
                    <span style="font-weight: 700; color: ${groupData.color};">
                        ${groupData.amount.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₽
                    </span>
                </div>
                <div style="display: flex; flex-wrap: wrap; gap: 12px; font-size: 11px; color: #4b5563;">
                    ${groupData.items.map(d => `<span>${escapeHtml(d.type)}: ${(d.amount || 0).toLocaleString('ru-RU')} ₽</span>`).join('')}
                </div>
            </div>
        `;
    }
    
    return `
        <tr id="details-row-ks2-${idx}" style="display: none; background: #f8fafc;">
            <td colspan="5" style="padding: 0;">
                <div style="margin: 8px 12px 12px 50px; background: #ffffff; border-radius: 12px; overflow: hidden; border: 1px solid #eef2f6;">
                    <div style="background: #f1f5f9; padding: 10px 16px; font-weight: 600; font-size: 13px; border-bottom: 1px solid #e2e8f0;">
                        <i class="fas fa-list-ul" style="margin-right: 8px; color: #667eea;"></i> 
                        Состав работ и затрат (ЗП, ЭМ, МР, НР, СП)
                    </div>
                    <div style="padding: 12px;">
                        ${groupsHtml}
                    </div>
                    <div style="background: #eef2ff; padding: 8px 12px; border-top: 1px solid #e2e8f0; text-align: right;">
                        <span style="font-weight: 600;">ВСЕГО ПОЗИЦИЯ:</span>
                        <span style="font-weight: 700; color: #667eea; margin-left: 12px;">
                            ${totalAmount.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₽
                        </span>
                    </div>
                </div>
            </td>
        </tr>
    `;
}

function attachKs2RowClickHandlers() {
    const rows = document.querySelectorAll('#ks2ResultsView .position-row');
    rows.forEach(row => {
        row.removeEventListener('click', handleKs2RowClick);
        row.addEventListener('click', handleKs2RowClick);
    });
}

function handleKs2RowClick(event) {
    const row = event.currentTarget;
    const idx = row.dataset.idx;
    if (idx !== undefined) {
        const detailsRow = document.getElementById(`details-row-ks2-${idx}`);
        const icon = document.getElementById(`toggle-icon-ks2-${idx}`);
        if (detailsRow && icon) {
            if (detailsRow.style.display === 'none' || detailsRow.style.display === '') {
                detailsRow.style.display = 'table-row';
                icon.classList.remove('fa-chevron-right');
                icon.classList.add('fa-chevron-down');
            } else {
                detailsRow.style.display = 'none';
                icon.classList.remove('fa-chevron-down');
                icon.classList.add('fa-chevron-right');
            }
        }
    }
}

// Глобальная функция для toggle деталей
window.togglePositionDetails = function(idx) {
    const detailsRow = document.getElementById(`details-row-${idx}`);
    const icon = document.getElementById(`toggle-icon-${idx}`);
    if (detailsRow && icon) {
        if (detailsRow.style.display === 'none' || detailsRow.style.display === '') {
            detailsRow.style.display = 'table-row';
            icon.classList.remove('fa-chevron-right');
            icon.classList.add('fa-chevron-down');
        } else {
            detailsRow.style.display = 'none';
            icon.classList.remove('fa-chevron-down');
            icon.classList.add('fa-chevron-right');
        }
    }
};