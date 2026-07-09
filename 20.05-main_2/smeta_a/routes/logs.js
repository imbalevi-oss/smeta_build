const express = require('express');
const router = express.Router();
const codesDb = require('../../shareds/codes-db');
const logsDb = require('../../shareds/logs-db');
const usersDb = require('../../shareds/users-db');
const logger = require('../../shareds/logger');
const { sendDuplicateError, sendError } = require('../utils/response');

router.get('/api/logs/dashboard', async (req, res) => {
    try {
        const days = parseInt(req.query.days) || 30;
        
        if (isNaN(days) || days < 1 || days > 365) {
            return sendError(res, 'Неверное количество дней (должно быть от 1 до 365)', 400);
        }
        
        const stats = await logsDb.getDashboardStats(days);
        res.json(stats);
    } catch (err) {
        console.error('Error fetching dashboard stats:', err);
        res.status(500).json({ error: 'Ошибка загрузки статистики' });
    }
});

router.get('/api/logs/sessions', async (req, res) => {
    try {
        const limit = parseInt(req.query.limit) || 50;
        const offset = parseInt(req.query.offset) || 0;
        
        if (isNaN(limit) || limit < 1 || limit > 1000) {
            return sendError(res, 'Неверный лимит (должен быть от 1 до 1000)', 400);
        }
        
        if (isNaN(offset) || offset < 0) {
            return sendError(res, 'Неверное смещение', 400);
        }
        
        const sessions = await logsDb.getSessionsHistory(limit, offset);
        res.json(sessions);
    } catch (err) {
        console.error('Error fetching sessions:', err);
        res.status(500).json({ error: 'Ошибка загрузки сессий' });
    }
});

router.get('/api/logs/sessions/:sessionId', async (req, res) => {
    try {
        const { sessionId } = req.params;
        
        if (!sessionId || typeof sessionId !== 'string') {
            return sendError(res, 'Неверный идентификатор сессии', 400);
        }
        
        const session = await logsDb.getSessionDetails(sessionId);
        
        if (!session) {
            return sendError(res, 'Сессия не найдена', 404);
        }
        
        res.json(session);
    } catch (err) {
        console.error('Error fetching session details:', err);
        res.status(500).json({ error: 'Ошибка загрузки деталей сессии' });
    }
});
// server.js - добавить новые маршруты

module.exports = router;
