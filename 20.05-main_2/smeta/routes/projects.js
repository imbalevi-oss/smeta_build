// routes/projects.js

const express = require('express');
const logsDb = require('../../shareds/logs-db');
const router = express.Router();

// Middleware для получения userId из заголовка
function getUserId(req) {
    const userId = req.headers['x-user-id'];
    if (userId && !isNaN(parseInt(userId))) {
        return parseInt(userId);
    }
    return null;
}

// Middleware для проверки авторизации
function requireAuth(req, res, next) {
    const userId = getUserId(req);
    if (!userId) {
        return res.status(401).json({ error: 'Не авторизован' });
    }
    req.userId = userId;
    next();
}

/**
 * GET /api/projects
 * Получение списка проектов пользователя
 */
// routes/projects.js - обновляем GET /api/projects

/**
 * GET /api/projects
 * Получение списка проектов пользователя с пагинацией
 * Query params: page (1-based), limit (default 15), status
 */
router.get('/projects', requireAuth, async (req, res) => {
    try {
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 15;
        const status = req.query.status;
        const offset = (page - 1) * limit;
        
        // Получаем проекты с пагинацией
        const projects = await logsDb.getUserProjectsPaginated(
            req.userId, 
            status, 
            limit, 
            offset
        );
        
        // Получаем общее количество для пагинации
        const totalCount = await logsDb.getUserProjectsCount(req.userId, status);
        
        // Добавляем статистику к каждому проекту
        const projectsWithStats = await Promise.all(projects.map(async (project) => {
            const stats = await logsDb.getProjectStats(project.id);
            return {
                ...project,
                stats: stats || { totalCodes: 0, problemCount: 0, warningCount: 0, notAllowedCount: 0 }
            };
        }));
        
        res.json({ 
            success: true, 
            projects: projectsWithStats,
            pagination: {
                page,
                limit,
                total: totalCount,
                totalPages: Math.ceil(totalCount / limit)
            }
        });
    } catch (err) {
        console.error('[projects] Ошибка:', err);
        res.status(500).json({ error: err.message });
    }
});

/**
 * POST /api/projects
 * Создание нового проекта
 */
router.post('/projects', requireAuth, async (req, res) => {
    try {
        const { projectName, filename, estimateName, sessionId } = req.body;
        
        if (!projectName) {
            return res.status(400).json({ error: 'Название проекта обязательно' });
        }
        
        const projectId = await logsDb.createProject(
            req.userId, projectName, filename, estimateName, sessionId
        );
        
        res.json({ success: true, projectId });
    } catch (err) {
        
        res.status(500).json({ error: err.message });
    }
});

/**
 * GET /api/projects/:id
 * Получение информации о проекте
 */
router.get('/projects/:id', requireAuth, async (req, res) => {
    try {
        const projectId = parseInt(req.params.id);
        
        if (isNaN(projectId)) {
            return res.status(400).json({ error: 'Неверный идентификатор проекта' });
        }
        
        const project = await logsDb.getProjectById(projectId, req.userId);
        
        if (!project) {
            return res.status(404).json({ error: 'Проект не найден' });
        }
        
        const stats = await logsDb.getProjectStats(project.id);
        let session = null;
        
        if (project.current_session_id) {
            session = await logsDb.getSessionDetails(project.current_session_id);
        }
        
        res.json({ 
            success: true, 
            project: { ...project, stats },
            currentSession: session
        });
    } catch (err) {
       
        res.status(500).json({ error: err.message });
    }
});

/**
 * GET /api/projects/:id/sessions
 * Получение списка сессий проекта
 */
// routes/projects.js

router.get('/projects/:id/sessions', requireAuth, async (req, res) => {
    try {
        const projectId = parseInt(req.params.id);
        
        const project = await logsDb.getProjectById(projectId, req.userId);
        if (!project) {
            return res.status(404).json({ error: 'Проект не найден' });
        }
        
        const sessions = await logsDb.getProjectSessions(projectId);
        
        // ПРЕОБРАЗУЕМ СУММУ - ЗАМЕНЯЕМ ЗАПЯТУЮ НА ТОЧКУ
        const parseAmount = (value) => {
            if (value === null || value === undefined) return null;
            const parsed = parseFloat(String(value).replace(',', '.'));
            return isNaN(parsed) ? null : parsed;
        };

        const formattedSessions = sessions.map(session => ({
            ...session,
            total_amount: parseAmount(session.total_amount),
            total_mr_amount: parseAmount(session.total_mr_amount)
        }));
        
        
        if (formattedSessions.length > 0) {
           
        }
        
        res.json({ 
            success: true, 
            sessions: formattedSessions,
            current_session_id: project.current_session_id 
        });
    } catch (err) {
       
        res.status(500).json({ error: err.message });
    }
});

