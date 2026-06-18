// routes/avatar.js
// Маршруты для управления аватарками пользователей

const express = require('express');
const router = express.Router();
const usersDb = require('../../shareds/users-db');

// Список доступных аватарок
const AVAILABLE_AVATARS = [
    'default',
    'cat',
    'dog',
    'fox',
    'panda',
    'owl',
    'rabbit',
    'bear',
    'deer',
    'wolf',
    'lion',
    'tiger',
    'elephant',
    'dolphin',
    'eagle'
];

// Получить список доступных аватарок
router.get('/avatars/list', (req, res) => {
    res.json({
        success: true,
        avatars: AVAILABLE_AVATARS.map(name => ({
            name: name,
            url: `/avatars/${name}.svg`
        }))
    });
});

// Обновить аватарку пользователя
router.post('/users/:userId/avatar', async (req, res) => {
    try {
        const userId = parseInt(req.params.userId);
        const { avatar } = req.body;
        
        if (isNaN(userId)) {
            return res.status(400).json({ error: 'Неверный ID пользователя' });
        }
        
        if (!avatar || !AVAILABLE_AVATARS.includes(avatar)) {
            return res.status(400).json({ error: 'Недоступная аватарка' });
        }
        
        const user = await usersDb.getUserById(userId);
        if (!user) {
            return res.status(404).json({ error: 'Пользователь не найден' });
        }
        
        await usersDb.updateAvatar(userId, avatar);
        
        // Возвращаем обновленного пользователя
        const updatedUser = await usersDb.getUserById(userId);
        
        res.json({
            success: true,
            user: updatedUser,
            avatar: avatar,
            url: `/avatars/${avatar}.svg`
        });
        
    } catch (err) {
        console.error('[avatar] Ошибка:', err);
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;