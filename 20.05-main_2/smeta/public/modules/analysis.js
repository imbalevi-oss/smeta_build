// public/modules/analysis.js
// Модуль анализа смет (без КС-2)

import { AppState, updateState } from './state.js';
import { showLoading, hideLoading, showError, showSuccess } from './ui-notifications.js';
import { safeArray, safeNumber, safeObject, escapeHtml } from '../utils/helpers.js';
import { filterAndDisplayResults, showEstimateResultsView } from './results-renderer.js';
import { loadProjectHistory } from './projects.js';

// ==================== ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ ====================

function isProblemPosition(pos) {
    if (!pos) return false;
    if (pos.isTextPosition === true || pos.isText === true || pos.is_text === 1) return true;
    if (pos.statusCategory === 'text') return true;
    return pos.statusCategory === 'warning' || pos.statusCategory === 'notallowed';
}

/**
 * Отображение общей статистики (главная сумма – общая по смете)
 */
function displayStats(positions, stats, totalAmount, skippedInfo = null) {
    const totalMrRows = stats.totalMrRows || 0;
    const positionsWithMr = stats.positionsWithMr || 0;
    const warningCount = positions.filter(p => p.statusCategory === 'warning').length;
    const notAllowedCount = positions.filter(p => p.statusCategory === 'notallowed').length;
    const textCount = positions.filter(p => p.statusCategory === 'text' || p.isTextPosition === true).length;

    const statsHtml = `
        <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); border-radius: 20px; padding: 24px; margin-bottom: 24px;">
            <div style="color: rgba(255,255,255,0.8); font-size: 13px; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 8px;">
                📊 ИТОГОВАЯ СУММА ПО СМЕТЕ
            </div>
            <div style="color: white; font-size: 36px; font-weight: 800;">
                ${totalAmount.toLocaleString('ru-RU')} ₽
            </div>
            <div style="color: rgba(255,255,255,0.6); font-size: 12px; margin-top: 8px;">
                📋 Позиций: ${positions.length} | ⚠️ Обратите внимание: ${warningCount} | ❌ Нельзя применить: ${notAllowedCount}
                ${totalMrRows > 0 ? ` | 📦 МР: ${totalMrRows} строк (${positionsWithMr} позиций)` : ''}
                ${textCount > 0 ? ` | 📝 Цена поставщика: ${textCount}` : ''}
                ${skippedInfo && skippedInfo.skippedCount > 0 ? ` | ⏭️ Пропущено: ${skippedInfo.skippedCount}` : ''}
            </div>
        </div>
        
        <div class="stats-grid" style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin-bottom: 24px;">
            <div class="stat-item" style="background: white; border-radius: 16px; padding: 20px; text-align: center; border: 1px solid #e5e7eb;">
                <div style="font-size: 28px; font-weight: 800; color: #3b82f6;">${positions.length}</div>
                <div style="font-size: 12px; color: #6b7280; margin-top: 4px;">📋 Всего позиций</div>
            </div>
            <div class="stat-item" style="background: white; border-radius: 16px; padding: 20px; text-align: center; border: 1px solid #e5e7eb;">
                <div style="font-size: 28px; font-weight: 800; color: #f59e0b;">${warningCount}</div>
                <div style="font-size: 12px; color: #6b7280; margin-top: 4px;">⚠️ Обратите внимание</div>
            </div>
            <div class="stat-item" style="background: white; border-radius: 16px; padding: 20px; text-align: center; border: 1px solid #e5e7eb;">
                <div style="font-size: 28px; font-weight: 800; color: #ef4444;">${notAllowedCount}</div>
                <div style="font-size: 12px; color: #6b7280; margin-top: 4px;">❌ Нельзя применить</div>
            </div>
            <div class="stat-item" style="background: white; border-radius: 16px; padding: 20px; text-align: center; border: 1px solid #e5e7eb;">
                <div style="font-size: 28px; font-weight: 800; color: #10b981;">${totalMrRows}</div>
                <div style="font-size: 12px; color: #6b7280; margin-top: 4px;">📦 МР строк</div>
            </div>
        </div>
    `;
    
    const statsEl = document.getElementById('stats');
    if (statsEl) {
        statsEl.innerHTML = statsHtml;
        statsEl.classList.remove('hidden');
        statsEl.style.display = 'block';
    }
}

