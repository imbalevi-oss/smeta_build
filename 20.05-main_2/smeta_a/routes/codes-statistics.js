const express = require('express');
const router = express.Router();
const codesDb = require('../../shareds/codes-db');
const logsDb = require('../../shareds/logs-db');
const usersDb = require('../../shareds/users-db');
const logger = require('../../shareds/logger');
const { sendDuplicateError, sendError } = require('../utils/response');

router.get('/api/codes/stats', async (req, res) => {
    try {
        const stats = await codesDb.getCodesStats();
        res.json(stats);
    } catch (err) {
        console.error('Error fetching stats:', err);
        res.status(500).json({ error: 'Ошибка загрузки статистики' });
    }
});

module.exports = router;
