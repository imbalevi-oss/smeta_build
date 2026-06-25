// public/modules/projects.js

import { AppState, updateState } from './state.js';
import { showLoading, hideLoading, showError, showSuccess } from './ui-notifications.js';
import { safeArray, safeObject, escapeHtml, formatMoscowDateOnly, formatRelativeTime, formatMoscowDate } from '../utils/helpers.js';
import { switchToWorkspaceTab } from '../components/navigation.js';
import { showEmptyState, displayResultsFromSession } from './analysis.js';

// ============================================================
// 1. ЗАГРУЗКА ПРОЕКТОВ С ПАГИНАЦИЕЙ
// ============================================================

export async function loadAllProjects(page, status) {
    try {
        const currentPage = page || AppState.projectsCurrentPage || 1;
        const filterStatus = status !== undefined ? status : AppState.currentProjectFilter;

        showLoading();

        let url = `/api/projects?page=${currentPage}&limit=${AppState.projectsLimit}`;
        if (filterStatus && filterStatus !== 'all') {
            url += `&status=${filterStatus}`;
        }

        const response = await fetch(url, {
            headers: { 'X-User-Id': AppState.currentUser?.id || '' }
        });
        
        const data = await response.json();

        if (data.success) {
            // Обновляем состояние
            updateState('allProjects', safeArray(data.projects));
            updateState('projectsCurrentPage', data.pagination.page);
            updateState('projectsTotalPages', data.pagination.totalPages);
            updateState('projectsTotalCount', data.pagination.total);
            updateState('projectsLoaded', true);

            // Рендерим список и пагинацию
            renderProjectsList();
            renderPaginationControls();

            // Обновляем счётчики фильтров
            fetchFilterCounts();

            return data;
        } else {
            throw new Error(data.error || 'Ошибка загрузки проектов');
        }
    } catch (error) {
        console.error('loadAllProjects error:', error);
        showError('Ошибка загрузки проектов');
        const container = document.getElementById('projectsList');
        if (container) {
            container.innerHTML = `
                <div class="empty-projects">
                    <i class="fas fa-exclamation-triangle"></i>
                    <p>Ошибка загрузки проектов</p>
                    <button onclick="window.loadAllProjects(1)" class="btn-purple">
                        <i class="fas fa-sync-alt"></i> Повторить
                    </button>
                </div>`;
        }
        return null;
    } finally {
        hideLoading();
    }
}

// ============================================================
// 2. ПРИМЕНЕНИЕ ФИЛЬТРА (СОХРАНЯЕМ ДЛЯ СОВМЕСТИМОСТИ)
// ============================================================

export function applyProjectFilter() {
    // Обновляем фильтр в состоянии и перезагружаем с первой страницы
    const status = AppState.currentProjectFilter || 'all';
    updateState('projectsCurrentPage', 1);
    loadAllProjects(1, status);
}

// ============================================================
// 3. ОБНОВЛЕНИЕ СЧЁТЧИКОВ ФИЛЬТРОВ
// ============================================================

async function fetchFilterCounts() {
    try {
        const userId = AppState.currentUser?.id || '';
        const limit = 1;

        const fetchCount = async (status) => {
            const url = `/api/projects?page=1&limit=${limit}${status !== 'all' ? `&status=${status}` : ''}`;
            const res = await fetch(url, { headers: { 'X-User-Id': userId } });
            const data = await res.json();
            return data.success ? data.pagination.total : 0;
        };

        const [allCount, activeCount, archivedCount] = await Promise.all([
            fetchCount('all'),
            fetchCount('active'),
            fetchCount('archived')
        ]);

        const allSpan = document.getElementById('filterCountAll');
        const activeSpan = document.getElementById('filterCountActive');
        const archivedSpan = document.getElementById('filterCountArchived');
        
        if (allSpan) allSpan.innerText = allCount;
        if (activeSpan) activeSpan.innerText = activeCount;
        if (archivedSpan) archivedSpan.innerText = archivedCount;
    } catch (e) {
        console.debug('fetchFilterCounts error:', e);
    }
}

