// routes/auth.js

const express = require('express');
const router = express.Router();
const usersDb = require('../../shareds/users-db');

/**
 * POST /api/login
 * Логин пользователя с возвратом аватарки
 */
router.post('/login', async (req, res) => {
    const { username, password } = req.body;
    
    if (!username || !password) {
        return res.status(400).json({
            success: false,
            error: 'Неверные данные',
            message: 'Введите логин и пароль'
        });
    }
    
    try {
        const user = await usersDb.authenticate(username, password);
        
        if (!user) {
            return res.status(401).json({
                success: false,
                error: 'Неверные учетные данные',
                message: 'Неверный логин или пароль'
            });
        }
        
        if (user.is_active === 0) {
            return res.status(401).json({
                success: false,
                error: 'Доступ запрещен',
                message: 'Учетная запись заблокирована'
            });
        }
        
        // Получаем полную информацию с аватаркой
        const fullUser = await usersDb.getUserById(user.id);
        
        res.json({
            success: true,
            user: {
                id: fullUser.id,
                username: fullUser.username,
                fullname: fullUser.fullname || fullUser.username,
                role: fullUser.role || 'user',
                institution: fullUser.institution || '',
                avatar: fullUser.avatar || 'default'  // <-- ВАЖНО: возвращаем аватарку
            }
        });
        
    } catch (err) {
        console.error('[auth] Ошибка входа:', err);
        res.status(500).json({
            success: false,
            error: 'Ошибка сервера',
            message: 'Не удалось выполнить вход'
        });
    }
});

/**
 * GET /api/users/:id
 * Получение информации о пользователе с аватаркой
 */
router.get('/users/:id', async (req, res) => {
    const userId = parseInt(req.params.id);
    
    if (isNaN(userId)) {
        return res.status(400).json({
            success: false,
            error: 'Неверный идентификатор пользователя'
        });
    }
    
    try {
        const user = await usersDb.getUserById(userId);
        
        if (!user) {
            return res.status(404).json({
                success: false,
                error: 'Пользователь не найден'
            });
        }
        
        res.json({
            id: user.id,
            username: user.username,
            fullname: user.fullname,
            institution: user.institution,
            role: user.role,
            avatar: user.avatar || 'default'  // <-- ВАЖНО: возвращаем аватарку
        });
    } catch (err) {
        console.error('[auth] Ошибка:', err);
        res.status(500).json({
            success: false,
            error: 'Ошибка сервера'
        });
    }
});

/**
 * GET /api/verify
 * Проверка сессии
 */
router.get('/verify', (req, res) => {
    res.json({ success: true });
});

/**
 * POST /api/logout
 * Выход из системы
 */
router.post('/logout', (req, res) => {
    res.json({ success: true, message: 'Выход выполнен' });
});

module.exports = router;