const express = require('express');
const router = express.Router();
const codesDb = require('../../shareds/codes-db');
const logsDb = require('../../shareds/logs-db');
const usersDb = require('../../shareds/users-db');
const logger = require('../../shareds/logger');
const { sendDuplicateError, sendError } = require('../utils/response');

router.get('/api/analytics/match-type-trend', async (req, res) => {
    try {
        const days = parseInt(req.query.days) || 30;
        const result = await logsDb.getMatchTypeTrend(days);
        res.json(result);
    } catch (err) {
        console.error('Error fetching match type trend:', err);
        res.status(500).json({ error: 'Ошибка загрузки тренда типов совпадений' });
    }
});

module.exports = router;
