const express = require('express');
const router = express.Router();
const codesDb = require('../../shareds/codes-db');
const logsDb = require('../../shareds/logs-db');
const usersDb = require('../../shareds/users-db');
const logger = require('../../shareds/logger');
const { sendDuplicateError, sendError } = require('../utils/response');

router.get('/api/codes/relations', async (req, res) => {
    try {
        const relations = await codesDb.getAllCodeRelations();
        res.json(relations);
    } catch (err) {
        console.error('Error fetching relations:', err);
        res.status(500).json({ error: 'Ошибка загрузки связей' });
    }
});

router.post('/api/codes/relations', async (req, res) => {
    try {
        const { sourceCode, targetCode, relationType, description } = req.body;
        
        if (!sourceCode || !targetCode) {
            return sendError(res, 'Исходный и целевой коды обязательны', 400);
        }
        
        if (sourceCode === targetCode) {
            return sendError(res, 'Нельзя создать связь кода с самим собой', 400);
        }
        
        const existing = await codesDb.findCodeRelation(sourceCode, targetCode);
        if (existing) {
            return res.status(409).json({ 
                error: 'Связь уже существует',
                details: `Связь между "${sourceCode}" и "${targetCode}" уже добавлена`,
                field: 'relation',
                value: `${sourceCode} → ${targetCode}`
            });
        }
        
        if (relationType === 'duplicate') {
            const reverseExisting = await codesDb.findCodeRelation(targetCode, sourceCode);
            if (reverseExisting) {
                return res.status(409).json({ 
                    error: 'Обратная связь уже существует',
                    details: `Связь между "${targetCode}" и "${sourceCode}" уже существует. Возможно, вы хотите использовать существующую связь?`,
                    field: 'relation',
                    value: `${targetCode} → ${sourceCode}`
                });
            }
        }
        
        const id = await codesDb.addCodeRelation(sourceCode, targetCode, relationType || 'duplicate', description || '');
        
        if (!id) {
            return sendError(res, 'Не удалось добавить связь', 500);
        }
        
        await logger.logAdminAction(
            req.body.adminName || 'admin',
            'add_relation',
            'code_relation',
            id,
            { sourceCode, targetCode, relationType },
            req.headers['x-forwarded-for'] || req.socket.remoteAddress
        );
        
        res.json({ success: true, id, message: 'Связь успешно добавлена' });
    } catch (err) {
        console.error('Error adding relation:', err);
        
        if (err.code === 'SQLITE_CONSTRAINT') {
            return res.status(409).json({ error: 'Связь уже существует' });
        }
        
        res.status(500).json({ error: 'Ошибка при добавлении связи' });
    }
});

router.delete('/api/codes/relations/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const relationId = parseInt(id);
        
        if (isNaN(relationId)) {
            return sendError(res, 'Неверный идентификатор связи', 400);
        }
        
        const success = await codesDb.deleteCodeRelation(relationId);
        
        if (!success) {
            return sendError(res, 'Связь не найдена', 404);
        }
        
        await logger.logAdminAction(
            req.body.adminName || 'admin',
            'delete_relation',
            'code_relation',
            relationId,
            {},
            req.headers['x-forwarded-for'] || req.socket.remoteAddress
        );
        
        res.json({ success: true, message: 'Связь успешно удалена' });
    } catch (err) {
        console.error('Error deleting relation:', err);
        res.status(500).json({ error: 'Ошибка при удалении связи' });
    }
});

module.exports = router;
