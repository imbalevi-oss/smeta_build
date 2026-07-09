const express = require('express');
const router = express.Router();
const codesDb = require('../../shareds/codes-db');
const logsDb = require('../../shareds/logs-db');
const usersDb = require('../../shareds/users-db');
const logger = require('../../shareds/logger');
const { sendDuplicateError, sendError } = require('../utils/response');

router.get('/api/health', async (req, res) => {
    try {
        const codesStats = await codesDb.getCodesStats();
        res.json({
            status: 'ok',
            timestamp: new Date().toISOString(),
            version: '1.0.0',
            databases: {
                codes: { exists: true, stats: codesStats },
                logs: { exists: true },
                users: { exists: true }
            }
        });
    } catch (err) {
        console.error('Health check error:', err);
        res.status(500).json({ 
            status: 'error', 
            error: 'Ошибка при проверке состояния системы',
            timestamp: new Date().toISOString()
        });
    }
});

module.exports = router;
