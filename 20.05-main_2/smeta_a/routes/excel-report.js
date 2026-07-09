const express = require('express');
const router = express.Router();
const codesDb = require('../../shareds/codes-db');
const logsDb = require('../../shareds/logs-db');
const usersDb = require('../../shareds/users-db');
const logger = require('../../shareds/logger');
const { sendDuplicateError, sendError } = require('../utils/response');
const ExcelJS = require('exceljs');
const db = require('../../shareds/db');

router.get('/api/reports/usage', async (req, res) => {
    try {
        // 1. Количество зарегистрированных пользователей
        const users = await usersDb.getAllUsers();
        const totalUsers = users.length;

        // 2. Количество уникальных имён файлов
        const uniqueFilesResult = await db.query(`
            SELECT COUNT(DISTINCT filename) AS cnt
            FROM sessions
            WHERE filename IS NOT NULL
        `);
        const totalUniqueFiles = uniqueFilesResult[0]?.cnt || 0;

        // 3. Общая сумма всех смет
        const totalAmountResult = await db.query(`
            SELECT ISNULL(SUM(total_amount), 0) AS total
            FROM sessions
            WHERE total_amount IS NOT NULL AND total_amount > 0
        `);
        const totalAmount = totalAmountResult[0]?.total || 0;

        // 4. Проблемные коды + итоговая сумма каждой сметы
        const problemCodes = await db.query(`
            SELECT 
                s.filename,
                s.user_name,
                s.estimate_name,
                s.created_at,
                s.total_amount AS estimate_total_amount,
                cd.code,
                cd.description,
                cd.status,
                cd.match_type,
                cd.position,
                cd.row_number
            FROM code_details cd
            JOIN sessions s ON cd.session_id = s.session_id
            WHERE cd.status IN (N'Нельзя применять', N'Обратите внимание')
            ORDER BY s.created_at DESC, cd.position
        `);

        // Excel-книга
        const ExcelJS = require('exceljs');
        const workbook = new ExcelJS.Workbook();
        workbook.creator = 'Сметная админ-панель';
        workbook.created = new Date();

        // Лист 1: Общая статистика
        const statsSheet = workbook.addWorksheet('Общая статистика');
        statsSheet.columns = [
            { header: 'Показатель', key: 'label', width: 50 },
            { header: 'Значение', key: 'value', width: 25 }
        ];
        statsSheet.addRows([
            { label: 'Количество зарегистрированных пользователей', value: totalUsers },
            { label: 'Количество уникальных загруженных файлов', value: totalUniqueFiles },
            //{ label: 'Общая итоговая сумма всех смет (₽)', value: totalAmount.toLocaleString('ru-RU') + ' ₽' },
            { label: 'Кодов со статусом «Нельзя применять»', value: problemCodes.filter(c => c.status === 'Нельзя применять').length },
            { label: 'Кодов со статусом «Обратите внимание»', value: problemCodes.filter(c => c.status === 'Обратите внимание').length }
        ]);
        statsSheet.getRow(1).font = { bold: true };

        // Столбцы для листов с кодами (добавлен столбец с суммой сметы)
        const codeColumns = [
            { header: 'Файл', key: 'filename', width: 30 },
            { header: 'Пользователь', key: 'user_name', width: 20 },
            { header: 'Смета', key: 'estimate_name', width: 25 },
            { header: 'Дата сессии', key: 'created_at', width: 22 },
            { header: 'Итоговая сумма сметы (₽)', key: 'estimate_total_amount', width: 20 },
            { header: 'Код', key: 'code', width: 22 },
            { header: 'Описание', key: 'description', width: 40 },
            { header: 'Тип совпадения', key: 'match_type', width: 18 },
            { header: 'Позиция', key: 'position', width: 10 },
            { header: 'Строка', key: 'row_number', width: 10 }
        ];

        // Функция для форматирования строк
        const mapRow = (c) => ({
            filename: c.filename,
            user_name: c.user_name,
            estimate_name: c.estimate_name,
            created_at: c.created_at ? new Date(c.created_at).toLocaleString('ru-RU') : '',
            estimate_total_amount: c.estimate_total_amount != null
                ? Number(c.estimate_total_amount).toLocaleString('ru-RU') + ' ₽'
                : '—',
            code: c.code,
            description: c.description,
            match_type: c.match_type,
            position: c.position,
            row_number: c.row_number
        });

        // Лист 2: Нельзя применять
        const forbiddenSheet = workbook.addWorksheet('Нельзя применять');
        forbiddenSheet.columns = codeColumns;
        forbiddenSheet.addRows(
            problemCodes
                .filter(c => c.status === 'Нельзя применять')
                .map(mapRow)
        );
        forbiddenSheet.getRow(1).font = { bold: true };

        // Лист 3: Обратите внимание
        const warningSheet = workbook.addWorksheet('Обратите внимание');
        warningSheet.columns = codeColumns;
        warningSheet.addRows(
            problemCodes
                .filter(c => c.status === 'Обратите внимание')
                .map(mapRow)
        );
        warningSheet.getRow(1).font = { bold: true };

        // Отправка файла
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename=usage_report_${new Date().toISOString().slice(0,10)}.xlsx`);
        await workbook.xlsx.write(res);
        res.end();
    } catch (err) {
        console.error('Ошибка генерации отчёта:', err);
        res.status(500).json({ error: 'Не удалось создать отчёт' });
    }
});

module.exports = router;