// ==================== ЗАГРУЗКА НОВОЙ ВЕРСИИ ФАЙЛА ====================

export async function uploadNewVersionToProject() {
    if (!AppState.currentProjectId) {
        showError('Сначала выберите проект');
        return;
    }
    
    // Используем estimateFiles вместо currentFile
    if (!AppState.estimateFiles || AppState.estimateFiles.length === 0) {
        showError('Выберите файлы сметы');
        return;
    }

    // Проверяем все файлы
    for (const file of AppState.estimateFiles) {
        const ext = file.name.split('.').pop().toLowerCase();
        if (!['xlsx', 'xls'].includes(ext)) {
            showError(`Файл "${file.name}" не является Excel-файлом`);
            return;
        }
    }

    const formData = new FormData();
    // Добавляем ВСЕ файлы
    for (const file of AppState.estimateFiles) {
        formData.append('files', file);
    }
    formData.append('projectId', AppState.currentProjectId);
    formData.append('isRevised', 'false');

    const submitBtn = document.getElementById('analyzeEstimateBtn');
    const originalText = submitBtn?.innerHTML || 'Анализировать';
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Загрузка и анализ...';
    }
    showLoading();

    try {
        // НОВЫЙ ЭНДПОИНТ для нескольких файлов
        const response = await fetch('/api/analyze-estimates-multiple', {
            method: 'POST',
            headers: { 'X-User-Id': AppState.currentUser?.id || '' },
            body: formData
        });

        if (!response.ok) {
            let errorMessage = `Ошибка сервера: ${response.status}`;
            try {
                const errorData = await response.json();
                errorMessage = errorData.error || errorData.message || errorMessage;
            } catch (e) {
                const errorText = await response.text();
                errorMessage = errorText.substring(0, 200);
            }
            throw new Error(errorMessage);
        }

        const data = await response.json();
        if (!data.success) throw new Error(data.error || 'Ошибка анализа');

        // Отображаем результаты для всех файлов
        displayMultipleEstimateResults(data);
        
        // Обновляем историю
        if (window.loadProjectHistory) await window.loadProjectHistory();
        
        // Очищаем список файлов после успешного анализа
        updateState('estimateFiles', []);
        if (window.updateEstimateFileDisplay) window.updateEstimateFileDisplay();

        showSuccess(`Анализ завершён: ${data.filesCount} файлов, ${data.totalPositions} позиций, ${data.totalAmountFormatted} ₽`);

    } catch (error) {
        console.error('[analysis] Ошибка:', error);
        showError(error.message || 'Ошибка при выполнении анализа');
    } finally {
        hideLoading();
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = originalText;
        }
    }
}
// modules/analysis.js

