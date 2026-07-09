const express = require('express');
const router = express.Router();
const codesDb = require('../../shareds/codes-db');
const logsDb = require('../../shareds/logs-db');
const usersDb = require('../../shareds/users-db');
const logger = require('../../shareds/logger');
const { sendDuplicateError, sendError } = require('../utils/response');

router.get('/api/codes/exact', async (req, res) => {
    try {
        const codes = await codesDb.getAllExactCodes();
        res.json(codes);
    } catch (err) {
        console.error('Error fetching exact codes:', err);
        res.status(500).json({ error: 'Ошибка загрузки точных кодов' });
    }
});

router.post('/api/codes/exact', async (req, res) => {
    try {
        console.log('🔵 POST /api/codes/exact - Начало обработки');
        console.log('📦 Request body:', JSON.stringify(req.body, null, 2));
        
        const codeData = req.body;
        
        if (!codeData.Code) {
            console.log('❌ Ошибка: Код не указан');
            return sendError(res, 'Код обязателен для заполнения', 400);
        }
        
        console.log(`🔍 Проверка существующего кода: ${codeData.Code}`);
        const existing = await codesDb.findExactCodeByValue(codeData.Code);
        if (existing) {
            console.log('⚠️ Код уже существует:', existing);
            return sendDuplicateError(res, 'Точный код', codeData.Code);
        }
        
        console.log('✅ Код уникален, добавляем...');
        
        // Подготавливаем данные для добавления
        const exactCodeData = {
            Code: codeData.Code,
            Description: codeData.Description || '',
            Status: codeData.Status || 'Доступен',
            IsRestoration: codeData.IsRestoration || false,
            HasCoefficient: codeData.HasCoefficient || false,
            CoefficientValue: codeData.CoefficientValue || null,
            CoefficientType: codeData.CoefficientType || 'none',
            CheckCoefficient: codeData.CheckCoefficient || false,  // НОВОЕ ПОЛЕ
            IsExact: true,
            adminName: codeData.adminName || 'admin'
        };
        
        const id = await codesDb.addExactCode(exactCodeData);
        console.log(`📝 Результат addExactCode: id = ${id}`);
        
        if (!id) {
            console.log('❌ addExactCode вернул null/false');
            return sendError(res, 'Не удалось добавить код', 500);
        }
        
        console.log(`✅ Код успешно добавлен с ID: ${id}`);
        
        await logger.logAdminAction(
            codeData.adminName || 'admin',
            'add_exact_code',
            'code',
            id,
            { 
                code: codeData.Code, 
                description: codeData.Description, 
                hasCoefficient: codeData.HasCoefficient, 
                coefficientValue: codeData.CoefficientValue,
                checkCoefficient: codeData.CheckCoefficient  // НОВОЕ ПОЛЕ
            },
            req.headers['x-forwarded-for'] || req.socket.remoteAddress
        );
        
        res.json({ success: true, id, message: 'Код успешно добавлен' });
    } catch (err) {
        console.error('❌ КРИТИЧЕСКАЯ ОШИБКА в POST /api/codes/exact:');
        console.error('Ошибка:', err);
        console.error('Стек:', err.stack);
        console.error('Request body:', req.body);
        
        if (err.code === 'SQLITE_CONSTRAINT') {
            return sendDuplicateError(res, 'Точный код', req.body.Code);
        }
        
        res.status(500).json({ 
            error: 'Ошибка при добавлении кода',
            details: err.message,
            stack: process.env.NODE_ENV === 'development' ? err.stack : undefined
        });
    }
});

router.put('/api/codes/exact/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const codeId = parseInt(id);
        
        if (isNaN(codeId)) {
            return sendError(res, 'Неверный идентификатор кода', 400);
        }
        
        const { Code } = req.body;
        
        // Проверка на дубликат при изменении кода
        if (Code) {
            const existing = await codesDb.findExactCodeByValue(Code);
            if (existing && existing.id !== codeId) {
                return sendDuplicateError(res, 'Точный код', Code);
            }
        }
        
        // Получаем старую версию кода для логирования
        const oldCode = await codesDb.findExactCodeById(codeId);
        
        if (!oldCode) {
            return sendError(res, 'Код не найден', 404);
        }
        
        // Подготавливаем данные для обновления
        const updateData = {
            Code: req.body.Code || oldCode.code,
            Description: req.body.Description !== undefined ? req.body.Description : oldCode.description,
            Status: req.body.Status || oldCode.status,
            IsRestoration: req.body.IsRestoration !== undefined ? req.body.IsRestoration : (oldCode.is_restoration === 1),
            HasCoefficient: req.body.HasCoefficient !== undefined ? req.body.HasCoefficient : (oldCode.has_coefficient === 1),
            CoefficientValue: req.body.CoefficientValue !== undefined ? req.body.CoefficientValue : oldCode.coefficient_value,
            CoefficientType: req.body.CoefficientType || oldCode.coefficient_type || 'none',
            CheckCoefficient: req.body.CheckCoefficient !== undefined ? req.body.CheckCoefficient : (oldCode.check_coefficient === 1),  // НОВОЕ ПОЛЕ
            adminName: req.body.adminName || 'admin'
        };
        
        const success = await codesDb.updateExactCode(codeId, updateData);
        
        if (!success) {
            return sendError(res, 'Не удалось обновить код', 500);
        }
        
        await logger.logAdminAction(
            req.body.adminName || 'admin',
            'update_exact_code',
            'code',
            codeId,
            { 
                old: { 
                    code: oldCode.code, 
                    description: oldCode.description,
                    hasCoefficient: oldCode.has_coefficient === 1,
                    coefficientValue: oldCode.coefficient_value,
                    checkCoefficient: oldCode.check_coefficient === 1
                }, 
                new: { 
                    code: updateData.Code,
                    description: updateData.Description,
                    hasCoefficient: updateData.HasCoefficient,
                    coefficientValue: updateData.CoefficientValue,
                    checkCoefficient: updateData.CheckCoefficient
                } 
            },
            req.headers['x-forwarded-for'] || req.socket.remoteAddress
        );
        
        res.json({ success: true, message: 'Код успешно обновлен' });
    } catch (err) {
        console.error('Error updating exact code:', err);
        res.status(500).json({ error: 'Ошибка при обновлении кода' });
    }
});
router.delete('/api/codes/exact', async (req, res) => {
    try {
        const idsToDelete = req.body;
        
        if (!Array.isArray(idsToDelete) || idsToDelete.length === 0) {
            return sendError(res, 'Ожидается массив ID для удаления', 400);
        }
        
        const validIds = idsToDelete.filter(id => !isNaN(parseInt(id)));
        
        if (validIds.length === 0) {
            return sendError(res, 'Неверные идентификаторы кодов', 400);
        }
        
        const deleted = await codesDb.deleteExactCodes(validIds);
        
        await logger.logAdminAction(
            req.body.adminName || 'admin',
            'delete_exact_codes',
            'codes',
            null,
            { count: deleted, ids: validIds },
            req.headers['x-forwarded-for'] || req.socket.remoteAddress
        );
        
        res.json({ success: true, message: `Удалено ${deleted} кодов` });
    } catch (err) {
        console.error('Error deleting exact codes:', err);
        res.status(500).json({ error: 'Ошибка при удалении кодов' });
    }
});

module.exports = router;
