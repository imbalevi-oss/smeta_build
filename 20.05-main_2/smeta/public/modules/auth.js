// public/modules/auth.js

import { AppState, updateState } from './state.js';
import { showSuccess, showLoginError, showError } from './ui-notifications.js';
import { loadAllProjects } from './projects.js';
import { switchToProjectsTab } from '../components/navigation.js';
import { resetFile } from './file-handler.js';
import { escapeHtml } from '../utils/helpers.js';

// ==================== ТОКЕНЫ ====================

export function getTokens() {
    return {
        accessToken: localStorage.getItem('analyzer_access_token'),
        refreshToken: localStorage.getItem('analyzer_refresh_token')
    };
}

function saveTokens(accessToken, refreshToken) {
    localStorage.setItem('analyzer_access_token', accessToken);
    localStorage.setItem('analyzer_refresh_token', refreshToken);
}

function clearTokens() {
    localStorage.removeItem('analyzer_access_token');
    localStorage.removeItem('analyzer_refresh_token');
    localStorage.removeItem('analyzer_user_id');
}

// ==================== ОБНОВЛЕНИЕ UI ====================

function updateUserDisplay(user) {
    if (!user) return;
    
    const userNameSpan = document.getElementById('userName');
    if (userNameSpan) {
        userNameSpan.textContent = user.fullname || user.username;
    }
    
    const institutionSpan = document.getElementById('userInstitution');
    if (institutionSpan) {
        institutionSpan.textContent = user.institution || '';
    }
    
    const roleSpan = document.getElementById('userRole');
    if (roleSpan) {
        const roleMap = { 
            admin: 'Администратор', 
            manager: 'Менеджер', 
            user: 'Пользователь' 
        };
        roleSpan.textContent = roleMap[user.role] || user.role || 'Пользователь';
    }
}

function updateAvatarInUI(user) {
    if (!user) return;
    
    const avatar = user.avatar || 'default';
    const avatarImg = document.getElementById('userAvatarImg');
    const avatarIcon = document.querySelector('.user-avatar i');
    
    if (avatarImg) {
        avatarImg.src = `/avatars/${avatar}.svg`;
        avatarImg.style.display = 'block';
        avatarImg.alt = 'Аватар пользователя';
        avatarImg.onerror = function() {
            this.style.display = 'none';
            if (avatarIcon) avatarIcon.style.display = 'block';
        };
    }
    
    if (avatarIcon) {
        avatarIcon.style.display = 'none';
    }
}

function updateTabsState() {
    const tabWorkspace = document.getElementById('tabWorkspace');
    if (AppState.currentProjectId) {
        if (tabWorkspace) {
            tabWorkspace.classList.remove('disabled');
            tabWorkspace.removeAttribute('disabled');
        }
        
        const existingIndicator = document.querySelector('.selected-project-indicator');
        if (existingIndicator) existingIndicator.remove();
        
        if (AppState.currentProject) {
            const userNameSpan = document.getElementById('userName');
            if (userNameSpan) {
                const indicator = document.createElement('span');
                indicator.className = 'selected-project-indicator';
                indicator.innerHTML = `<i class="fas fa-check-circle"></i> Проект: ${escapeHtml(AppState.currentProject.project_name)}`;
                userNameSpan.parentNode?.appendChild(indicator);
            }
        }
    } else {
        if (tabWorkspace) {
            tabWorkspace.classList.add('disabled');
            tabWorkspace.setAttribute('disabled', 'disabled');
        }
        const indicator = document.querySelector('.selected-project-indicator');
        if (indicator) indicator.remove();
    }
}

// ==================== ЛОГИН ====================

