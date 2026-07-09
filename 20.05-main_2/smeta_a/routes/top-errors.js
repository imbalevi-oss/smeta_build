const express = require('express');
const router = express.Router();
const codesDb = require('../../shareds/codes-db');
const logsDb = require('../../shareds/logs-db');
const usersDb = require('../../shareds/users-db');
const logger = require('../../shareds/logger');
const { sendDuplicateError, sendError } = require('../utils/response');

router.get('/api/analytics/problem-codes', async (req, res) => {
    try {
        const days = parseInt(req.query.days) || 30;
        const limit = parseInt(req.query.limit) || 20;
        const result = await logsDb.getTopProblemCodes(days, limit);
        res.json(result);
    } catch (err) {
        console.error('Error fetching top problem codes:', err);
        res.status(500).json({ error: 'Ошибка загрузки проблемных кодов' });
    }
});

module.exports = router;
