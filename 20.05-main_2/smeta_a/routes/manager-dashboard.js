const express = require('express');
const router = express.Router();
const codesDb = require('../../shareds/codes-db');
const logsDb = require('../../shareds/logs-db');
const usersDb = require('../../shareds/users-db');
const logger = require('../../shareds/logger');
const { sendDuplicateError, sendError } = require('../utils/response');

router.get('/api/analytics/manager-dashboard', async (req, res) => {
    try {
        const days = parseInt(req.query.days) || 30;
        const result = await logsDb.getManagerDashboard(days);
        res.json(result);
    } catch (err) {
        console.error('Error fetching manager dashboard:', err);
        res.status(500).json({ error: 'Ошибка загрузки дашборда' });
    }
});

module.exports = router;
