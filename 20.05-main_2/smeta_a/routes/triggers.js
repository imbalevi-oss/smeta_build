// routes/triggers.js
// API для управления триггерными кодами

const express = require('express');
const router = express.Router();
const codesDb = require('../../shareds/codes-db');

// ================================================================
// ПОЛУЧИТЬ ВСЕ ТРИГГЕРЫ
// ================================================================
router.get('/triggers', async (req, res) => {
    try {
        const triggers = await codesDb.getAllTriggers();
        res.json({
            success: true,
            data: triggers
        });
    } catch (err) {
        console.error('[triggers] GET /triggers error:', err);
        res.status(500).json({ error: err.message });
    }
});

// ================================================================
// ПОЛУЧИТЬ ТРИГГЕР ПО ID
// ================================================================
router.get('/triggers/:id', async (req, res) => {
    try {
        const id = parseInt(req.params.id);
        if (isNaN(id)) {
            return res.status(400).json({ error: 'Неверный ID' });
        }
        
        const trigger = await codesDb.getTriggerById(id);
        if (!trigger) {
            return res.status(404).json({ error: 'Триггер не найден' });
        }
        
        res.json({
            success: true,
            data: trigger
        });
    } catch (err) {
        console.error('[triggers] GET /triggers/:id error:', err);
        res.status(500).json({ error: err.message });
    }
});

// ================================================================
// СОЗДАТЬ ТРИГГЕР
// ================================================================
router.post('/triggers', async (req, res) => {
    try {
        const { triggerCode, mode, description, targets, isActive, createdBy } = req.body;
        
        if (!triggerCode) {
            return res.status(400).json({ error: 'Код триггера обязателен' });
        }
        
        const id = await codesDb.createTrigger({
            triggerCode,
            mode: mode || 'block',
            description: description || '',
            targets: targets || [],
            isActive: isActive !== undefined ? isActive : true,
            createdBy: createdBy || 'admin'
        });
        
        const trigger = await codesDb.getTriggerById(id);
        
        res.json({
            success: true,
            data: trigger,
            message: 'Триггер создан'
        });
    } catch (err) {
        console.error('[triggers] POST /triggers error:', err);
        res.status(500).json({ error: err.message });
    }
});

// ================================================================
// ОБНОВИТЬ ТРИГГЕР
// ================================================================
router.put('/triggers/:id', async (req, res) => {
    try {
        const id = parseInt(req.params.id);
        if (isNaN(id)) {
            return res.status(400).json({ error: 'Неверный ID' });
        }
        
        const { triggerCode, mode, description, isActive, createdBy } = req.body;
        
        const success = await codesDb.updateTrigger(id, {
            triggerCode,
            mode,
            description,
            isActive,
            createdBy
        });
        
        if (!success) {
            return res.status(404).json({ error: 'Триггер не найден' });
        }
        
        const trigger = await codesDb.getTriggerById(id);
        
        res.json({
            success: true,
            data: trigger,
            message: 'Триггер обновлён'
        });
    } catch (err) {
        console.error('[triggers] PUT /triggers/:id error:', err);
        res.status(500).json({ error: err.message });
    }
});

// ================================================================
// УДАЛИТЬ ТРИГГЕР
// ================================================================
router.delete('/triggers/:id', async (req, res) => {
    try {
        const id = parseInt(req.params.id);
        if (isNaN(id)) {
            return res.status(400).json({ error: 'Неверный ID' });
        }
        
        const success = await codesDb.deleteTrigger(id);
        if (!success) {
            return res.status(404).json({ error: 'Триггер не найден' });
        }
        
        res.json({
            success: true,
            message: 'Триггер удалён'
        });
    } catch (err) {
        console.error('[triggers] DELETE /triggers/:id error:', err);
        res.status(500).json({ error: err.message });
    }
});

