const express = require('express');
const router = express.Router();
const codesDb = require('../../shareds/codes-db');
const logsDb = require('../../shareds/logs-db');
const usersDb = require('../../shareds/users-db');
const logger = require('../../shareds/logger');
const { sendDuplicateError, sendError } = require('../utils/response');

router.get('/api/codes/hierarchical', async (req, res) => {
    try {
        const codes = await codesDb.getAllHierarchicalCodes();
        res.json(codes);
    } catch (err) {
        console.error('Error fetching hierarchical codes:', err);
        res.status(500).json({ error: 'Ошибка загрузки иерархических кодов' });
    }
});

router.get('/api/codes/hierarchical/level/:level', async (req, res) => {
    try {
        const { level } = req.params;
        const levelNum = parseInt(level);
        
        if (isNaN(levelNum) || levelNum < 1 || levelNum > 4) {
            return sendError(res, 'Уровень должен быть от 1 до 4', 400);
        }
        
        const codes = await codesDb.getHierarchicalCodesByLevel(levelNum);
        res.json(codes);
    } catch (err) {
        console.error('Error fetching hierarchical codes by level:', err);
        res.status(500).json({ error: 'Ошибка загрузки иерархических кодов' });
    }
});

router.post('/api/codes/hierarchical', async (req, res) => {
    try {
        console.log('🔵 POST /api/codes/hierarchical - Начало обработки');
        console.log('📦 Request body:', JSON.stringify(req.body, null, 2));
        
        const codeData = req.body;
        
        if (!codeData.Code) {
            console.log('❌ Ошибка: Код не указан');
            return sendError(res, 'Код обязателен для заполнения', 400);
        }
        
        if (!codeData.Level || codeData.Level < 1 || codeData.Level > 4) {
            console.log('❌ Ошибка: Неверный уровень', codeData.Level);
            return sendError(res, 'Уровень кода должен быть от 1 до 4', 400);
        }
        
        console.log('✅ Валидация пройдена');
        console.log(`Поиск существующего кода: ${codeData.Code}, уровень ${codeData.Level}`);
        
        const existing = await codesDb.findHierarchicalCodeByCodeAndLevel(codeData.Code, codeData.Level);
        if (existing) {
            console.log('⚠️ Код уже существует:', existing);
            return res.status(409).json({ 
                error: 'Иерархический код уже существует',
                details: `Код "${codeData.Code}" уровня ${codeData.Level} уже есть в базе данных`,
                field: 'code',
                value: codeData.Code
            });
        }
        
        console.log('✅ Код уникален, добавляем...');
        
        const id = await codesDb.addHierarchicalCode(codeData);
        
        if (!id) {
            console.log('❌ addHierarchicalCode вернул null/false');
            return sendError(res, 'Не удалось добавить иерархический код', 500);
        }
        
        console.log(`✅ Код успешно добавлен с ID: ${id}`);
        
        await logger.logAdminAction(
            codeData.adminName || 'admin',
            'add_hierarchical_code',
            'hierarchical_code',
            id,
            { 
                code: codeData.Code, 
                level: codeData.Level, 
                description: codeData.Description, 
                coefficientValue: codeData.CoefficientValue 
            },
            req.headers['x-forwarded-for'] || req.socket.remoteAddress
        );
        
        res.json({ success: true, id, message: 'Иерархический код успешно добавлен' });
    } catch (err) {
        console.error('❌ КРИТИЧЕСКАЯ ОШИБКА в POST /api/codes/hierarchical:');
        console.error('Ошибка:', err);
        console.error('Стек:', err.stack);
        console.error('Request body:', req.body);
        
        if (err.code === 'SQLITE_CONSTRAINT') {
            return res.status(409).json({ error: 'Иерархический код уже существует' });
        }
        
        res.status(500).json({ 
            error: 'Ошибка при добавлении иерархического кода',
            details: err.message,
            stack: process.env.NODE_ENV === 'development' ? err.stack : undefined
        });
    }
});

router.put('/api/codes/hierarchical/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const codeId = parseInt(id);
        
        if (isNaN(codeId)) {
            return sendError(res, 'Неверный идентификатор кода', 400);
        }
        
        const success = await codesDb.updateHierarchicalCode(codeId, req.body);
        
        if (!success) {
            return sendError(res, 'Код не найден', 404);
        }
        
        await logger.logAdminAction(
            req.body.adminName || 'admin',
            'update_hierarchical_code',
            'hierarchical_code',
            codeId,
            req.body,
            req.headers['x-forwarded-for'] || req.socket.remoteAddress
        );
        
        res.json({ success: true, message: 'Иерархический код успешно обновлен' });
    } catch (err) {
        console.error('Error updating hierarchical code:', err);
        res.status(500).json({ error: 'Ошибка при обновлении иерархического кода' });
    }
});

router.delete('/api/codes/hierarchical/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const codeId = parseInt(id);
        
        if (isNaN(codeId)) {
            return sendError(res, 'Неверный идентификатор кода', 400);
        }
        
        const success = await codesDb.deleteHierarchicalCode(codeId);
        
        if (!success) {
            return sendError(res, 'Код не найден', 404);
        }
        
        await logger.logAdminAction(
            req.body.adminName || 'admin',
            'delete_hierarchical_code',
            'hierarchical_code',
            codeId,
            {},
            req.headers['x-forwarded-for'] || req.socket.remoteAddress
        );
        
        res.json({ success: true, message: 'Иерархический код успешно удален' });
    } catch (err) {
        console.error('Error deleting hierarchical code:', err);
        res.status(500).json({ error: 'Ошибка при удалении иерархического кода' });
    }
});

module.exports = router;
