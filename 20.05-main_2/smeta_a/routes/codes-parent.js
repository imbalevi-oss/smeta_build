const express = require('express');
const router = express.Router();
const codesDb = require('../../shareds/codes-db');
const logsDb = require('../../shareds/logs-db');
const usersDb = require('../../shareds/users-db');
const logger = require('../../shareds/logger');
const { sendDuplicateError, sendError } = require('../utils/response');

router.get('/api/codes/parent', async (req, res) => {
    try {
        const codes = await codesDb.getAllParentCodes();
        res.json(codes);
    } catch (err) {
        console.error('Error fetching parent codes:', err);
        res.status(500).json({ error: 'Ошибка загрузки родительских кодов' });
    }
});

router.post('/api/codes/parent', async (req, res) => {
    try {
        const codeData = req.body;
        
        if (!codeData.Code) {
            return sendError(res, 'Код обязателен для заполнения', 400);
        }
        
        const existing = await codesDb.findParentCodeByValue(codeData.Code);
        if (existing) {
            return sendDuplicateError(res, 'Родительский код', codeData.Code);
        }
        
        const parentCodeData = {
            Code: codeData.Code,
            Description: codeData.Description || '',
            Status: codeData.Status || 'Доступен',
            HasCoefficient: codeData.HasCoefficient || false,
            CoefficientValue: codeData.CoefficientValue || null,
            CoefficientType: codeData.CoefficientType || 'none',
            CheckCoefficient: codeData.CheckCoefficient || false,  // НОВОЕ ПОЛЕ
            adminName: codeData.adminName || 'admin'
        };
        
        const id = await codesDb.addParentCode(parentCodeData);
        
        if (!id) {
            return sendError(res, 'Не удалось добавить родительский код', 500);
        }
        
        await logger.logAdminAction(
            codeData.adminName || 'admin',
            'add_parent_code',
            'parent_code',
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
        
        res.json({ success: true, id, message: 'Родительский код успешно добавлен' });
    } catch (err) {
        console.error('Error adding parent code:', err);
        
        if (err.code === 'SQLITE_CONSTRAINT') {
            return sendDuplicateError(res, 'Родительский код', req.body.Code);
        }
        
        res.status(500).json({ error: 'Ошибка при добавлении родительского кода' });
    }
});

router.put('/api/codes/parent/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const codeId = parseInt(id);
        
        if (isNaN(codeId)) {
            return sendError(res, 'Неверный идентификатор кода', 400);
        }
        
        const { Code } = req.body;
        
        if (Code) {
            const existing = await codesDb.findParentCodeByValue(Code);
            if (existing && existing.id !== codeId) {
                return sendDuplicateError(res, 'Родительский код', Code);
            }
        }
        
        const updateData = {
            Code: req.body.Code,
            Description: req.body.Description,
            Status: req.body.Status,
            HasCoefficient: req.body.HasCoefficient,
            CoefficientValue: req.body.CoefficientValue,
            CoefficientType: req.body.CoefficientType,
            CheckCoefficient: req.body.CheckCoefficient,  // НОВОЕ ПОЛЕ
            adminName: req.body.adminName || 'admin'
        };
        
        const success = await codesDb.updateParentCode(codeId, updateData);
        
        if (!success) {
            return sendError(res, 'Родительский код не найден', 404);
        }
        
        await logger.logAdminAction(
            req.body.adminName || 'admin',
            'update_parent_code',
            'parent_code',
            codeId,
            updateData,
            req.headers['x-forwarded-for'] || req.socket.remoteAddress
        );
        
        res.json({ success: true, message: 'Родительский код успешно обновлен' });
    } catch (err) {
        console.error('Error updating parent code:', err);
        res.status(500).json({ error: 'Ошибка при обновлении родительского кода' });
    }
});

router.delete('/api/codes/parent', async (req, res) => {
    try {
        const idsToDelete = req.body;
        
        if (!Array.isArray(idsToDelete) || idsToDelete.length === 0) {
            return sendError(res, 'Ожидается массив ID для удаления', 400);
        }
        
        const validIds = idsToDelete.filter(id => !isNaN(parseInt(id)));
        
        if (validIds.length === 0) {
            return sendError(res, 'Неверные идентификаторы кодов', 400);
        }
        
        const deleted = await codesDb.deleteParentCodes(validIds);
        
        await logger.logAdminAction(
            req.body.adminName || 'admin',
            'delete_parent_codes',
            'parent_codes',
            null,
            { count: deleted, ids: validIds },
            req.headers['x-forwarded-for'] || req.socket.remoteAddress
        );
        
        res.json({ success: true, message: `Удалено ${deleted} родительских кодов` });
    } catch (err) {
        console.error('Error deleting parent codes:', err);
        res.status(500).json({ error: 'Ошибка при удалении родительских кодов' });
    }
});

module.exports = router;