// ============================================================
// 4. ОТРИСОВКА СПИСКА ПРОЕКТОВ
// ============================================================

function renderProjectsList() {
    const container = document.getElementById('projectsList');
    if (!container) return;

    const projects = AppState.allProjects;
    
    if (!projects || !projects.length) {
        let emptyMsg = 'У вас пока нет проектов';
        if (AppState.currentProjectFilter === 'archived') emptyMsg = 'В архиве пока нет проектов';
        if (AppState.currentProjectFilter === 'active') emptyMsg = 'Нет активных проектов';
        container.innerHTML = `
            <div class="empty-projects">
                <i class="fas fa-folder-open"></i>
                <p>${emptyMsg}</p>
                <button onclick="window.showNewProjectModal()" class="btn-purple">
                    <i class="fas fa-plus"></i> Создать проект
                </button>
            </div>`;
        return;
    }

    let html = '';
    for (const project of projects) {
        const stats = safeObject(project.stats);
        const statusIcon = project.status === 'archived' ? '📦' : '🔄';
        const statusText = project.status === 'archived' ? 'В архиве' : 'В работе';
        const isSelected = AppState.currentProjectId === project.id;
        const lastAnalysis = stats.lastAnalysisDate ? formatRelativeTime(stats.lastAnalysisDate) : 'нет данных';

        html += `
            <div class="project-card ${isSelected ? 'selected' : ''}" data-project-id="${project.id}" onclick="window.selectProject(${project.id})">
                <div class="project-header">
                    <div class="project-name">
                        <i class="fas fa-file-alt"></i>
                        <span>${escapeHtml(project.project_name)}</span>
                        ${isSelected ? '<span class="selected-project-indicator"><i class="fas fa-check-circle"></i> Выбран</span>' : ''}
                    </div>
                    <div class="project-status ${project.status}">${statusIcon} ${statusText}</div>
                </div>
                <div class="project-details">
                    <div class="project-meta">
                        <span><i class="far fa-calendar-alt"></i> ${formatMoscowDateOnly(project.created_at)}</span>
                        <span><i class="fas fa-chart-line"></i> ${stats.totalCodes || 0} позиций</span>
                    </div>
                    ${project.estimate_name ? `<div class="project-meta"><span><i class="fas fa-tag"></i> ${escapeHtml(project.estimate_name)}</span></div>` : ''}
                    <div class="project-last-analysis">
                        <i class="far fa-clock"></i>
                        <span>Последняя загрузка: ${lastAnalysis}</span>
                    </div>
                </div>
                <div class="project-actions" onclick="event.stopPropagation()">
                    <button onclick="window.openProject(${project.id})" class="btn-sm btn-primary">
                        <i class="fas fa-eye"></i> Открыть
                    </button>
                    ${project.status !== 'archived' ?
                        `<button onclick="window.archiveProject(${project.id})" class="btn-sm btn-secondary"><i class="fas fa-archive"></i> В архив</button>` :
                        `<button onclick="window.restoreProject(${project.id})" class="btn-sm btn-secondary"><i class="fas fa-undo"></i> Восстановить</button>
                         <button onclick="window.deleteProject(${project.id})" class="btn-sm btn-danger"><i class="fas fa-trash"></i> Удалить</button>`
                    }
                </div>
            </div>
        `;
    }
    container.innerHTML = html;
}

// ============================================================
// 5. ПАГИНАЦИЯ
// ============================================================

