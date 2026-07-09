const express = require('express');
const router = express.Router();
const codesDb = require('../../shareds/codes-db');
const logsDb = require('../../shareds/logs-db');
const usersDb = require('../../shareds/users-db');
const logger = require('../../shareds/logger');
const { sendDuplicateError, sendError } = require('../utils/response');

/**
 * GET /api/codes/:type/:id/coefficients
 * Получить все коэффициенты для кода
 */
router.get('/api/codes/:type/:id/coefficients', async (req, res) => {
    try {
        const { type, id } = req.params;
        const validTypes = ['exact', 'hierarchical', 'parent'];
        if (!validTypes.includes(type)) {
            return sendError(res, 'Неверный тип кода', 400);
        }
        
        const codeId = parseInt(id);
        if (isNaN(codeId)) {
            return sendError(res, 'Неверный ID', 400);
        }
        
        const coefficients = await logsDb.getCodeCoefficients(codeId, type);
        res.json({ success: true, coefficients });
    } catch (err) {
        console.error('Error fetching coefficients:', err);
        res.status(500).json({ error: 'Ошибка загрузки коэффициентов' });
    }
});

/**
 * POST /api/codes/:type/:id/coefficients
 * Сохранить коэффициенты для кода (полная замена)
 */
router.post('/api/codes/:type/:id/coefficients', async (req, res) => {
    try {
        const { type, id } = req.params;
        const validTypes = ['exact', 'hierarchical', 'parent'];
        if (!validTypes.includes(type)) {
            return sendError(res, 'Неверный тип кода', 400);
        }
        
        const codeId = parseInt(id);
        if (isNaN(codeId)) {
            return sendError(res, 'Неверный ID', 400);
        }
        
        const { coefficients } = req.body;
        if (!coefficients || !Array.isArray(coefficients)) {
            return sendError(res, 'Ожидается массив коэффициентов', 400);
        }
        
        // Валидация коэффициентов
        for (const coeff of coefficients) {
            if (coeff.coefficient_value === undefined || coeff.coefficient_value === null) {
                return sendError(res, 'У каждого коэффициента должно быть значение', 400);
            }
            if (isNaN(parseFloat(coeff.coefficient_value))) {
                return sendError(res, 'Значение коэффициента должно быть числом', 400);
            }
        }
        
        const saved = await logsDb.saveCodeCoefficients(codeId, type, coefficients);
        
        await logger.logAdminAction(
            req.body.adminName || 'admin',
            'update_coefficients',
            type + '_code',
            codeId,
            { coefficients_count: saved },
            req.headers['x-forwarded-for'] || req.socket.remoteAddress
        );
        
        res.json({ success: true, saved, message: `Сохранено ${saved} коэффициентов` });
    } catch (err) {
        console.error('Error saving coefficients:', err);
        res.status(500).json({ error: 'Ошибка сохранения коэффициентов' });
    }
});

/**
 * DELETE /api/codes/coefficients/:coeffId
 * Удалить конкретный коэффициент
 */
router.delete('/api/codes/coefficients/:coeffId', async (req, res) => {
    try {
        const { coeffId } = req.params;
        const id = parseInt(coeffId);
        if (isNaN(id)) {
            return sendError(res, 'Неверный ID', 400);
        }
        
        const success = await logsDb.deleteCodeCoefficient(id);
        if (!success) {
            return sendError(res, 'Коэффициент не найден', 404);
        }
        
        await logger.logAdminAction(
            req.body.adminName || 'admin',
            'delete_coefficient',
            'code_coefficient',
            id,
            {},
            req.headers['x-forwarded-for'] || req.socket.remoteAddress
        );
        
        res.json({ success: true, message: 'Коэффициент удалён' });
    } catch (err) {
        console.error('Error deleting coefficient:', err);
        res.status(500).json({ error: 'Ошибка удаления коэффициента' });
    }
});

module.exports = router;