export async function login() {
    const usernameInput = document.getElementById('loginUsername');
    const passwordInput = document.getElementById('loginPassword');
    
    if (!usernameInput || !passwordInput) {
        showLoginError('Ошибка формы входа');
        return;
    }
    
    const username = usernameInput.value.trim();
    const password = passwordInput.value;
    
    if (!username || !password) {
        showLoginError('Введите логин и пароль');
        return;
    }
    
    const loginBtn = document.querySelector('.login-btn');
    const originalBtnText = loginBtn?.innerHTML || 'Войти';
    if (loginBtn) {
        loginBtn.disabled = true;
        loginBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Вход...';
    }
    
    try {
        const response = await fetch('/api/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password })
        });
        
        const data = await response.json();
        
        if (response.ok && data.success) {
            const user = data.user;
            updateState('currentUser', user);
            
            localStorage.setItem('analyzer_user_id', user.id);
            
            updateUserDisplay(user);
            updateAvatarInUI(user);
            
            const loginScreen = document.getElementById('loginScreen');
            const appContainer = document.getElementById('appContainer');
            
            if (loginScreen) loginScreen.classList.add('hidden');
            if (appContainer) appContainer.classList.remove('hidden');
            
            await loadAllProjects();
            switchToProjectsTab();
            updateTabsState();
            
            showSuccess(`Добро пожаловать, ${user.fullname || user.username}!`);
        } else {
            showLoginError(data.message || 'Неверное имя пользователя или пароль');
        }
    } catch (err) {
        console.error('Ошибка входа:', err);
        showLoginError(err.message || 'Ошибка соединения с сервером');
    } finally {
        if (loginBtn) {
            loginBtn.disabled = false;
            loginBtn.innerHTML = originalBtnText;
        }
    }
}

// ==================== ВЫХОД ====================

export async function logout() {
    try {
        await fetch('/api/logout', { method: 'POST' });
    } catch (err) {
        console.error('Ошибка выхода:', err);
    }
    
    clearTokens();
    updateState('currentUser', null);
    updateState('currentProjectId', null);
    updateState('currentProject', null);
    updateState('currentProjectFilter', 'all');
    updateState('projectsLoaded', false);
    updateState('allProjects', []);
    updateState('filteredProjects', []);
    
    resetFile();
    
    const avatarImg = document.getElementById('userAvatarImg');
    if (avatarImg) {
        avatarImg.src = '/avatars/default.svg';
        avatarImg.style.display = 'block';
    }
    const icon = document.querySelector('.user-avatar i');
    if (icon) icon.style.display = 'none';
    
    const loginScreen = document.getElementById('loginScreen');
    const appContainer = document.getElementById('appContainer');
    
    if (loginScreen) loginScreen.classList.remove('hidden');
    if (appContainer) appContainer.classList.add('hidden');
    
    const usernameInput = document.getElementById('loginUsername');
    const passwordInput = document.getElementById('loginPassword');
    
    if (usernameInput) usernameInput.value = '';
    if (passwordInput) passwordInput.value = '';
    
    showSuccess('Вы вышли из системы');
}

// ==================== ПРОВЕРКА АВТОРИЗАЦИИ ====================

export async function checkAuth() {
    const userId = localStorage.getItem('analyzer_user_id');
    
    if (userId) {
        try {
            const response = await fetch(`/api/users/${userId}`);
            
            if (response.ok) {
                const user = await response.json();
                updateState('currentUser', user);
                
                updateUserDisplay(user);
                updateAvatarInUI(user);
                
                const loginScreen = document.getElementById('loginScreen');
                const appContainer = document.getElementById('appContainer');
                
                if (loginScreen) loginScreen.classList.add('hidden');
                if (appContainer) appContainer.classList.remove('hidden');
                
                await loadAllProjects();
                switchToProjectsTab();
                updateTabsState();
            } else {
                localStorage.removeItem('analyzer_user_id');
            }
        } catch (err) {
            console.error('Ошибка проверки авторизации:', err);
            localStorage.removeItem('analyzer_user_id');
        }
    }
}

// ==================== АВАТАРКИ ====================

export function getUserAvatar(user) {
    if (!user) return '/avatars/default.svg';
    const avatar = user.avatar || 'default';
    return `/avatars/${avatar}.svg`;
}

export async function updateUserAvatar(userId, avatar) {
    try {
        const response = await fetch(`/api/users/${userId}/avatar`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-User-Id': userId.toString()
            },
            body: JSON.stringify({ avatar })
        });
        
        const data = await response.json();
        
        if (data.success) {
            if (AppState.currentUser) {
                AppState.currentUser.avatar = avatar;
            }
            updateAvatarDisplay(avatar);
            return true;
        } else {
            throw new Error(data.error || 'Ошибка обновления');
        }
    } catch (err) {
        console.error('Ошибка обновления аватарки:', err);
        showError('Не удалось обновить аватарку');
        return false;
    }
}