function displayMultipleEstimateResults(data) {
    const resultsContainer = document.getElementById('results');
    const statsContainer = document.getElementById('stats');
    const emptyState = document.getElementById('emptyState');
    
    // Собираем все позиции из всех файлов
    let allPositions = [];
    let filesInfo = [];
    let totalAmount = 0;
    
    for (const result of data.results) {
        if (result.success) {
            const positions = result.allPositions || result.positions || [];
            allPositions = allPositions.concat(positions);
            totalAmount += result.totalAmount || 0;
            filesInfo.push({
                name: result.fileName,
                positionsCount: positions.length,
                amount: result.totalAmount || 0,
                sessionId: result.sessionId,
                positions: positions,
                stats: result.stats || {}
            });
        }
    }
    
    // Сохраняем в состояние
    updateState('detailedPositionsData', allPositions);
    updateState('currentResults', allPositions.filter(isProblemPosition));
    updateState('multipleEstimateResults', data);
    updateState('multipleFilesInfo', filesInfo);
    // Сохраняем все позиции для общей кнопки копирования
    updateState('allMultiplePositions', allPositions);
    
    // ========== СТАТИСТИКА С ОБЩЕЙ КНОПКОЙ ==========
    const statsHtml = `
        <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); border-radius: 20px; padding: 24px; margin-bottom: 24px;">
            <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
                <div>
                    <div style="color: rgba(255,255,255,0.8); font-size: 13px; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 8px;">
                        📊 АНАЛИЗ НЕСКОЛЬКИХ СМЕТ
                    </div>
                    <div style="color: white; font-size: 36px; font-weight: 800;">
                        ${totalAmount.toLocaleString('ru-RU')} ₽
                    </div>
                    <div style="color: rgba(255,255,255,0.6); font-size: 12px; margin-top: 8px;">
                        📄 Файлов: ${filesInfo.length} | 📋 Позиций: ${allPositions.length}
                    </div>
                </div>
                <div style="display: flex; gap: 10px; flex-wrap: wrap;">
                    <!-- ОБЩАЯ КНОПКА КОПИРОВАНИЯ -->
                    <button onclick="window.copyAllFilesReport()" class="btn-sm" style="
                        background: white;
                        color: #667eea;
                        padding: 10px 20px;
                        border-radius: 12px;
                        border: none;
                        font-weight: 700;
                        font-size: 14px;
                        cursor: pointer;
                        display: inline-flex;
                        align-items: center;
                        gap: 8px;
                        box-shadow: 0 4px 12px rgba(0,0,0,0.15);
                        transition: all 0.2s ease;
                    " onmouseenter="this.style.transform='translateY(-2px)'; this.style.boxShadow='0 6px 20px rgba(0,0,0,0.2)';" onmouseleave="this.style.transform='translateY(0)'; this.style.boxShadow='0 4px 12px rgba(0,0,0,0.15)';">
                        <i class="fas fa-copy"></i> Копировать письмо (все файлы)
                    </button>
                    <button onclick="window.generateFullReport()" class="btn-sm" style="
                        background: rgba(255,255,255,0.2);
                        color: white;
                        padding: 10px 20px;
                        border-radius: 12px;
                        border: 1px solid rgba(255,255,255,0.3);
                        font-weight: 600;
                        font-size: 14px;
                        cursor: pointer;
                        display: inline-flex;
                        align-items: center;
                        gap: 8px;
                        transition: all 0.2s ease;
                    " onmouseenter="this.style.background='rgba(255,255,255,0.3)'" onmouseleave="this.style.background='rgba(255,255,255,0.2)'">
                        <i class="fas fa-file-alt"></i> Полный отчёт
                    </button>
                </div>
            </div>
        </div>
        
        <div class="stats-grid" style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin-bottom: 24px;">
            <div class="stat-item" style="background: white; border-radius: 16px; padding: 20px; text-align: center; border: 1px solid #e5e7eb;">
                <div style="font-size: 28px; font-weight: 800; color: #3b82f6;">${filesInfo.length}</div>
                <div style="font-size: 12px; color: #6b7280; margin-top: 4px;">📄 Файлов</div>
            </div>
            <div class="stat-item" style="background: white; border-radius: 16px; padding: 20px; text-align: center; border: 1px solid #e5e7eb;">
                <div style="font-size: 28px; font-weight: 800; color: #10b981;">${allPositions.length}</div>
                <div style="font-size: 12px; color: #6b7280; margin-top: 4px;">📋 Позиций всего</div>
            </div>
            <div class="stat-item" style="background: white; border-radius: 16px; padding: 20px; text-align: center; border: 1px solid #e5e7eb;">
                <div style="font-size: 28px; font-weight: 800; color: #f59e0b;">${allPositions.filter(p => p.statusCategory === 'warning').length}</div>
                <div style="font-size: 12px; color: #6b7280; margin-top: 4px;">⚠️ Обратите внимание</div>
            </div>
            <div class="stat-item" style="background: white; border-radius: 16px; padding: 20px; text-align: center; border: 1px solid #e5e7eb;">
                <div style="font-size: 28px; font-weight: 800; color: #ef4444;">${allPositions.filter(p => p.statusCategory === 'notallowed').length}</div>
                <div style="font-size: 12px; color: #6b7280; margin-top: 4px;">❌ Нельзя применить</div>
            </div>
        </div>
        
        <!-- Детали по каждому файлу -->
        <div style="margin-bottom: 24px;">
            <div style="font-weight: 600; margin-bottom: 12px; color: #374151;">📄 Файлы в анализе:</div>
            <div style="display: flex; flex-wrap: wrap; gap: 12px;">
                ${filesInfo.map((f, idx) => `
                    <div style="background: #f8fafc; border-radius: 12px; padding: 10px 16px; border: 1px solid #e2e8f0; display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
                        <i class="fas fa-file-excel" style="color: #217346;"></i>
                        <span style="font-weight: 500; max-width: 180px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px;">${escapeHtml(f.name)}</span>
                        <span style="background: #e2e8f0; padding: 2px 10px; border-radius: 12px; font-size: 11px;">${f.positionsCount} поз.</span>
                        <span style="font-weight: 700; color: #059669; font-size: 13px;">${f.amount.toLocaleString('ru-RU')} ₽</span>
                        ${f.sessionId ? `<button onclick="window.loadSingleEstimateResult('${f.sessionId}')" class="btn-sm btn-secondary" style="padding: 2px 10px; font-size: 11px;">Открыть</button>` : ''}
                    </div>
                `).join('')}
            </div>
        </div>
    `;
    
    if (statsContainer) {
        statsContainer.innerHTML = statsHtml;
        statsContainer.classList.remove('hidden');
        statsContainer.style.display = 'block';
    }
    
    // ... остальной код (отображение таблицы с позициями)
    const hasProblems = allPositions.some(isProblemPosition);
    
    if (hasProblems) {
        if (resultsContainer) {
            resultsContainer.classList.remove('hidden');
            resultsContainer.style.display = 'block';
        }
        if (emptyState) {
            emptyState.classList.add('hidden');
            emptyState.style.display = 'none';
        }
        showEstimateResultsView();
        filterAndDisplayResults();
    } else {
        // ... пустое состояние
    }
    
    // Показываем кнопки
    showActionButtons(true);
}

