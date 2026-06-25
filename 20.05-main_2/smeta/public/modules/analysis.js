// public/modules/analysis.js
// Модуль анализа смет (без КС-2)

import { AppState, updateState } from './state.js';
import { showLoading, hideLoading, showError, showSuccess } from './ui-notifications.js';
import { safeArray, safeNumber, safeObject, escapeHtml } from '../utils/helpers.js';
import { filterAndDisplayResults, showEstimateResultsView, isProblemPosition,renderUnifiedTable } from './results-renderer.js';
import { loadProjectHistory } from './projects.js';

// ==================== ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ ====================



export function renderFileTabs(filesInfo, activeIndex) {
    const container = document.getElementById('fileTabs');
    if (!container) return;
    
    if (!filesInfo || filesInfo.length <= 1) {
        container.innerHTML = '';
        container.style.display = 'none';
        return;
    }
    
    container.style.display = 'flex';
    let html = '';
    
    for (let i = 0; i < filesInfo.length; i++) {
        const file = filesInfo[i];
        const isActive = (i === activeIndex);
        const positions = file.positions || [];
        const problemPositions = positions.filter(isProblemPosition);
        const warningCount = problemPositions.filter(p => p.statusCategory === 'warning' || p.coefficientMatch === false).length;
        const notAllowedCount = problemPositions.filter(p => p.statusCategory === 'notallowed' || p.isRestoration).length;
        
        const activeClass = isActive ? 'active' : '';
        const amountFormatted = file.amount.toLocaleString('ru-RU');
        
        html += `
            <div class="file-tab ${activeClass}" data-index="${i}" onclick="window.switchToFile(${i})">
                <span class="tab-icon">📄</span>
                <span class="tab-name" title="${escapeHtml(file.name)}">${escapeHtml(file.name.substring(0, 30))}</span>
                ${warningCount > 0 ? `<span class="tab-badge">⚠️ ${warningCount}</span>` : ''}
                ${notAllowedCount > 0 ? `<span class="tab-badge danger">❌ ${notAllowedCount}</span>` : ''}
                <span class="tab-amount">${amountFormatted} ₽</span>
            </div>
        `;
    }
    
    container.innerHTML = html;
}

// Переключение на файл по индексу
export function switchToFile(index) {
    const filesInfo = AppState.multipleFilesInfo;
    if (!filesInfo || index < 0 || index >= filesInfo.length) return;
    
    updateState('activeFileIndex', index);
    const fileData = filesInfo[index];
    
    // Обновляем статистику
    updateStatsForFile(fileData);
    
    // Обновляем результаты (проблемные позиции)
    const positions = fileData.positions || [];
    const problemPositions = positions.filter(isProblemPosition);
    updateState('currentResults', problemPositions);
    
    // Обновляем фильтры и таблицу
    filterAndDisplayResults();
    
    // Обновляем активный класс вкладок
    renderFileTabs(filesInfo, index);
}

// Обновление блока статистики для конкретного файла
function updateStatsForFile(fileData) {
    const statsContainer = document.getElementById('stats');
    if (!statsContainer) return;
    
    const positions = fileData.positions || [];
    const totalAmount = fileData.amount || 0;
    const warningCount = positions.filter(p => p.statusCategory === 'warning' || p.coefficientMatch === false).length;
    const notAllowedCount = positions.filter(p => p.statusCategory === 'notallowed' || p.isRestoration).length;
    const textCount = positions.filter(p => p.statusCategory === 'text' || p.isTextPosition).length;
    const totalMrRows = positions.reduce((sum, p) => sum + (p.mrDetails?.length || 0), 0);
    
    const statsHtml = `
        <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); border-radius: 20px; padding: 24px; margin-bottom: 24px;">
            <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
                <div>
                    <div style="color: rgba(255,255,255,0.8); font-size: 13px; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 8px;">
                        📊 ${escapeHtml(fileData.name)}
                    </div>
                    <div style="color: white; font-size: 36px; font-weight: 800;">
                        ${totalAmount.toLocaleString('ru-RU')} ₽
                    </div>
                    <div style="color: rgba(255,255,255,0.6); font-size: 12px; margin-top: 8px;">
                        📋 Позиций: ${positions.length} | ⚠️ Обратите внимание: ${warningCount} | ❌ Нельзя применить: ${notAllowedCount}
                        ${totalMrRows > 0 ? ` | 📦 МР: ${totalMrRows} строк` : ''}
                        ${textCount > 0 ? ` | 📝 Цена поставщика: ${textCount}` : ''}
                    </div>
                </div>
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
    
    statsContainer.innerHTML = statsHtml;
    statsContainer.classList.remove('hidden');
    statsContainer.style.display = 'block';
}

// Экспортируем для глобального доступа (onclick)
window.switchToFile = switchToFile;
window.renderFileTabs = renderFileTabs;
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

// ===== НОВАЯ ВЕРСИЯ displayMultipleEstimateResults =====
export function displayMultipleEstimateResults(data) {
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
    updateState('allMultiplePositions', allPositions);
    updateState('activeFileIndex', 0);
    
    // Показываем блок результатов
    if (resultsContainer) {
        resultsContainer.classList.remove('hidden');
        resultsContainer.style.display = 'block';
    }
    if (emptyState) {
        emptyState.classList.add('hidden');
        emptyState.style.display = 'none';
    }
    showEstimateResultsView();
    
    // Рендерим вкладки
    renderFileTabs(filesInfo, 0);
    
    // Переключаемся на первый файл
    switchToFile(0);
    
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