function renderPaginationControls() {
    const container = document.getElementById('paginationControls');
    if (!container) return;

    const totalPages = AppState.projectsTotalPages;
    const currentPage = AppState.projectsCurrentPage;

    if (totalPages <= 1) {
        container.innerHTML = '';
        return;
    }

    let html = '<div class="pagination-inner">';

    // Кнопка "Назад"
    const prevDisabled = currentPage <= 1;
    html += `<button class="page-btn nav-btn" onclick="window.changeProjectsPage(${currentPage - 1})" ${prevDisabled ? 'disabled' : ''}>
        <i class="fas fa-chevron-left"></i> Назад
    </button>`;

    // Номера страниц
    const maxVisible = 7;
    let startPage = Math.max(1, currentPage - Math.floor(maxVisible / 2));
    let endPage = Math.min(totalPages, startPage + maxVisible - 1);
    if (endPage - startPage < maxVisible - 1) {
        startPage = Math.max(1, endPage - maxVisible + 1);
    }

    if (startPage > 1) {
        html += `<button class="page-btn" onclick="window.changeProjectsPage(1)">1</button>`;
        if (startPage > 2) html += `<span class="page-ellipsis">…</span>`;
    }

    for (let i = startPage; i <= endPage; i++) {
        const active = i === currentPage ? 'active' : '';
        html += `<button class="page-btn ${active}" onclick="window.changeProjectsPage(${i})">${i}</button>`;
    }

    if (endPage < totalPages) {
        if (endPage < totalPages - 1) html += `<span class="page-ellipsis">…</span>`;
        html += `<button class="page-btn" onclick="window.changeProjectsPage(${totalPages})">${totalPages}</button>`;
    }

    // Кнопка "Вперёд"
    const nextDisabled = currentPage >= totalPages;
    html += `<button class="page-btn nav-btn" onclick="window.changeProjectsPage(${currentPage + 1})" ${nextDisabled ? 'disabled' : ''}>
        Вперёд <i class="fas fa-chevron-right"></i>
    </button>`;

    html += '</div>';
    container.innerHTML = html;
}

export function changeProjectsPage(page) {
    const totalPages = AppState.projectsTotalPages;
    if (page < 1 || page > totalPages || page === AppState.projectsCurrentPage) return;

    updateState('projectsCurrentPage', page);
    loadAllProjects(page);
}

// ============================================================
// 6. ФИЛЬТРАЦИЯ
// ============================================================

export function filterProjectsByStatus(status) {
    updateState('currentProjectFilter', status);
    updateState('projectsCurrentPage', 1);

    // Обновляем активный чип
    document.querySelectorAll('.project-filter-chip').forEach(chip => {
        chip.classList.toggle('active', chip.dataset.filter === status);
    });

    loadAllProjects(1, status);
}

// ============================================================
// 7. ВЫБОР / ОТКРЫТИЕ ПРОЕКТА
// ============================================================

export async function selectProject(projectId) {
    const project = AppState.allProjects.find(p => p.id === projectId);
    if (!project) {
        showError('Проект не найден');
        return;
    }

    updateState('currentProjectId', projectId);
    updateState('currentProject', project);
    renderProjectsList(); // обновить выделение
    await openProject(projectId);
    showSuccess(`Проект «${project.project_name}» выбран`);
}

export async function openProject(projectId) {
    try {
        showLoading();
        const response = await fetch(`/api/projects/${projectId}`, {
            headers: { 'X-User-Id': AppState.currentUser?.id || '' }
        });
        const data = await response.json();

        if (data.success) {
            updateState('currentProjectId', projectId);
            updateState('currentProject', data.project);
            switchToWorkspaceTab();
            showProjectWorkspace(data.project, data.currentSession);
            await loadProjectHistory();
        } else {
            throw new Error(data.error || 'Ошибка открытия проекта');
        }
    } catch (error) {
        console.error('openProject error:', error);
        showError('Ошибка открытия проекта');
    } finally {
        hideLoading();
    }
}

// ============================================================
// 8. РАБОЧАЯ ОБЛАСТЬ ПРОЕКТА
// ============================================================