// НОВАЯ ФУНКЦИЯ: загрузка результата одного файла по sessionId
window.loadSingleEstimateResult = async function(sessionId) {
    if (!sessionId) return;
    // Используем существующую функцию для загрузки сессии
    if (window.viewSessionFromHistory) {
        window.viewSessionFromHistory(sessionId);
    }
};

// НОВАЯ ФУНКЦИЯ: добавляем колонку "Файл" в таблицу
function addFileNameColumnToTable(filesInfo) {
    // Создаём map: sessionId -> fileName
    const fileMap = {};
    for (const f of filesInfo) {
        if (f.sessionId) {
            fileMap[f.sessionId] = f.name;
        }
    }
    
    // Добавляем атрибут data-file к строкам таблицы
    // (это нужно сделать в results-renderer.js)
}
// ==================== ОТОБРАЖЕНИЕ РЕЗУЛЬТАТОВ ИЗ СЕССИИ ====================

export function displayResultsFromSession(session) {
    if (!session || !session.codes || !session.codes.length) {
        showEmptyState();
        return;
    }

    const allPositions = safeArray(session.codes);
    updateState('lastSessionId', session.session_id);
    updateState('currentResultsType', null);
    updateState('detailedPositionsData', allPositions);

    // Общая сумма берётся из сессии (total_amount) или вычисляется
    const totalAmount = safeNumber(session.total_amount, allPositions.reduce((sum, p) => sum + safeNumber(p.total_amount || p.totalAmount, 0), 0));
    const totalMrRows = session.total_mr_rows ?? allPositions.reduce((sum, p) => sum + (p.mrDetails?.length || 0), 0);
    const positionsWithMr = session.positions_with_mr ?? allPositions.filter(p => (p.mrDetails?.length || 0) > 0).length;

    const stats = {
        totalMrRows,
        positionsWithMr,
        warningCount: allPositions.filter(p => p.statusCategory === 'warning').length,
        notAllowedCount: allPositions.filter(p => p.statusCategory === 'notallowed').length,
        textCount: allPositions.filter(p => p.statusCategory === 'text' || p.isTextPosition).length,
        skippedCount: 0,
        skippedReasonGroups: {},
        skippedExamples: []
    };

    const problemPositions = allPositions.filter(isProblemPosition);
    updateState('currentResults', problemPositions);

    // Отображаем общую сумму
    displayStats(allPositions, stats, totalAmount, null);

    const hasProblems = problemPositions.length > 0;
    const resultsEl = document.getElementById('results');
    const emptyStateEl = document.getElementById('emptyState');

    if (hasProblems) {
        showEstimateResultsView();
        if (resultsEl) {
            resultsEl.classList.remove('hidden');
            resultsEl.style.display = 'block';
        }
        if (emptyStateEl) {
            emptyStateEl.classList.add('hidden');
            emptyStateEl.style.display = 'none';
        }
        updateState('currentFilter', 'all');
        filterAndDisplayResults();
        document.querySelectorAll('.chip').forEach(chip => chip.classList.remove('active'));
        const allChip = document.querySelector('.chip[data-status="all"]');
        if (allChip) allChip.classList.add('active');
    } else {
        if (resultsEl) {
            resultsEl.classList.add('hidden');
            resultsEl.style.display = 'none';
        }
        if (emptyStateEl) {
            emptyStateEl.classList.remove('hidden');
            emptyStateEl.style.display = 'block';
            emptyStateEl.innerHTML = `
                <div class="empty-icon">
                    <i class="fas fa-check-circle" style="color:#10b981;font-size:48px;"></i>
                </div>
                <h3 style="font-size:18px;font-weight:600;color:#4b5563;margin-bottom:8px;">
                    ✅ Ошибок не найдено
                </h3>
                <p style="color:#9ca3af;">Все коды в порядке</p>
            `;
        }
    }

    // Показываем кнопки отчётов
    showActionButtons(true);
}

