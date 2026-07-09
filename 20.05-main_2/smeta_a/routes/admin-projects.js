const express = require('express');
const router = express.Router();
const codesDb = require('../../shareds/codes-db');
const logsDb = require('../../shareds/logs-db');
const usersDb = require('../../shareds/users-db');
const logger = require('../../shareds/logger');
const { sendDuplicateError, sendError } = require('../utils/response');

router.get('/api/admin/projects', async (req, res) => {
    try {
        const projects = await logsDb.getAllProjectsAdmin();
        res.json(projects);
    } catch (err) {
        console.error('Error fetching admin projects:', err);
        res.status(500).json({ error: 'Ошибка загрузки проектов' });
    }
});

router.get('/api/admin/projects/:projectId/sessions', async (req, res) => {
    try {
        const { projectId } = req.params;
        const sessions = await logsDb.getProjectSessions(parseInt(projectId));
        res.json(sessions);
    } catch (err) {
        console.error('Error fetching project sessions:', err);
        res.status(500).json({ error: 'Ошибка загрузки сессий проекта' });
    }
});

router.get('/api/admin/projects/:projectId/problem-codes', async (req, res) => {
    try {
        const projectId = parseInt(req.params.projectId);
        if (isNaN(projectId)) return sendError(res, 'Неверный ID проекта', 400);
        const data = await logsDb.getProjectProblemCodes(projectId);
        res.json(data);
    } catch (err) {
        console.error('Error fetching project problem codes:', err);
        res.status(500).json({ error: 'Ошибка загрузки проблемных кодов' });
    }
});

router.post('/api/admin/projects/:projectId/archive', async (req, res) => {
    try {
        const { projectId } = req.params;
        await logsDb.adminUpdateProjectStatus(parseInt(projectId), 'archived');
        await logger.logAdminAction(
            req.body.adminName || 'admin',
            'archive_project',
            'project',
            projectId,
            {},
            req.headers['x-forwarded-for'] || req.socket.remoteAddress
        );
        res.json({ success: true });
    } catch (err) {
        console.error('Error archiving project:', err);
        res.status(500).json({ error: 'Ошибка архивации' });
    }
});

router.post('/api/admin/projects/:projectId/restore', async (req, res) => {
    try {
        const { projectId } = req.params;
        await logsDb.adminUpdateProjectStatus(parseInt(projectId), 'active');
        await logger.logAdminAction(
            req.body.adminName || 'admin',
            'restore_project',
            'project',
            projectId,
            {},
            req.headers['x-forwarded-for'] || req.socket.remoteAddress
        );
        res.json({ success: true });
    } catch (err) {
        console.error('Error restoring project:', err);
        res.status(500).json({ error: 'Ошибка восстановления' });
    }
});

router.delete('/api/admin/projects/:projectId', async (req, res) => {
    try {
        const { projectId } = req.params;
        await logsDb.adminDeleteProject(parseInt(projectId));
        await logger.logAdminAction(
            req.body.adminName || 'admin',
            'delete_project',
            'project',
            projectId,
            {},
            req.headers['x-forwarded-for'] || req.socket.remoteAddress
        );
        res.json({ success: true });
    } catch (err) {
        console.error('Error deleting project:', err);
        res.status(500).json({ error: 'Ошибка удаления' });
    }
});

module.exports = router;
