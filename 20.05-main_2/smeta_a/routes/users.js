const express = require('express');
const router = express.Router();
const codesDb = require('../../shareds/codes-db');
const logsDb = require('../../shareds/logs-db');
const usersDb = require('../../shareds/users-db');
const logger = require('../../shareds/logger');
const { sendDuplicateError, sendError } = require('../utils/response');

router.get('/api/users', async (req, res) => {
    try {
        const users = await usersDb.getAllUsers();
        const safeUsers = users.map(user => {
            const { password, ...safeUser } = user;
            return safeUser;
        });
        res.json(safeUsers);
    } catch (err) {
        console.error('Error fetching users:', err);
        res.status(500).json({ error: 'Ошибка загрузки пользователей' });
    }
});

router.get('/api/users/:id', async (req, res) => {
    try {
        const userId = parseInt(req.params.id);
        
        if (isNaN(userId)) {
            return sendError(res, 'Неверный идентификатор пользователя', 400);
        }
        
        const user = await usersDb.getUserById(userId);
        
        if (!user) {
            return sendError(res, 'Пользователь не найден', 404);
        }
        
        const { password, ...safeUser } = user;
        res.json(safeUser);
    } catch (err) {
        console.error('Error fetching user:', err);
        res.status(500).json({ error: 'Ошибка загрузки пользователя' });
    }
});

router.post('/api/users', async (req, res) => {
    try {
        const { username, password, institution, fullname, role } = req.body;
        
        if (!username || !password) {
            return sendError(res, 'Имя пользователя и пароль обязательны', 400);
        }
        
        if (password.length < 4) {
            return sendError(res, 'Пароль должен содержать минимум 4 символа', 400);
        }
        
        if (username.length < 3) {
            return sendError(res, 'Логин должен содержать минимум 3 символа', 400);
        }
        
        const existingUser = await usersDb.findUserByUsername(username);
        if (existingUser) {
            return res.status(409).json({ 
                error: 'Пользователь уже существует',
                details: `Пользователь с логином "${username}" уже зарегистрирован`,
                field: 'username',
                value: username
            });
        }
        
        const userId = await usersDb.createUser(username, password, institution, fullname, role || 'user');
        
        await logger.logAdminAction(
            req.body.adminName || 'admin',
            'create_user',
            'user',
            userId,
            { username, institution, fullname, role },
            req.headers['x-forwarded-for'] || req.socket.remoteAddress
        );
        
        res.json({ success: true, id: userId, message: 'Пользователь успешно создан' });
    } catch (err) {
        console.error('Error creating user:', err);
        
        if (err.code === 'SQLITE_CONSTRAINT') {
            return res.status(409).json({ error: 'Пользователь с таким логином уже существует' });
        }
        
        res.status(500).json({ error: 'Ошибка при создании пользователя' });
    }
});

router.put('/api/users/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const userId = parseInt(id);
        
        if (isNaN(userId)) {
            return sendError(res, 'Неверный идентификатор пользователя', 400);
        }
        
        const { username } = req.body;
        
        if (username) {
            const existingUser = await usersDb.findUserByUsername(username);
            if (existingUser && existingUser.id !== userId) {
                return res.status(409).json({ 
                    error: 'Пользователь уже существует',
                    details: `Пользователь с логином "${username}" уже зарегистрирован`,
                    field: 'username',
                    value: username
                });
            }
        }
        
        const success = await usersDb.updateUser(userId, req.body);
        
        if (!success) {
            return sendError(res, 'Пользователь не найден', 404);
        }
        
        await logger.logAdminAction(
            req.body.adminName || 'admin',
            'update_user',
            'user',
            userId,
            req.body,
            req.headers['x-forwarded-for'] || req.socket.remoteAddress
        );
        
        res.json({ success: true, message: 'Пользователь успешно обновлен' });
    } catch (err) {
        console.error('Error updating user:', err);
        res.status(500).json({ error: 'Ошибка при обновлении пользователя' });
    }
});

router.delete('/api/users/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const userId = parseInt(id);
        
        if (isNaN(userId)) {
            return sendError(res, 'Неверный идентификатор пользователя', 400);
        }
        
        const success = await usersDb.deleteUser(userId);
        
        if (!success) {
            return sendError(res, 'Пользователь не найден или это администратор', 404);
        }
        
        await logger.logAdminAction(
            req.body.adminName || 'admin',
            'delete_user',
            'user',
            userId,
            {},
            req.headers['x-forwarded-for'] || req.socket.remoteAddress
        );
        
        res.json({ success: true, message: 'Пользователь успешно удален' });
    } catch (err) {
        console.error('Error deleting user:', err);
        res.status(500).json({ error: 'Ошибка при удалении пользователя' });
    }
});

module.exports = router;
