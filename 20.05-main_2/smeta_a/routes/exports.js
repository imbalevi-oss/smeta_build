const express = require('express');
const router = express.Router();
const codesDb = require('../../shareds/codes-db');
const logsDb = require('../../shareds/logs-db');
const usersDb = require('../../shareds/users-db');
const logger = require('../../shareds/logger');
const { sendDuplicateError, sendError } = require('../utils/response');

router.get('/api/analytics/session-export/:sessionId', async (req, res) => {
    try {
        const { sessionId } = req.params;
        const session = await logsDb.getSessionDetails(sessionId);
        if (!session) return sendError(res, 'Сессия не найдена', 404);
        
        const rows = [['Позиция','Строка','Код','Тип','Статус','Коэффициент','Описание']];
        if (session.codes) {
            for (const c of session.codes) {
                let matchType = c.matchType || '';
                let coeff = c.hasCoefficient ? 
                    (c.coefficientMatch === true ? '✅' : c.coefficientMatch === false ? '⚠️' : '') + 
                    (c.expectedCoefficient ? c.expectedCoefficient + '/' : '') + 
                    (c.coefficientValue || c.coefficientType || '') : '-';
                rows.push([
                    c.position,
                    c.rowNumber || '',
                    c.code,
                    matchType,
                    c.status,
                    coeff,
                    c.description || ''
                ]);
            }
        }
        const csv = rows.map(r => r.map(v => '"' + (v || '').replace(/"/g,'""') + '"').join(',')).join('\n');
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename=session_${sessionId}.csv`);
        res.send('\uFEFF' + csv);
    } catch (err) {
        console.error('Error exporting session:', err);
        res.status(500).json({ error: 'Ошибка экспорта' });
    }
});

module.exports = router;
