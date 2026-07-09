const express = require('express');
const router = express.Router();
const codesDb = require('../../shareds/codes-db');
const logsDb = require('../../shareds/logs-db');
const usersDb = require('../../shareds/users-db');
const logger = require('../../shareds/logger');
const { sendDuplicateError, sendError } = require('../utils/response');

router.get('/api/analytics/user-sessions', async (req, res) => {
    try {
        const { user_name, days, project_id } = req.query;
        if (!user_name) return sendError(res, 'Не указан пользователь', 400);
        const daysNum = parseInt(days) || 30;
        const projectId = project_id ? parseInt(project_id) : null;
        const sessions = await logsDb.getUserSessions(user_name, daysNum, projectId);
        res.json(sessions);
    } catch (err) {
        console.error('Error fetching user sessions:', err);
        res.status(500).json({ error: 'Ошибка загрузки сессий пользователя' });
    }
});
// server.js - добавить новые маршруты

module.exports = router;