export function showProjectWorkspace(project, session) {
    const noProjectSelected = document.getElementById('noProjectSelected');
    const workspaceContent = document.getElementById('workspaceContent');
    
    if (noProjectSelected) {
        noProjectSelected.classList.add('hidden');
        noProjectSelected.style.display = 'none';
    }
    if (workspaceContent) {
        workspaceContent.classList.remove('hidden');
        workspaceContent.style.display = 'block';
    }
    
    const workspaceHeader = document.querySelector('.project-workspace-header');
    if (workspaceHeader) {
        workspaceHeader.innerHTML = `
            <button class="back-to-projects" onclick="window.backToProjects()"><i class="fas fa-arrow-left"></i> К списку проектов</button>
            <h2><i class="fas fa-folder-open"></i> ${escapeHtml(project.project_name)}</h2>
            <p>Статус: ${project.status === 'archived' ? 'В архиве (только чтение)' : 'В работе'} | Смета: ${escapeHtml(project.estimate_name || '—')}</p>
        `;
    }
    
    const isArchived = project.status === 'archived';
    const fileInput = document.getElementById('fileInput');
    const dropArea = document.getElementById('dropArea');
    const submitBtn = document.getElementById('submitBtn');
    
    if (fileInput) fileInput.disabled = isArchived;
    if (dropArea) {
        if (isArchived) {
            dropArea.classList.add('disabled');
            dropArea.style.cursor = 'not-allowed';
            dropArea.style.opacity = '0.6';
        } else {
            dropArea.classList.remove('disabled');
            dropArea.style.cursor = 'pointer';
            dropArea.style.opacity = '1';
        }
    }
    if (submitBtn) {
        submitBtn.disabled = isArchived || !AppState.currentFile;
        if (isArchived) submitBtn.title = 'Архивные проекты доступны только для чтения';
    }
    
    // Сбрасываем файл
    updateState('currentFile', null);
    if (fileInput) fileInput.value = '';
    if (window.updateFileDisplay) window.updateFileDisplay();
    
    if (session && session.codes && safeArray(session.codes).length > 0) {
        displayResultsFromSession(session);
    } else {
        showEmptyState();
    }
    
    updateState('lastSessionId', session ? session.session_id : null);
    updateState('currentResults', session && session.codes ? safeArray(session.codes) : []);
    updateState('currentViewSessionId', null);
}

// ============================================================
// 9. АРХИВИРОВАНИЕ / ВОССТАНОВЛЕНИЕ / УДАЛЕНИЕ
// ============================================================

export async function archiveProject(projectId) {
    if (!confirm('Отправить проект в архив?')) return;
    try {
        const response = await fetch(`/api/projects/${projectId}/archive`, {
            method: 'POST',
            headers: { 'X-User-Id': AppState.currentUser?.id || '' }
        });
        const data = await response.json();
        if (data.success) {
            showSuccess('Проект отправлен в архив');
            loadAllProjects(AppState.projectsCurrentPage);
        } else {
            throw new Error(data.error || 'Ошибка архивации');
        }
    } catch (error) {
        console.error('archiveProject error:', error);
        showError('Ошибка архивации проекта');
    }
}

export async function restoreProject(projectId) {
    try {
        const response = await fetch(`/api/projects/${projectId}/restore`, {
            method: 'POST',
            headers: { 'X-User-Id': AppState.currentUser?.id || '' }
        });
        const data = await response.json();
        if (data.success) {
            showSuccess('Проект восстановлен');
            loadAllProjects(AppState.projectsCurrentPage);
        } else {
            throw new Error(data.error || 'Ошибка восстановления');
        }
    } catch (error) {
        console.error('restoreProject error:', error);
        showError('Ошибка восстановления проекта');
    }
}