/**
 * GET /api/projects/:id/sessions/:sessionId
 * Получение деталей конкретной сессии
 */
// routes/projects.js - обновляем GET /api/projects/:id/sessions/:sessionId

/**
 * GET /api/projects/:id/sessions/:sessionId
 * Получение деталей конкретной сессии с пагинацией по шифрам
 * Query params: page (1-based), limit (default 100)
 */
router.get('/projects/:id/sessions/:sessionId', requireAuth, async (req, res) => {
    try {
        const projectId = parseInt(req.params.id);
        const { sessionId } = req.params;
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 100;
        
        if (isNaN(projectId)) {
            return res.status(400).json({ error: 'Неверный идентификатор проекта' });
        }
        
        const project = await logsDb.getProjectById(projectId, req.userId);
        if (!project) {
            return res.status(404).json({ error: 'Проект не найден' });
        }
        
        // Получаем сессию с пагинацией кодов
        const session = await logsDb.getSessionDetailsPaginated(sessionId, limit, (page - 1) * limit);
        
        if (!session) {
            return res.status(404).json({ error: 'Сессия не найдена' });
        }
        
        if (session.project_id !== projectId) {
            return res.status(403).json({ error: 'Доступ запрещён' });
        }
        
        res.json({ 
            success: true, 
            session,
            pagination: {
                page,
                limit,
                total: session.total_codes || 0,
                totalPages: Math.ceil((session.total_codes || 0) / limit)
            }
        });
    } catch (err) {
        console.error('[projects] Ошибка:', err);
        res.status(500).json({ error: err.message });
    }
});

/**
 * POST /api/projects/:id/archive
 * Отправка проекта в архив
 */
router.post('/projects/:id/archive', requireAuth, async (req, res) => {
    try {
        const projectId = parseInt(req.params.id);
        
        if (isNaN(projectId)) {
            return res.status(400).json({ error: 'Неверный идентификатор проекта' });
        }
        
        await logsDb.archiveProject(projectId, req.userId);
        res.json({ success: true, message: 'Проект отправлен в архив' });
    } catch (err) {
       
        res.status(500).json({ error: err.message });
    }
});

/**
 * POST /api/projects/:id/restore
 * Восстановление проекта из архива
 */
router.post('/projects/:id/restore', requireAuth, async (req, res) => {
    try {
        const projectId = parseInt(req.params.id);
        
        if (isNaN(projectId)) {
            return res.status(400).json({ error: 'Неверный идентификатор проекта' });
        }
        
        await logsDb.restoreProject(projectId, req.userId);
        res.json({ success: true, message: 'Проект восстановлен' });
    } catch (err) {
      
        res.status(500).json({ error: err.message });
    }
});

/**
 * DELETE /api/projects/:id
 * Удаление проекта (только из архива)
 */
router.delete('/projects/:id', requireAuth, async (req, res) => {
    try {
        const projectId = parseInt(req.params.id);
        
        if (isNaN(projectId)) {
            return res.status(400).json({ error: 'Неверный идентификатор проекта' });
        }
        
        await logsDb.deleteProject(projectId, req.userId);
        res.json({ success: true, message: 'Проект удалён' });
    } catch (err) {
       
        res.status(500).json({ error: err.message });
    }
});
router.get('/projects/:id/ks2-sessions/:sessionId', requireAuth, async (req, res) => {
    try {
        const projectId = parseInt(req.params.id);
        const sessionId = req.params.sessionId;
        const project = await logsDb.getProjectById(projectId, req.userId);
        if (!project) return res.status(404).json({ error: 'Проект не найден' });
        
        const items = await logsDb.getKs2Items(sessionId);
        if (!items || items.length === 0) return res.status(404).json({ error: 'Данные КС-2 не найдены' });
        
        res.json({ success: true, items });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});
module.exports = router;