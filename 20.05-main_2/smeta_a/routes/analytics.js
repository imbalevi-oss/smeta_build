const express = require('express');
const router = express.Router();
const codesDb = require('../../shareds/codes-db');
const logsDb = require('../../shareds/logs-db');
const usersDb = require('../../shareds/users-db');
const logger = require('../../shareds/logger');
const { sendDuplicateError, sendError } = require('../utils/response');

router.get('/api/analytics', async (req, res) => {
    try {
        const days = parseInt(req.query.days) || 30;
        const projectId = req.query.project_id ? parseInt(req.query.project_id) : null;

        const usersAnalytics = await logsDb.getUsersAnalytics(days, projectId);

        const now = new Date();
        const moscowNow = new Date(now.toLocaleString('en-US', { timeZone: 'Europe/Moscow' }));
        const startDate = new Date(moscowNow - days * 24 * 60 * 60 * 1000).toISOString();
        const endDate = moscowNow.toISOString();
        const overview = await logsDb.getSessionsStats(startDate, endDate);

        const projects = projectId === null ? await logsDb.getAllProjectsAdmin() : [];

        res.json({
            success: true,
            period: days,
            projectId: projectId,
            users: usersAnalytics,
            overview: {
                total_sessions: overview.total_sessions || 0,
                total_codes: overview.total_codes || 0,
                found_codes: overview.found_codes || 0,
                avg_accuracy: overview.avg_accuracy || 0,
                total_amount: overview.total_amount || 0
            },
            projects: projects.slice(0, 50)
        });
    } catch (err) {
        console.error('Ошибка загрузки аналитики:', err);
        res.status(500).json({ error: 'Ошибка загрузки аналитики' });
    }
});

module.exports = router;