export function updateAvatarDisplay(avatar) {
    if (!avatar) return;
    
    const avatarImg = document.getElementById('userAvatarImg');
    if (avatarImg) {
        avatarImg.src = `/avatars/${avatar}.svg`;
        avatarImg.style.display = 'block';
        avatarImg.onerror = function() {
            this.style.display = 'none';
            const icon = document.querySelector('.user-avatar i');
            if (icon) icon.style.display = 'block';
        };
    }
    
    const icon = document.querySelector('.user-avatar i');
    if (icon) icon.style.display = 'none';
}

// public/modules/auth.js - обновленная функция showAvatarModal

export async function showAvatarModal() {
    let modal = document.getElementById('avatarModal');
    
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'avatarModal';
        modal.className = 'modal';
        modal.style.display = 'flex';
        modal.innerHTML = `
            <div class="modal-content" style="max-width: 700px; padding: 40px; border-radius: 28px;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 28px;">
                    <h3 style="font-size: 28px; font-weight: 700; color: #1f2937; display: flex; align-items: center; gap: 14px; margin: 0;">
                        <i class="fas fa-image" style="color: #667eea; font-size: 28px;"></i> 
                        Выберите аватарку
                    </h3>
                    <button onclick="window.closeAvatarModal()" style="
                        background: none;
                        border: none;
                        font-size: 28px;
                        color: #94a3b8;
                        cursor: pointer;
                        padding: 8px;
                        border-radius: 12px;
                        transition: all 0.2s ease;
                        width: 48px;
                        height: 48px;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                    " onmouseenter="this.style.background='#f1f5f9'" onmouseleave="this.style.background='transparent'">
                        <i class="fas fa-times"></i>
                    </button>
                </div>
                <div style="margin-bottom: 24px; padding: 16px 20px; background: #f8fafc; border-radius: 16px; display: flex; align-items: center; gap: 16px;">
                    <i class="fas fa-info-circle" style="color: #667eea; font-size: 20px;"></i>
                    <span style="color: #475569; font-size: 14px;">Нажмите на понравившуюся аватарку, чтобы установить её</span>
                </div>
                <div id="avatarGrid" style="
                    display: grid; 
                    grid-template-columns: repeat(5, 1fr); 
                    gap: 16px; 
                    margin: 0 0 24px 0;
                    max-height: 480px;
                    overflow-y: auto;
                    padding: 8px 4px;
                ">
                    <div style="text-align: center; color: #9ca3af; padding: 40px; grid-column: 1 / -1;">
                        <i class="fas fa-spinner fa-spin fa-2x"></i>
                        <div style="margin-top: 12px;">Загрузка аватарок...</div>
                    </div>
                </div>
                <div class="modal-buttons" style="display: flex; gap: 12px; justify-content: flex-end; border-top: 1px solid #e2e8f0; padding-top: 20px;">
                    <button class="btn-gray" onclick="window.closeAvatarModal()" style="
                        padding: 12px 28px;
                        border-radius: 12px;
                        font-size: 15px;
                        font-weight: 600;
                        background: #f1f5f9;
                        border: 1px solid #e2e8f0;
                        color: #475569;
                        cursor: pointer;
                        transition: all 0.2s ease;
                    " onmouseenter="this.style.background='#e2e8f0'" onmouseleave="this.style.background='#f1f5f9'">
                        <i class="fas fa-times"></i> Отмена
                    </button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
    }
    
    modal.style.display = 'flex';
    
    try {
        const response = await fetch('/api/avatars/list');
        const data = await response.json();
        
        if (data.success) {
            const grid = document.getElementById('avatarGrid');
            const currentAvatar = AppState.currentUser?.avatar || 'default';
            
            grid.innerHTML = data.avatars.map(av => {
                const displayName = {
                    'default': 'Стандартный',
                    'cat': 'Кот',
                    'dog': 'Собака',
                    'fox': 'Лиса',
                    'panda': 'Панда',
                    'owl': 'Сова',
                    'rabbit': 'Кролик',
                    'bear': 'Медведь',
                    'deer': 'Олень',
                    'wolf': 'Волк',
                    'lion': 'Лев',
                    'tiger': 'Тигр',
                    'elephant': 'Слон',
                    'dolphin': 'Дельфин',
                    'eagle': 'Орёл'
                }[av.name] || av.name;
                
                return `
                    <div class="avatar-option ${av.name === currentAvatar ? 'selected' : ''}" 
                         data-avatar="${av.name}"
                         onclick="window.selectAvatar('${av.name}')"
                         style="
                            cursor: pointer;
                            border-radius: 20px;
                            padding: 12px 8px 10px 8px;
                            border: 4px solid ${av.name === currentAvatar ? '#667eea' : 'transparent'};
                            background: ${av.name === currentAvatar ? 'rgba(102, 126, 234, 0.08)' : 'transparent'};
                            transition: all 0.25s ease;
                            text-align: center;
                            position: relative;
                         "
                         onmouseenter="
                            this.style.transform='scale(1.08)';
                            this.style.boxShadow='0 8px 25px rgba(0,0,0,0.12)';
                            this.style.borderColor='${av.name === currentAvatar ? '#667eea' : '#cbd5e1'}';
                         "
                         onmouseleave="
                            this.style.transform='scale(1)';
                            this.style.boxShadow='none';
                            this.style.borderColor='${av.name === currentAvatar ? '#667eea' : 'transparent'}';
                         "
                    >
                        <img src="${av.url}" alt="${av.name}" 
                             style="
                                width: 80px; 
                                height: 80px; 
                                border-radius: 50%; 
                                display: block; 
                                margin: 0 auto 8px; 
                                background: #f1f5f9;
                                border: 2px solid #e2e8f0;
                                transition: all 0.25s ease;
                             ">
                        <div style="font-size: 13px; color: ${av.name === currentAvatar ? '#667eea' : '#6b7280'}; font-weight: ${av.name === currentAvatar ? '700' : '500'};">
                            ${displayName}
                        </div>
                        ${av.name === currentAvatar ? '<div style="color: #667eea; font-size: 14px; margin-top: 4px; font-weight: 700;">✓ Выбрана</div>' : ''}
                        ${av.name === currentAvatar ? '<div style="position: absolute; top: -6px; right: -6px; background: #667eea; color: white; border-radius: 50%; width: 28px; height: 28px; display: flex; align-items: center; justify-content: center; font-size: 12px; border: 2px solid white;"><i class="fas fa-check"></i></div>' : ''}
                    </div>
                `;
            }).join('');
        }
    } catch (err) {
        console.error('Ошибка загрузки аватарок:', err);
        document.getElementById('avatarGrid').innerHTML = `
            <div style="grid-column: 1 / -1; text-align: center; color: #ef4444; padding: 40px;">
                <i class="fas fa-exclamation-circle fa-2x"></i>
                <div style="margin-top: 12px;">Ошибка загрузки аватарок</div>
                <button onclick="window.showAvatarModal()" style="margin-top: 12px; padding: 8px 20px; background: #667eea; color: white; border: none; border-radius: 8px; cursor: pointer;">
                    <i class="fas fa-sync-alt"></i> Повторить
                </button>
            </div>
        `;
    }
}

// ==================== ЗАКРЫТИЕ МОДАЛКИ ====================

export function closeAvatarModal() {
    const modal = document.getElementById('avatarModal');
    if (modal) modal.style.display = 'none';
}

// ==================== ВЫБОР АВАТАРКИ ====================

export async function selectAvatar(avatar) {
    if (!AppState.currentUser) {
        showError('Пользователь не авторизован');
        return;
    }
    
    const userId = AppState.currentUser.id;
    const success = await updateUserAvatar(userId, avatar);
    
    if (success) {
        const avatarImgs = document.querySelectorAll('.user-avatar-img');
        avatarImgs.forEach(img => {
            img.src = `/avatars/${avatar}.svg`;
        });
        closeAvatarModal();
        showSuccess('Аватарка обновлена!');
    }
}

// ==================== ГЛОБАЛЬНЫЕ ФУНКЦИИ ДЛЯ HTML ====================

window.login = login;
window.logout = logout;
window.checkAuth = checkAuth;
window.showAvatarModal = showAvatarModal;
window.selectAvatar = selectAvatar;
window.closeAvatarModal = closeAvatarModal;
window.updateAvatarDisplay = updateAvatarDisplay;

// ==================== ЭКСПОРТ ====================

