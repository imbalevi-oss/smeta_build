const express = require('express');
const router = express.Router();
const codesDb = require('../../shareds/codes-db');
const logsDb = require('../../shareds/logs-db');
const usersDb = require('../../shareds/users-db');
const logger = require('../../shareds/logger');
const { sendDuplicateError, sendError } = require('../utils/response');

router.post('/api/admin/login', async (req, res) => {
    try {
        const { username, password } = req.body;
        
        if (!username || !password) {
            return sendError(res, 'Имя пользователя и пароль обязательны', 400);
        }
        
        const user = await usersDb.authenticate(username, password);
        
        if (!user) {
            return sendError(res, 'Неверное имя пользователя или пароль', 401);
        }
        
        if (user.role !== 'admin') {
            return sendError(res, 'Доступ запрещен. Требуются права администратора.', 403);
        }
        
        res.json({
            success: true,
            user: {
                id: user.id,
                username: user.username,
                fullname: user.fullname,
                institution: user.institution,
                role: user.role
            }
        });
    } catch (err) {
        console.error('Login error:', err);
        res.status(500).json({ error: 'Внутренняя ошибка сервера' });
    }
});

module.exports = router;