export async function deleteProject(projectId) {
    if (!confirm('Удалить проект? Это действие нельзя отменить.')) return;
    try {
        const response = await fetch(`/api/projects/${projectId}`, {
            method: 'DELETE',
            headers: { 'X-User-Id': AppState.currentUser?.id || '' }
        });
        const data = await response.json();
        if (data.success) {
            showSuccess('Проект удален');
            
            const currentPage = AppState.projectsCurrentPage;
            const result = await loadAllProjects(currentPage);
            
            if (result && result.projects && result.projects.length === 0 && currentPage > 1) {
                loadAllProjects(currentPage - 1);
            }
            
            if (AppState.currentProjectId === projectId) {
                updateState('currentProjectId', null);
                updateState('currentProject', null);
            }
        } else {
            throw new Error(data.error || 'Ошибка удаления');
        }
    } catch (error) {
        console.error('deleteProject error:', error);
        showError('Ошибка удаления проекта');
    }
}

// ============================================================
// 10. СОЗДАНИЕ ПРОЕКТА
// ============================================================

export function showNewProjectModal() {
    const modal = document.getElementById('newProjectModal');
    const input = document.getElementById('newProjectName');
    if (modal) {
        if (input) input.value = '';
        modal.style.display = 'flex';
    }
}

export function closeNewProjectModal() {
    const modal = document.getElementById('newProjectModal');
    if (modal) modal.style.display = 'none';
}

export async function createNewProject() {
    const projectName = document.getElementById('newProjectName')?.value.trim();
    if (!projectName) {
        showError('Введите название проекта');
        return;
    }
    closeNewProjectModal();

    try {
        const response = await fetch('/api/projects', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-User-Id': AppState.currentUser?.id || ''
            },
            body: JSON.stringify({ projectName })
        });
        const data = await response.json();

        if (data.success) {
            showSuccess('Проект создан. Выберите его и загрузите файл.');
            updateState('projectsCurrentPage', 1);
            loadAllProjects(1, AppState.currentProjectFilter);
        } else {
            throw new Error(data.error || 'Ошибка создания');
        }
    } catch (error) {
        console.error('createNewProject error:', error);
        showError('Ошибка создания проекта');
    }
}

// ============================================================
// 11. ИСТОРИЯ АНАЛИЗОВ
// ============================================================

export async function loadProjectHistory() {
    if (!AppState.currentProjectId) {
        console.warn('loadProjectHistory: нет текущего проекта');
        return;
    }
    
    const historyList = document.getElementById('historyList');
    if (historyList) {
        historyList.innerHTML = `<div style="padding:20px;text-align:center;color:#9ca3af;">
            <i class="fas fa-spinner fa-spin"></i> Загрузка истории...
        </div>`;
    }
    
    try {
        const response = await fetch(`/api/projects/${AppState.currentProjectId}/sessions`, {
            headers: { 'X-User-Id': AppState.currentUser?.id || '' }
        });
        
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }
        
        const data = await response.json();
        
        if (data.success) {
            updateState('projectSessions', safeArray(data.sessions));
            renderHistoryList(data.sessions, data.current_session_id);
        } else {
            throw new Error(data.error || 'Ошибка загрузки истории');
        }
        
    } catch (error) {
        console.error('loadProjectHistory error:', error);
        if (historyList) {
            historyList.innerHTML = `
                <div style="padding:40px;text-align:center;">
                    <i class="fas fa-exclamation-circle" style="font-size:32px;color:#ef4444;margin-bottom:12px;"></i>
                    <p style="color:#6b7280;">Ошибка загрузки истории</p>
                    <p style="color:#9ca3af;font-size:13px;margin-top:4px;">${error.message}</p>
                    <button onclick="window.loadProjectHistory()" class="btn-sm btn-primary" style="margin-top:16px;">
                        <i class="fas fa-sync-alt"></i> Повторить
                    </button>
                </div>
            `;
        }
    }
}

// ============================================================
// 12. ОТРИСОВКА ИСТОРИИ
// ============================================================

