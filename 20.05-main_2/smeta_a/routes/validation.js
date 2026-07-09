const express = require('express');
const router = express.Router();
const codesDb = require('../../shareds/codes-db');
const logsDb = require('../../shareds/logs-db');
const usersDb = require('../../shareds/users-db');
const logger = require('../../shareds/logger');
const { sendDuplicateError, sendError } = require('../utils/response');

router.post('/api/validate-code', async (req, res) => {
    try {
        const { code } = req.body;
        
        if (!code) {
            return sendError(res, 'Код не указан', 400);
        }
        
        if (typeof code !== 'string') {
            return sendError(res, 'Код должен быть строкой', 400);
        }
        
        const parsed = codesDb.parseCodeStructure(code);
        const normalized = codesDb.normalizeCode(code);
        const isRestoration = codesDb.isRestorationCode(code);
        const match = await codesDb.findHierarchicalMatch(code);
        
        const result = {
            code,
            normalized,
            isRestoration,
            inDatabase: !!match,
            matchType: match?.matchType || 'none',
            matchedLevel: match?.matchedLevel || 'none',
            status: match?.status,
            description: match?.description,
            hasCoefficient: match?.has_coefficient || false,
            coefficientType: match?.coefficient_type || 'none',
            coefficientValue: match?.coefficient_value || null
        };
        
        if (parsed) {
            result.structure = {
                chapter: parsed.chapter,
                collection: parsed.collection,
                section: parsed.section,
                table: parsed.table_num,
                standard: parsed.standard,
                levels: parsed.levels
            };
        }
        
        res.json(result);
    } catch (err) {
        console.error('Error validating code:', err);
        res.status(500).json({ error: 'Ошибка при проверке кода' });
    }
});

module.exports = router;