export function showEmptyState() {
    const emptyState = document.getElementById('emptyState');
    const results = document.getElementById('results');
    const stats = document.getElementById('stats');
    
    if (emptyState) {
        emptyState.classList.remove('hidden');
        emptyState.style.display = 'block';
        emptyState.innerHTML = `
            <div class="empty-icon">
                <i class="fas fa-file-excel"></i>
            </div>
            <h3 style="font-size:18px;font-weight:600;color:#4b5563;margin-bottom:8px;">
                Нет данных
            </h3>
            <p style="color:#9ca3af;">Загрузите файл сметы и нажмите «Анализировать»</p>
        `;
    }
    
    if (results) {
        results.classList.add('hidden');
        results.style.display = 'none';
    }
    
    if (stats) {
        stats.classList.add('hidden');
        stats.style.display = 'none';
    }
    
    // Скрываем кнопки
    showActionButtons(false);
}

// ==================== ВСПОМОГАТЕЛЬНАЯ ФУНКЦИЯ ДЛЯ КНОПОК ====================

function showActionButtons(show) {
    const buttons = [
        'fullReportBtn',
        'excelReportBtn', 
        'resetBtn',
        'copyLetterBtn',
        'wordExportBtn'
    ];
    
    buttons.forEach(id => {
        const btn = document.getElementById(id);
        if (btn) {
            if (show) {
                btn.classList.remove('hidden');
                btn.style.display = 'inline-flex';
            } else {
                btn.classList.add('hidden');
                btn.style.display = 'none';
            }
        }
    });
}

// Экспорт для совместимости
export { uploadNewVersionToProject as analyzeEstimate };