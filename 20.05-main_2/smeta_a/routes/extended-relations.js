const express = require('express');
const router = express.Router();
const codesDb = require('../../shareds/codes-db');
const logsDb = require('../../shareds/logs-db');
const usersDb = require('../../shareds/users-db');
const logger = require('../../shareds/logger');
const { sendDuplicateError, sendError } = require('../utils/response');

// Получить все связи (включая расширенные)
router.get('/api/codes/relations', async (req, res) => {
    try {
        const relations = await codesDb.getAllCodeRelations();
        res.json(relations);
    } catch (err) {
        console.error('Error fetching relations:', err);
        res.status(500).json({ error: 'Ошибка загрузки связей' });
    }
});

// Добавить расширенную связь
router.post('/api/codes/relations/extended', async (req, res) => {
    try {
        const { sourceCode, targetCode, relationType, conditions, description, adminName } = req.body;
        
        if (!sourceCode || !targetCode) {
            return sendError(res, 'Исходный и целевой коды обязательны', 400);
        }
        
        // Проверка на допустимые типы связей
        const validTypes = ['must_be_together', 'conflict', 'check_coefficient', 'conditional'];
        if (!validTypes.includes(relationType)) {
            return sendError(res, 'Неверный тип связи. Допустимые: must_be_together, conflict, check_coefficient, conditional', 400);
        }
        
        // Проверяем существование обычной связи
        const existing = await codesDb.findCodeRelation(sourceCode, targetCode);
        if (existing) {
            return res.status(409).json({ 
                error: 'Связь уже существует',
                details: `Связь между "${sourceCode}" и "${targetCode}" уже добавлена`,
                field: 'relation',
                value: `${sourceCode} → ${targetCode}`
            });
        }
        
        const id = await codesDb.addExtendedRelation(sourceCode, targetCode, relationType, conditions, description);
        
        if (!id) {
            return sendError(res, 'Не удалось добавить связь', 500);
        }
        
        await logger.logAdminAction(
            adminName || req.body.adminName || 'admin',
            'add_extended_relation',
            'code_relation',
            id,
            { sourceCode, targetCode, relationType, conditions, description },
            req.headers['x-forwarded-for'] || req.socket.remoteAddress
        );
        
        res.json({ success: true, id, message: 'Расширенная связь успешно добавлена' });
    } catch (err) {
        console.error('Error adding extended relation:', err);
        res.status(500).json({ error: 'Ошибка при добавлении расширенной связи: ' + err.message });
    }
});

// Проверить связи в сессии (для анализатора)
router.post('/api/analyze/check-relations', async (req, res) => {
    try {
        const { codes, sessionId } = req.body;
        
        if (!codes || !Array.isArray(codes)) {
            return sendError(res, 'Массив кодов обязателен', 400);
        }
        
        const result = await codesDb.checkRelationsInSession(codes);
        
        // Логируем результат проверки
        if (result.warnings.length > 0 || result.errors.length > 0 || result.checks.length > 0) {
            console.log(`🔗 Проверка связей для сессии ${sessionId || 'unknown'}: найдено ${result.errors.length} ошибок, ${result.warnings.length} предупреждений, ${result.checks.length} проверок`);
        }
        
        res.json({ 
            success: true, 
            warnings: result.warnings,
            errors: result.errors,
            checks: result.checks,
            total: result.warnings.length + result.errors.length + result.checks.length
        });
    } catch (err) {
        console.error('Error checking relations in session:', err);
        res.status(500).json({ error: 'Ошибка при проверке связей: ' + err.message });
    }
});

// Получить все расширенные связи
router.get('/api/codes/relations/extended', async (req, res) => {
    try {
        const allRelations = await codesDb.getAllCodeRelations();
        const extendedRelations = allRelations.filter(r => r.extended_type === 1);
        res.json(extendedRelations);
    } catch (err) {
        console.error('Error fetching extended relations:', err);
        res.status(500).json({ error: 'Ошибка загрузки расширенных связей' });
    }
});

// Получить связи по типу
router.get('/api/codes/relations/type/:type', async (req, res) => {
    try {
        const { type } = req.params;
        const validTypes = ['must_be_together', 'conflict', 'check_coefficient', 'conditional', 'duplicate', 'related'];
        
        if (!validTypes.includes(type)) {
            return sendError(res, 'Неверный тип связи', 400);
        }
        
        const allRelations = await codesDb.getAllCodeRelations();
        const filteredRelations = allRelations.filter(r => r.relation_type === type);
        res.json(filteredRelations);
    } catch (err) {
        console.error('Error fetching relations by type:', err);
        res.status(500).json({ error: 'Ошибка загрузки связей по типу' });
    }
});

// Удалить связь (обновлено для расширенных связей)
router.delete('/api/codes/relations/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const relationId = parseInt(id);
        
        if (isNaN(relationId)) {
            return sendError(res, 'Неверный идентификатор связи', 400);
        }
        
        // Получаем информацию о связи перед удалением для логирования
        const relation = await codesDb.getOne(`SELECT * FROM code_relations WHERE id = @p0`, [relationId]);
        
        const success = await codesDb.deleteCodeRelation(relationId);
        
        if (!success) {
            return sendError(res, 'Связь не найдена', 404);
        }
        
        await logger.logAdminAction(
            req.body.adminName || 'admin',
            'delete_relation',
            'code_relation',
            relationId,
            { relation_type: relation?.relation_type, extended: relation?.extended_type === 1 },
            req.headers['x-forwarded-for'] || req.socket.remoteAddress
        );
        
        res.json({ success: true, message: 'Связь успешно удалена' });
    } catch (err) {
        console.error('Error deleting relation:', err);
        res.status(500).json({ error: 'Ошибка при удалении связи' });
    }
});
// server.js - добавить после маршрутов для коэффициентов

/**
 * GET /api/codes/exact/:id/coefficients
 * GET /api/codes/hierarchical/:id/coefficients
 * GET /api/codes/parent/:id/coefficients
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

module.exports = router;