// ================================================================
// ДОБАВИТЬ ЦЕЛЕВОЙ КОД
// ================================================================
router.post('/triggers/:id/targets', async (req, res) => {
    try {
        const id = parseInt(req.params.id);
        if (isNaN(id)) {
            return res.status(400).json({ error: 'Неверный ID триггера' });
        }
        
        const { code, targetType, description } = req.body;
        if (!code) {
            return res.status(400).json({ error: 'Код обязателен' });
        }
        
        const targetId = await codesDb.addTriggerTarget(id, {
            code,
            targetType: targetType || 'blocked',
            description: description || ''
        });
        
        const trigger = await codesDb.getTriggerById(id);
        
        res.json({
            success: true,
            data: trigger,
            message: 'Целевой код добавлен'
        });
    } catch (err) {
        console.error('[triggers] POST /triggers/:id/targets error:', err);
        res.status(500).json({ error: err.message });
    }
});

// ================================================================
// УДАЛИТЬ ЦЕЛЕВОЙ КОД
// ================================================================
router.delete('/triggers/targets/:targetId', async (req, res) => {
    try {
        const targetId = parseInt(req.params.targetId);
        if (isNaN(targetId)) {
            return res.status(400).json({ error: 'Неверный ID цели' });
        }
        
        const success = await codesDb.removeTriggerTarget(targetId);
        if (!success) {
            return res.status(404).json({ error: 'Целевой код не найден' });
        }
        
        res.json({
            success: true,
            message: 'Целевой код удалён'
        });
    } catch (err) {
        console.error('[triggers] DELETE /triggers/targets/:targetId error:', err);
        res.status(500).json({ error: err.message });
    }
});

// ================================================================
// ОБНОВИТЬ ЦЕЛЕВОЙ КОД
// ================================================================
router.put('/triggers/targets/:targetId', async (req, res) => {
    try {
        const targetId = parseInt(req.params.targetId);
        if (isNaN(targetId)) {
            return res.status(400).json({ error: 'Неверный ID цели' });
        }
        
        const { code, targetType, description } = req.body;
        
        const success = await codesDb.updateTriggerTarget(targetId, {
            code,
            targetType,
            description
        });
        
        if (!success) {
            return res.status(404).json({ error: 'Целевой код не найден' });
        }
        
        res.json({
            success: true,
            message: 'Целевой код обновлён'
        });
    } catch (err) {
        console.error('[triggers] PUT /triggers/targets/:targetId error:', err);
        res.status(500).json({ error: err.message });
    }
});

// ================================================================
// ПРОВЕРИТЬ, ЯВЛЯЕТСЯ ЛИ КОД ТРИГГЕРНЫМ
// ================================================================
router.post('/triggers/validate', async (req, res) => {
    try {
        const { code } = req.body;
        if (!code) {
            return res.status(400).json({ error: 'Код обязателен' });
        }
        
        const isTrigger = codesDb.isTriggerCode(code);
        const triggerData = codesDb.getTriggerByCode(code);
        
        res.json({
            success: true,
            data: {
                code,
                isTrigger,
                trigger: triggerData ? {
                    id: triggerData.id,
                    mode: triggerData.mode,
                    description: triggerData.description,
                    targets: triggerData.targets || []
                } : null
            }
        });
    } catch (err) {
        console.error('[triggers] POST /triggers/validate error:', err);
        res.status(500).json({ error: err.message });
    }
});

// ================================================================
// ВКЛЮЧИТЬ/ВЫКЛЮЧИТЬ ТРИГГЕР
// ================================================================
router.post('/triggers/:id/toggle', async (req, res) => {
    try {
        const id = parseInt(req.params.id);
        if (isNaN(id)) {
            return res.status(400).json({ error: 'Неверный ID' });
        }
        
        const trigger = await codesDb.getTriggerById(id);
        if (!trigger) {
            return res.status(404).json({ error: 'Триггер не найден' });
        }
        
        const newStatus = trigger.is_active === 1 ? 0 : 1;
        await codesDb.updateTrigger(id, { isActive: newStatus });
        
        const updatedTrigger = await codesDb.getTriggerById(id);
        
        res.json({
            success: true,
            data: updatedTrigger,
            message: newStatus === 1 ? 'Триггер включён' : 'Триггер выключен'
        });
    } catch (err) {
        console.error('[triggers] POST /triggers/:id/toggle error:', err);
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;