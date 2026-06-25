// public/analyzer.js

import { AppState, updateState, resetState } from './modules/state.js';
import { 
    showLoading, hideLoading, showError, showSuccess, showLoginError 
} from './modules/ui-notifications.js';
import { 
    login, logout, checkAuth, showAvatarModal, selectAvatar, 
    closeAvatarModal, updateAvatarDisplay 
} from './modules/auth.js';
import { 
    loadAllProjects, selectProject, openProject, archiveProject, restoreProject, 
    deleteProject, filterProjectsByStatus, viewSessionFromHistory, changeProjectsPage,
    showNewProjectModal, closeNewProjectModal, createNewProject, loadProjectHistory
} from './modules/projects.js';
import { updateFileDisplay, resetFile, resetWorkspace, updateKs2Display, resetKs2 } from './modules/file-handler.js';
import { uploadNewVersionToProject, displayResultsFromSession, showEmptyState } from './modules/analysis.js';
import { filterAndDisplayResults, renderUnifiedTable, showEstimateResultsView, showKs2ResultsView, renderKs2Table } from './modules/results-renderer.js';
import { generateFullReport, downloadExcelReport, copyFilteredCodes, exportToWord } from './modules/reports.js';
import { 
    switchToProjectsTab, switchToWorkspaceTab, backToProjects, 
    initFilters, switchCheckMode, initEventListeners 
} from './components/navigation.js';
import { analyzeKs2, exportKs2ToExcel, displayKs2Session } from './modules/analysis-ks2.js';
import { compareEstimateWithKs2, exportComparisonToExcel } from './modules/comparison.js';


// ==================== ГЛОБАЛЬНЫЕ ФУНКЦИИ ДЛЯ HTML ====================

// Auth
window.login = login;
window.logout = logout;
window.checkAuth = checkAuth;
window.showAvatarModal = showAvatarModal;
window.selectAvatar = selectAvatar;
window.closeAvatarModal = closeAvatarModal;

// Projects - ВСЕ ФУНКЦИИ ПРОЕКТОВ
window.loadAllProjects = loadAllProjects;
window.selectProject = selectProject;
window.openProject = openProject;
window.archiveProject = archiveProject;
window.restoreProject = restoreProject;
window.deleteProject = deleteProject;
window.showNewProjectModal = showNewProjectModal;
window.closeNewProjectModal = closeNewProjectModal;
window.createNewProject = createNewProject;
window.filterProjectsByStatus = filterProjectsByStatus;
window.loadProjectHistory = loadProjectHistory;
window.viewSessionFromHistory = viewSessionFromHistory;

// Navigation
window.backToProjects = backToProjects;
window.switchCheckMode = switchCheckMode;

// Analysis
window.uploadNewVersionToProject = uploadNewVersionToProject;
window.displayResultsFromSession = displayResultsFromSession;
window.showEmptyState = showEmptyState;
window.analyzeKs2 = analyzeKs2;
window.displayKs2Session = displayKs2Session;

// Results
window.filterAndDisplayResults = filterAndDisplayResults;
window.renderUnifiedTable = renderUnifiedTable;
window.renderKs2Table = renderKs2Table;
window.showEstimateResultsView = showEstimateResultsView;
window.showKs2ResultsView = showKs2ResultsView;

// Reports
window.generateFullReport = generateFullReport;
window.downloadExcelReport = downloadExcelReport;
window.copyFilteredCodes = copyFilteredCodes;
window.exportToWord = exportToWord;

// Comparison
window.compareEstimateWithKs2 = compareEstimateWithKs2;
window.exportComparisonToExcel = exportComparisonToExcel;
window.copyAllFilesReport = copyAllFilesReport;
// File handlers
window.updateFileDisplay = updateFileDisplay;
window.updateKs2Display = updateKs2Display;
window.resetFile = resetFile;
window.resetKs2 = resetKs2;
window.resetWorkspace = resetWorkspace;

// Theme
window.toggleTheme = toggleTheme;
window.applyTheme = applyTheme;
window.changeProjectsPage = changeProjectsPage;
window.loadAllProjects = loadAllProjects;
// Toggle details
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

// ==================== ТЕМА ====================

function applyTheme() {
    const savedTheme = localStorage.getItem('analyzer_theme');
    if (savedTheme === 'dark') {
        document.body.classList.add('dark-theme');
    } else {
        document.body.classList.remove('dark-theme');
    }
    updateThemeIcon();
}

function toggleTheme() {
    document.body.classList.toggle('dark-theme');
    const isDark = document.body.classList.contains('dark-theme');
    localStorage.setItem('analyzer_theme', isDark ? 'dark' : 'light');
    updateThemeIcon();
}

function updateThemeIcon() {
    const btn = document.querySelector('.theme-toggle i');
    if (!btn) return;
    const isDark = document.body.classList.contains('dark-theme');
    btn.className = isDark ? 'fas fa-sun' : 'fas fa-moon';
}

