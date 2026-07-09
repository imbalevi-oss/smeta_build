const express = require('express');
const router = express.Router();
const codesDb = require('../../shareds/codes-db');
const logsDb = require('../../shareds/logs-db');
const usersDb = require('../../shareds/users-db');
const logger = require('../../shareds/logger');
const { sendDuplicateError, sendError } = require('../utils/response');

/**
 * Топ пользователей с расширенной статистикой
 */

/**
 * Топ ошибок с группировкой по проектам
 */

/**
 * Проекты конкретного пользователя с проблемами
 */

/**
 * Детали конкретной ошибки (код, проекты, сметы)
 */

/**
 * Древо проблем по иерархии кодов
 */
router.get('/api/logs/match-types', async (req, res) => {
    try {
        const days = parseInt(req.query.days) || 30;
        
        if (isNaN(days) || days < 1 || days > 365) {
            return sendError(res, 'Неверное количество дней (должно быть от 1 до 365)', 400);
        }
        
        const now = new Date();
        const startDate = new Date(now - days * 24 * 60 * 60 * 1000).toISOString();
        const endDate = now.toISOString();
        
        const stats = await logsDb.getMatchTypeDistribution(startDate, endDate);
        res.json(stats);
    } catch (err) {
        console.error('Error fetching match types:', err);
        res.status(500).json({ error: 'Ошибка загрузки распределения типов совпадений' });
    }
});

router.post('/api/logs/cleanup', async (req, res) => {
    try {
        const { days = 30 } = req.body;
        
        if (isNaN(days) || days < 1 || days > 365) {
            return sendError(res, 'Неверное количество дней (должно быть от 1 до 365)', 400);
        }
        
        const result = await logsDb.clearLogsOlderThan(days);
        
        await logger.logAdminAction(
            req.body.adminName || 'admin',
            'cleanup_logs',
            'logs',
            null,
            { days, deleted: result },
            req.headers['x-forwarded-for'] || req.socket.remoteAddress
        );
        
        res.json({ success: true, ...result });
    } catch (err) {
        console.error('Error cleaning up logs:', err);
        res.status(500).json({ error: 'Ошибка при очистке логов' });
    }
});

router.post('/api/logs/clear', async (req, res) => {
    try {
        await logsDb.clearAllLogs();
        
        await logger.logAdminAction(
            req.body.adminName || 'admin',
            'clear_all_logs',
            'logs',
            null,
            {},
            req.headers['x-forwarded-for'] || req.socket.remoteAddress
        );
        
        res.json({ success: true, message: 'Все логи успешно удалены' });
    } catch (err) {
        console.error('Error clearing logs:', err);
        res.status(500).json({ error: 'Ошибка при удалении логов' });
    }
});

module.exports = router;