function renderHistoryList(sessions, currentSessionId) {
    const historyList = document.getElementById('historyList');
    if (!historyList) return;
    
    const safeSessions = safeArray(sessions);
    
    if (!safeSessions.length) {
        historyList.innerHTML = `<div style="padding:40px;text-align:center;color:#6b7280;">История анализов пуста</div>`;
        return;
    }
    
    const sortedSessions = [...safeSessions].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    let html = '';
    
    for (const session of sortedSessions) {
        const date = formatMoscowDate(session.created_at);
        const isCurrent = session.session_id === currentSessionId;
        const isActive = session.session_id === AppState.currentViewSessionId;
        
        const isKs2 = session.is_ks2 === 1;
        const sessionType = isKs2 ? '📄 КС-2' : '📊 Смета';
        const sessionTypeBg = isKs2 ? '#fef3c7' : '#e0e7ff';
        const sessionTypeColor = isKs2 ? '#d97706' : '#4f46e5';
        
        let statusIcon = '✅';
        if (session.status === 'error') statusIcon = '❌';
        else if (session.status === 'started') statusIcon = '⏳';
        
        let displayAmount = session.total_amount;
        let amountFormatted = '—';
        if (displayAmount && displayAmount > 0) {
            amountFormatted = displayAmount.toLocaleString('ru-RU', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
            }) + ' ₽';
        }
        
        let displayName = decodeFilename(session.estimate_name || session.filename || 'Без имени');
        if (displayName.length > 50) displayName = displayName.substring(0, 47) + '...';
        
        html += `
            <div class="history-item ${isActive ? 'active' : ''}" 
                 data-session-id="${session.session_id}"
                 data-is-ks2="${isKs2}"
                 onclick="window.viewSessionFromHistory('${session.session_id}')"
                 style="cursor:pointer; border-bottom:1px solid #e5e7eb; transition:all 0.2s; background: ${isActive ? '#eef2ff' : 'white'};">
                <div style="display:flex; justify-content:space-between; align-items:center; padding:14px 16px;">
                    <div style="display:flex; align-items:center; gap:12px; flex:1; min-width:0;">
                        <span style="font-size:20px;">${statusIcon}</span>
                        <div style="min-width:0; flex:1;">
                            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:4px;">
                                <span style="background:${sessionTypeBg}; color:${sessionTypeColor}; padding:2px 10px; border-radius:20px; font-size:11px; font-weight:600;">
                                    ${sessionType}
                                </span>
                                <span style="font-weight:500; color:#1f2937; font-size:13px; word-break:break-word;">
                                    ${escapeHtml(displayName)}
                                </span>
                            </div>
                            <div style="display:flex; gap:12px; font-size:11px; color:#6b7280;">
                                <span>📅 ${date}</span>
                                <span>📊 ${session.total_codes || 0} позиций</span>
                            </div>
                        </div>
                    </div>
                    <div style="text-align:right;">
                        <div style="font-weight:700; font-size:15px; color:#059669; white-space:nowrap;">
                            ${amountFormatted}
                        </div>
                        ${isCurrent ? '<div style="background:#10b981; color:white; padding:2px 8px; border-radius:12px; font-size:9px; margin-top:4px;">Текущий</div>' : ''}
                    </div>
                </div>
            </div>
        `;
    }
    
    historyList.innerHTML = html;
}

// ============================================================
// 13. ПРОСМОТР СЕССИИ ИЗ ИСТОРИИ
// ============================================================