// ==================== ИНИЦИАЛИЗАЦИЯ ====================

document.addEventListener('DOMContentLoaded', () => {
    applyTheme();
    checkAuth();
    initFilters();
    initEventListeners();
    
    // Привязываем кнопки анализа
    const analyzeEstimateBtn = document.getElementById('analyzeEstimateBtn');
    if (analyzeEstimateBtn) {
        analyzeEstimateBtn.addEventListener('click', () => {
            uploadNewVersionToProject();
        });
    }
    
    const analyzeKs2Btn = document.getElementById('analyzeKs2Btn');
    if (analyzeKs2Btn) {
        analyzeKs2Btn.addEventListener('click', () => {
            analyzeKs2();
        });
    }
    
    // Привязываем обработчики загрузки файлов
    const fileInput = document.getElementById('fileInput');
    if (fileInput) {
 fileInput.addEventListener('change', (e) => {
    if (e.target.files.length > 0) {
        const files = Array.from(e.target.files);
        const currentFiles = AppState.estimateFiles || [];
        updateState('estimateFiles', [...currentFiles, ...files]);
        if (window.updateEstimateFileDisplay) window.updateEstimateFileDisplay();
        const btn = document.getElementById('analyzeEstimateBtn');
        if (btn) btn.disabled = false;
        showSuccess(`Добавлено ${files.length} файлов сметы`);
    }
});
    }
    
    // Drag and drop для сметы
    const dropArea = document.getElementById('dropArea');
    if (dropArea) {
        dropArea.addEventListener('dragover', (e) => {
            e.preventDefault();
            dropArea.classList.add('drag-over');
        });
        dropArea.addEventListener('dragleave', () => {
            dropArea.classList.remove('drag-over');
        });
    dropArea.addEventListener('drop', (e) => {
    e.preventDefault();
    dropArea.classList.remove('drag-over');
    if (e.dataTransfer.files.length > 0) {
        const files = Array.from(e.dataTransfer.files);
        const validFiles = files.filter(f => {
            const ext = f.name.split('.').pop().toLowerCase();
            return ['xlsx', 'xls'].includes(ext);
        });
        if (validFiles.length > 0) {
            const currentFiles = AppState.estimateFiles || [];
            updateState('estimateFiles', [...currentFiles, ...validFiles]);
            if (window.updateEstimateFileDisplay) window.updateEstimateFileDisplay();
            const btn = document.getElementById('analyzeEstimateBtn');
            if (btn) btn.disabled = false;
            showSuccess(`Добавлено ${validFiles.length} файлов сметы`);
        } else {
            showError('Поддерживаются только .xlsx и .xls');
        }
    }
});
        dropArea.addEventListener('click', () => {
            if (!dropArea.classList.contains('disabled')) {
                fileInput?.click();
            }
        });
    }
    
    // Drag and drop для КС-2
    const ks2Area = document.getElementById('ks2Area');
    const ks2Input = document.getElementById('ks2Input');
    if (ks2Area && ks2Input) {
        ks2Area.addEventListener('dragover', (e) => {
            e.preventDefault();
            ks2Area.classList.add('drag-over');
        });
        ks2Area.addEventListener('dragleave', () => {
            ks2Area.classList.remove('drag-over');
        });
        ks2Area.addEventListener('drop', (e) => {
            e.preventDefault();
            ks2Area.classList.remove('drag-over');
            if (e.dataTransfer.files.length > 0) {
                const files = Array.from(e.dataTransfer.files);
                const validFiles = files.filter(f => {
                    const ext = f.name.split('.').pop().toLowerCase();
                    return ['xlsx', 'xls'].includes(ext);
                });
                if (validFiles.length > 0) {
                    const currentFiles = AppState.ks2Files || [];
                    updateState('ks2Files', [...currentFiles, ...validFiles]);
                    updateKs2Display();
                    const btn = document.getElementById('analyzeKs2Btn');
                    if (btn) btn.disabled = false;
                    showSuccess(`Добавлено ${validFiles.length} файлов КС-2`);
                } else {
                    showError('Поддерживаются только .xlsx и .xls');
                }
            }
        });
        ks2Area.addEventListener('click', () => {
            if (!ks2Area.classList.contains('disabled')) {
                ks2Input.click();
            }
        });
        ks2Input.addEventListener('change', (e) => {
            if (e.target.files.length > 0) {
                const files = Array.from(e.target.files);
                const currentFiles = AppState.ks2Files || [];
                updateState('ks2Files', [...currentFiles, ...files]);
                updateKs2Display();
                const btn = document.getElementById('analyzeKs2Btn');
                if (btn) btn.disabled = false;
                showSuccess(`Добавлено ${files.length} файлов КС-2`);
            }
        });
    }
});