export async function viewSessionFromHistory(sessionId) {
    if (!sessionId) {
        showError('ID сессии не указан');
        return;
    }
    
    try {
        showLoading();
        updateState('currentViewSessionId', sessionId);
        
        const projectId = AppState.currentProjectId;
        if (!projectId) throw new Error('ID проекта не найден');
        
        const sessionInfoResponse = await fetch(`/api/projects/${projectId}/sessions/${sessionId}`, {
            headers: { 'X-User-Id': AppState.currentUser?.id.toString() || '' }
        });
        
        const sessionInfo = await sessionInfoResponse.json();
        
        if (!sessionInfo.success || !sessionInfo.session) {
            throw new Error('Сессия не найдена');
        }
        
        const isKs2 = sessionInfo.session.is_ks2 === 1;
        
        if (isKs2) {
            const response = await fetch(`/api/ks2-sessions/${sessionId}`, {
                headers: { 
                    'X-User-Id': AppState.currentUser?.id.toString() || ''
                }
            });
            
            if (!response.ok) {
                throw new Error(`HTTP ${response.status}: ${response.statusText}`);
            }
            
            const data = await response.json();
            
            if (data.success) {
                if (window.displayKs2Session) {
                    window.displayKs2Session(data);
                } else {
                    displayKs2SessionFallback(data);
                }
                showSuccess(`Загружен КС-2: ${data.session?.filename || 'Без имени'}`);
            } else {
                throw new Error(data.error || 'Ошибка загрузки КС-2 сессии');
            }
        } else {
            const response = await fetch(`/api/projects/${projectId}/sessions/${sessionId}`, {
                headers: { 'X-User-Id': AppState.currentUser?.id.toString() || '' }
            });
            
            const data = await response.json();
            
            if (data.success && data.session) {
                if (window.displayResultsFromSession) {
                    window.displayResultsFromSession(data.session);
                }
                showSuccess(`Загружена смета: ${data.session.filename || 'Без имени'}`);
            } else {
                throw new Error(data.error || 'Ошибка загрузки сессии');
            }
        }
        
        updateHistoryActiveState(sessionId);
        
    } catch (error) {
        console.error('viewSessionFromHistory error:', error);
        showError(`Ошибка загрузки: ${error.message}`);
    } finally {
        hideLoading();
    }
}

// ============================================================
// 14. ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ
// ============================================================

function decodeFilename(filename) {
    if (!filename) return '';
    try {
        let decoded = decodeURIComponent(filename);
        if (decoded !== filename && /[а-яА-Я]/.test(decoded)) {
            return decoded;
        }
    } catch (e) {}
    
    let result = filename;
    const replacements = {
        'Ð': 'С', 'µ': 'м', '°': ' ', 'Ñ': 'С', '': '',
        'â': '-', 'â': '\'', 'â': '"', 'â': '"'
    };
    for (const [from, to] of Object.entries(replacements)) {
        result = result.split(from).join(to);
    }
    
    if (result !== filename) return result;
    return filename;
}

function displayKs2SessionFallback(data) {
    const statsEl = document.getElementById('stats');
    const resultsEl = document.getElementById('results');
    const emptyStateEl = document.getElementById('emptyState');
    
    if (statsEl) {
        statsEl.innerHTML = `
            <div style="background:linear-gradient(135deg,#f59e0b 0%,#d97706 100%);border-radius:20px;padding:24px;margin-bottom:24px;">
                <div style="color:rgba(255,255,255,0.8);font-size:13px;">📊 ИТОГОВАЯ СУММА ПО КС-2</div>
                <div style="color:white;font-size:36px;font-weight:800;">${(data.totalAmount || 0).toLocaleString('ru-RU')} ₽</div>
                <div style="color:rgba(255,255,255,0.6);font-size:12px;">📋 Позиций: ${data.items?.length || 0}</div>
            </div>
        `;
        statsEl.classList.remove('hidden');
    }
    
    if (resultsEl) {
        resultsEl.classList.remove('hidden');
        resultsEl.style.display = 'block';
    }
    if (emptyStateEl) {
        emptyStateEl.classList.add('hidden');
        emptyStateEl.style.display = 'none';
    }
    
    if (typeof window.renderKs2Table === 'function') {
        window.renderKs2Table(data.items);
    } else {
        const tableBody = document.getElementById('ks2TableBody');
        if (tableBody) {
            tableBody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:40px;color:#9ca3af;">Нет данных для отображения</td></tr>`;
        }
    }
}

function updateHistoryActiveState(sessionId) {
    const historyItems = document.querySelectorAll('.history-item');
    historyItems.forEach(item => {
        const itemSessionId = item.dataset.sessionId;
        if (itemSessionId === sessionId) {
            item.classList.add('active');
        } else {
            item.classList.remove('active');
        }
    });
}