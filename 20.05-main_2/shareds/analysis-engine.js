// lib/analysis-engine.js
// Движок анализа сметных файлов

const xlsx = require('xlsx');
const fs = require('fs');
const iconv = require('iconv-lite');

const codesDb = require('../../shareds/codes-db');
const logsDb = require('../../shareds/logs-db');
const usersDb = require('../../shareds/users-db');
const { parseFullEstimate } = require('../../shareds/estimate-parser');
const { normalizeCode } = require('../../shareds/codes-db');
for (let i = 0; i < Math.min(20, data.length); i++) {
    const row = data[i];
    if (row && row[6]) { // колонка G
        
    }
}
function fixFilename(filename) {
    if (!filename) return filename;
    try {
        const buffer = Buffer.from(filename, 'latin1');
        const decoded = iconv.decode(buffer, 'utf8');
        if (/[а-яА-Я]/.test(decoded)) return decoded;
    } catch (e) {}
    return filename;
}

// Глобальный кэш (будет установлен из server.js)
let globalCodesMap = new Map();
let globalHierarchicalMap = new Map();
let globalRelationsMap = new Map();

function setGlobalMaps(codesMap, hierarchicalMap, relationsMap) {
    globalCodesMap = codesMap;
    globalHierarchicalMap = hierarchicalMap;
    globalRelationsMap = relationsMap;
    codesDb.setGlobalMaps(codesMap, hierarchicalMap, relationsMap, new Map());
}

/**
 * ОСНОВНАЯ ФУНКЦИЯ АНАЛИЗА (УНИВЕРСАЛЬНЫЙ РЕЖИМ)
 */
// lib/analysis-engine.js
// ТОЛЬКО ФУНКЦИЯ performAnalysis — ПЕРЕПИСАНА

// analysis-engine.js - ПОЛНАЯ ПЕРЕПИСАННАЯ ФУНКЦИЯ performAnalysis()

/**
 * ОСНОВНАЯ ФУНКЦИЯ АНАЛИЗА (УНИВЕРСАЛЬНЫЙ РЕЖИМ)
 * С ПОДДЕРЖКОЙ ТРИГГЕРНЫХ КОДОВ
 */
// analysis-engine.js - ПОЛНАЯ ПЕРЕПИСАННАЯ ФУНКЦИЯ performAnalysis()

/**
 * ОСНОВНАЯ ФУНКЦИЯ АНАЛИЗА (УНИВЕРСАЛЬНЫЙ РЕЖИМ)
 * С ПОДДЕРЖКОЙ ТРИГГЕРНЫХ КОДОВ
 */
async function performAnalysis(filePath, originalName, userId, isRevised, projectId = null) {
    const ip = 'local';
    const sessionId = Date.now().toString() + '-' + Math.random().toString(36).substr(2, 8);
    const user = await usersDb.getUserById(userId);
    if (!user) throw new Error('Пользователь не найден');

    const fixedName = fixFilename(originalName);
    
    const moscowTime = new Date().toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' });
    
    const workbook = XLSX.readFile(filePath);
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const data = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });

    // ==================== УНИВЕРСАЛЬНОЕ ОПРЕДЕЛЕНИЕ КОЛОНОК ====================
    const headerRows = findHeaderRows(data);
    let positionCol, codeCol, coeffCol, amountCol, startRow, searchCoefficientLines;

    // ПРИНУДИТЕЛЬНО: коэффициенты всегда из колонки G (индекс 6)
    coeffCol = 6;

    if (headerRows.length > 0) {
        const detectedColumns = detectColumnsFromMultiRowHeader(data, headerRows);
        const lastHeaderRow = Math.max(...headerRows);
        
        positionCol = detectedColumns.position !== -1 ? detectedColumns.position : detectPositionColumn(data, lastHeaderRow + 1);
        codeCol = detectedColumns.code !== -1 ? detectedColumns.code : detectCodeColumn(data, lastHeaderRow + 1);
        amountCol = detectAmountColumnUniversal(data, headerRows);
        startRow = findDataStartRow(data, headerRows);
    } else {
        startRow = 27;
        positionCol = detectPositionColumn(data, startRow);
        codeCol = detectCodeColumn(data, startRow);
        amountCol = detectAmountColumnUniversal(data, []);
    }

    searchCoefficientLines = PARSER_CONFIG.universal.searchCoefficientLines || 7;

    // Название сметы
    let estimateName = '';
    for (let i = 0; i < Math.min(30, data.length); i++) {
        if (data[i] && data[i][0]) {
            const cellText = String(data[i][0]).trim();
            if (cellText.length > 5 && cellText.length < 200 && 
                (cellText.toLowerCase().includes('смета') || cellText.toLowerCase().includes('расчёт'))) {
                estimateName = cellText;
                break;
            }
        }
    }
    if (!estimateName && data.length > 14 && data[14] && data[14][0]) {
        estimateName = String(data[14][0]).trim();
    }

    // Итоговая сумма
    const totalAmountInfo = extractTotalAmount(data, amountCol);
    const totalAmount = totalAmountInfo.totalAmount || 0;
    const foundRow = totalAmountInfo.foundRow;

    // Индекс коэффициентов
    const coefficientIndex = new Map();
    for (let i = 0; i < data.length; i++) {
        const row = data[i];
        if (!row) continue;
        const coeffVal = parseNumberWithComma(row[coeffCol]);
        if (coeffVal !== null && coeffVal !== 0 && coeffVal !== 1) {
            coefficientIndex.set(i, coeffVal);
        }
    }

    // Сбор позиций
    const positionRows = [];
    const END_PHRASES = ['составил', 'проверил', 'начальник', 'главный инженер', 'руководитель'];

    for (let i = startRow; i < data.length; i++) {
        const row = data[i];
        if (!row) continue;
        
        const firstCell = row[0] ? String(row[0]).toLowerCase() : '';
        const fullRowText = row.map(cell => String(cell || '').toLowerCase()).join(' ');
        
        const isDocumentEnd = END_PHRASES.some(phrase => 
            firstCell.includes(phrase) || fullRowText.includes(phrase)
        );
        
        if (isDocumentEnd) {
            break;
        }
        
        if (firstCell && isHeaderRow(firstCell)) continue;
        
        const positionValue = row[positionCol];
        if (positionValue && isPositionNumber(positionValue)) {
            positionRows.push(i);
        }
    }

    // Результаты анализа
    const results = [];
    const unknownSet = new Set();
    const matchTypeCount = {
        exact: 0, table: 0, section: 0, collection: 0, chapter: 0,
        relation: 0, parent: 0, text: 0, restoration: 0, none: 0
    };
    
    let coefficientMatches = 0;
    let coefficientMismatches = 0;
    let coefficientRequiredButMissing = 0;
    
    const statusCounts = {
        available: 0,
        warning: 0,
        notAllowed: 0,
        notFound: 0
    };
    
    const sessionCodeCache = new Map();
    let textLines = 0;
    let skippedCount = 0;
    const skippedReasons = [];
    const skippedReasonGroups = {};
    
    for (let idx = 0; idx < positionRows.length; idx++) {
        const currentRow = positionRows[idx];
        const nextPositionRow = positionRows[idx + 1] ?? null;
        const row = data[currentRow];
        
        if (!row) continue;
        
        const positionValue = row[positionCol] ? String(row[positionCol]).trim() : '';
        let positionNumber = '';
        if (positionValue && isPositionNumber(positionValue)) {
            positionNumber = positionValue.replace(',', '.');
        }
        const rowNumber = currentRow + 1;
        
        // Получаем значение из колонки шифра
        const rawCell = row[codeCol];
        
        if (!rawCell && rawCell !== 0) continue;
        
        const fullCell = String(rawCell).trim();
        if (!fullCell || fullCell === '9999990001') continue;
        
        // ========== ПРОВЕРКА НЕКОРРЕКТНЫХ СТРОК ==========
        const invalidCheck = checkInvalidCodeString(fullCell);
        if (invalidCheck.isInvalid) {
            skippedCount++;
            skippedReasonGroups[invalidCheck.reason] = (skippedReasonGroups[invalidCheck.reason] || 0) + 1;
            skippedReasons.push({
                positionNumber: positionNumber,
                code: fullCell,
                reason: invalidCheck.reason,
                name: row[nameCol] ? String(row[nameCol]).trim() : '—',
                totalAmount: 0,
                rowNumber: rowNumber
            });
            continue;
        }
        
        const codeData = extractCodeFromString(fullCell);
        const extractedCode = codeData.code;
        
        // Текстовая строка
        if (!extractedCode || codeData.isTextPosition || isPureText(fullCell)) {
            textLines++;
            matchTypeCount.text++;
            statusCounts.warning++;
            results.push({
                code: fullCell,
                extractedCode: null,
                status: 'Обратите внимание',
                description: '📝 Текстовая строка - цена поставщика, требуется проверка',
                found: false,
                matchType: 'text',
                matchedLevel: 'text',
                isRestoration: false,
                hasCoefficient: false,
                coefficientType: 'none',
                expectedCoefficient: null,
                actualCoefficient: null,
                coefficientMatch: null,
                coefficientRequired: false,
                coefficientChecked: false,
                isText: true,
                hasComment: false,
                positionNumber: positionNumber,
                rowNumber: rowNumber,
                fullRow: (row || []).map(cell => cell || '').join('\t'),
                category: 'text',
                coefficientChecks: [],
                allCoefficientsMatched: false,
                anyCoefficientMatched: false,
                coefficientMatchCount: 0,
                coefficientTotalExpected: 0
            });
            continue;
        }
        
        // ========== ПОИСК КОЭФФИЦИЕНТА ==========
        let actualCoefficient = null;
        let coeffSearchLimit = searchCoefficientLines;
        
        if (nextPositionRow !== null) {
            const distanceToNext = nextPositionRow - currentRow - 1;
            coeffSearchLimit = Math.min(searchCoefficientLines, distanceToNext);
        }
        
        if (coefficientIndex.has(currentRow)) {
            actualCoefficient = coefficientIndex.get(currentRow);
        } else {
            for (let offset = 1; offset <= coeffSearchLimit; offset++) {
                const checkRow = currentRow + offset;
                if (coefficientIndex.has(checkRow)) {
                    actualCoefficient = coefficientIndex.get(checkRow);
                    break;
                }
            }
        }
        
        // Нормализуем коэффициент
        if (actualCoefficient !== null && actualCoefficient !== undefined) {
            actualCoefficient = Math.round(actualCoefficient * 100) / 100;
        }
        
        // ========== ПОИСК В БД ==========
        const found = await codesDb.findHierarchicalMatch(extractedCode, sessionCodeCache);
        const coefficients = found?.coefficients || [];
        const analysis = evaluateCoefficientAnalysis({
            actualCoefficient: actualCoefficient,
            expectedCoefficients: coefficients,
            isRestoration: (found?.matchType === 'restoration'),
            found: !!found,
            baseStatus: found?.status || 'Доступен',
            baseDescription: found?.description || ''
        });
        
        // ========== СБОР СТАТИСТИКИ ==========
        if (analysis.coefficientMatch === true) coefficientMatches++;
        if (analysis.coefficientMatch === false) coefficientMismatches++;
        if (analysis.statusCategory === 'warning') statusCounts.warning++;
        if (analysis.statusCategory === 'notallowed') statusCounts.notAllowed++;
        if (!found && analysis.statusCategory !== 'text') statusCounts.notFound++;
        if (found && analysis.statusCategory === 'ok') statusCounts.available++;
        
        if (found) {
            matchTypeCount[found.matchType] = (matchTypeCount[found.matchType] || 0) + 1;
        } else {
            matchTypeCount.none++;
        }
        
        // ========== ФОРМИРУЕМ РЕЗУЛЬТАТ ==========
        const totalAmountPos = parseNumber(row[amountCol]);
        const name = row[nameCol] ? String(row[nameCol]).trim() : '';
        const unit = row[unitCol] ? String(row[unitCol]).trim() : '';
        const quantity = parseNumber(row[quantityCol]);
        const price = parseNumber(row[priceCol]);
        
        results.push({
            code: fullCell,
            extractedCode: extractedCode,
            status: analysis.status,
            description: analysis.description,
            found: !!found,
            matchType: found?.matchType || 'none',
            matchedLevel: found?.matchedLevel || 'none',
            isRestoration: (found?.matchType === 'restoration') || false,
            hasCoefficient: (actualCoefficient !== null && actualCoefficient !== 1) || (found?.has_coefficient === 1),
            coefficientType: found?.coefficient_type || 'none',
            expectedCoefficient: analysis.expectedCoefficient,
            actualCoefficient: analysis.actualCoefficient,
            coefficientMatch: analysis.coefficientMatch,
            coefficientRequired: found?.check_coefficient === 1 || false,
            coefficientChecked: (found?.check_coefficient === 1) || (found?.coefficients && found.coefficients.length > 0),
            isText: false,
            hasComment: false,
            positionNumber: positionNumber,
            rowNumber: rowNumber,
            fullRow: (row || []).map(cell => cell || '').join('\t'),
            category: analysis.statusCategory,
            coefficientChecks: analysis.coefficientChecks || [],
            allCoefficientsMatched: analysis.allMatched || false,
            anyCoefficientMatched: analysis.anyMatched || false,
            coefficientMatchCount: analysis.matchCount || 0,
            coefficientTotalExpected: analysis.totalExpected || 0,
            totalAmount: totalAmountPos,
            quantity: quantity,
            unit: unit,
            price: price,
            name: name,
            positionName: name,
            rowNumber: rowNumber,
            fileName: fixedName
        });
    }
    
    const foundCount = results.filter(r => r.found && !r.isText).length;
    const notFoundCount = results.filter(r => !r.found && !r.isText && !r.isRestoration).length;
    const problemResults = results.filter(r => r.category === 'warning' || r.category === 'notallowed');

    // ================================================================
    // ========== ПРОВЕРКА ТРИГГЕРОВ ==========
    // ================================================================
    
    const triggerResults = await codesDb.checkTriggerInSession(results);
    
    // Обрабатываем заблокированные коды
    if (triggerResults.blocked.length > 0) {
        console.log(`🔔 Найдено ${triggerResults.blocked.length} заблокированных кодов по триггерам`);
        
        for (const blocked of triggerResults.blocked) {
            // Находим соответствующую позицию в результатах
            const position = results.find(p => {
                const pCode = p.extractedCode || p.code;
                return pCode && normalizeCode(pCode) === normalizeCode(blocked.code);
            });
            
            if (position) {
                // Меняем статус на "Нельзя применять"
                position.status = 'Нельзя применять';
                position.statusCategory = 'notallowed';
                position.description = `🚫 Запрещён триггером "${blocked.triggerCode}": ${blocked.description}`;
                position.isBlockedByTrigger = true;
                position.triggerInfo = {
                    triggerCode: blocked.triggerCode,
                    triggerId: blocked.triggerId,
                    mode: 'block'
                };
            }
        }
    }
    
    // Обрабатываем требуемые коды (предупреждения)
    if (triggerResults.required.length > 0) {
        console.log(`🔔 Найдено ${triggerResults.required.length} требуемых кодов по триггерам`);
        
        for (const required of triggerResults.required) {
            // Находим позицию с триггерным кодом
            const position = results.find(p => {
                const pCode = p.extractedCode || p.code;
                return pCode && normalizeCode(pCode) === normalizeCode(required.triggerCode);
            });
            
            if (position) {
                // Если статус не "Нельзя применять", добавляем предупреждение
                if (position.status !== 'Нельзя применять') {
                    position.status = 'Обратите внимание';
                    position.statusCategory = 'warning';
                    const existingDesc = position.description || '';
                    position.description = `${existingDesc}\n🔔 Требуется добавить код "${required.code}": ${required.description}`;
                }
                position.requiredByTrigger = {
                    targetCode: required.code,
                    triggerId: required.triggerId,
                    description: required.description
                };
            }
        }
    }
    
    // Добавляем информацию о найденных триггерах
    if (triggerResults.triggersFound.length > 0) {
        console.log(`🔔 Найдено триггерных кодов: ${triggerResults.triggersFound.length}`);
    }

    // ================================================================
    // ========== СОХРАНЕНИЕ В БД ==========
    // ================================================================

    await logsDb.createSession(sessionId, {
        user: { fullname: user.fullname, institution: user.institution },
        ip: ip,
        filename: fixedName,
        estimateName: estimateName,
        isRevised: isRevised,
        totalCodes: results.length,
        foundCodes: foundCount,
        notFoundCodes: notFoundCount,
        exactMatches: matchTypeCount.exact,
        tableMatches: matchTypeCount.table,
        sectionMatches: matchTypeCount.section,
        collectionMatches: matchTypeCount.collection,
        chapterMatches: matchTypeCount.chapter,
        relationMatches: matchTypeCount.relation,
        parentMatches: matchTypeCount.parent,
        textLines: textLines,
        restorationCodes: matchTypeCount.restoration,
        hasCoefficientCount: results.filter(r => r.hasCoefficient).length,
        coefficientMatches: coefficientMatches,
        coefficientMismatches: coefficientMismatches,
        totalAmount: totalAmount,
        status: 'completed',
        project_id: projectId
    });
    
    await logsDb.addCodeDetailsBatch(sessionId, results);
    
    // ================================================================
    // ========== ВОЗВРАТ РЕЗУЛЬТАТА ==========
    // ================================================================

    return {
        sessionId: sessionId,
        results: results,
        problemCodes: problemResults,
        unknownCodes: Array.from(unknownSet),
        total: results.length,
        found: foundCount,
        notFound: notFoundCount,
        matchTypeStats: matchTypeCount,
        coefficientStats: {
            total: results.filter(r => r.hasCoefficient).length,
            matches: coefficientMatches,
            mismatches: coefficientMismatches,
            requiredButMissing: coefficientRequiredButMissing,
            coefficientChecksDetails: {
                totalWithMultiple: results.filter(r => r.coefficientTotalExpected > 1).length,
                allMatched: results.filter(r => r.allCoefficientsMatched && r.coefficientTotalExpected > 0).length,
                anyMatched: results.filter(r => r.anyCoefficientMatched && !r.allCoefficientsMatched && r.coefficientTotalExpected > 0).length,
                noneMatched: results.filter(r => r.coefficientTotalExpected > 0 && !r.anyCoefficientMatched).length
            }
        },
        statusCounts: {
            available: statusCounts.available,
            warning: results.filter(r => r.category === 'warning').length,
            notAllowed: results.filter(r => r.category === 'notallowed').length,
            text: textLines
        },
        skippedStats: {
            skippedCount: skippedCount,
            skippedReasonGroups: skippedReasonGroups,
            skippedExamples: skippedReasons.slice(0, 15)
        },
        fileName: fixedName,
        estimateName: estimateName,
        user: {
            fullname: user.fullname,
            institution: user.institution
        },
        isRevised: isRevised,
        totalAmount: totalAmount,
        totalAmountFormatted: totalAmount ? totalAmount.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : null,
        totalAmountRow: foundRow,
        checkMode: 'universal',
        detectedColumns: {
            positionCol: positionCol + 1,
            codeCol: codeCol + 1,
            coeffCol: coeffCol + 1,
            amountCol: amountCol + 1,
            startRow: startRow + 1
        },
        // ========== ДОБАВЛЯЕМ РЕЗУЛЬТАТЫ ТРИГГЕРОВ ==========
        triggerResults: {
            blocked: triggerResults.blocked,
            required: triggerResults.required,
            triggersFound: triggerResults.triggersFound,
            total: triggerResults.blocked.length + triggerResults.required.length
        }
    };
}
// ==================== ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ ====================

/**
 * Проверка некорректных строк в шифре
 */
function checkInvalidCodeString(str) {
    if (!str || typeof str !== 'string') {
        return { isInvalid: true, reason: 'Пустое значение' };
    }
    
    const trimmed = str.trim();
    if (trimmed === '') {
        return { isInvalid: true, reason: 'Пустая строка шифра' };
    }
    if (trimmed === '9999990001') {
        return { isInvalid: true, reason: 'Служебный код 9999990001' };
    }
    if (/^\d$/.test(trimmed)) {
        return { isInvalid: true, reason: `Одиночная цифра "${trimmed}"` };
    }
    if (/^\d{2}$/.test(trimmed)) {
        return { isInvalid: true, reason: `Двузначное число "${trimmed}"` };
    }
    if (/^\d{3}$/.test(trimmed)) {
        return { isInvalid: true, reason: `Трёхзначное число "${trimmed}"` };
    }
    if (/^[\d,]+$/.test(trimmed) && trimmed.length < 10 && !trimmed.includes(',')) {
        return { isInvalid: true, reason: `Число без разделителей "${trimmed}"` };
    }
    
    const lowerTrimmed = trimmed.toLowerCase();
    if (lowerTrimmed.includes('примечание') || lowerTrimmed.includes('сноска') || 
        lowerTrimmed.includes('в том числе') || lowerTrimmed.includes('в т.ч.')) {
        return { isInvalid: true, reason: `Служебная строка: "${trimmed}"` };
    }
    
    return { isInvalid: false, reason: null };
}

/**
 * Проверка, является ли строка заголовком
 */
function isHeaderRow(str) {
    if (!str) return false;
    const lower = String(str).toLowerCase();
    return lower.includes('шифр') || lower.includes('расценки') || 
           lower.includes('наименование') || lower.includes('ед.изм') ||
           lower.includes('кол-во') || lower.includes('количество');
}

/**
 * Проверка, является ли строка текстовой (цена поставщика и т.д.)
 */
function isPureText(str) {
    if (!str || typeof str !== 'string') return false;
    const trimmed = str.trim();
    if (trimmed === '') return false;
    
    const lower = trimmed.toLowerCase();
    const textMarkers = [
        'цена поставщика', 'материал по цене поставщика',
        'стоимость материала по', 'прайс лист', 'прайс-лист',
        'цена поставщака', 'цена поставшика',
        'счет', 'http', 'https', 'www.'
    ];
    
    for (const marker of textMarkers) {
        if (lower.includes(marker)) return true;
    }
    
    return false;
}

/**
 * Извлечение кода из строки
 */
function extractCodeFromString(str) {
    if (!str || typeof str !== 'string') {
        return { code: null, comment: '', isTextPosition: false, isInvalid: true };
    }
    
    const trimmed = str.trim();
    if (trimmed === '') {
        return { code: null, comment: '', isTextPosition: false, isInvalid: true };
    }
    
    const lowerTrimmed = trimmed.toLowerCase();
    
    // Проверка на текстовые маркеры
    const textMarkers = [
        'цена поставщика', 'материал по цене поставщика',
        'стоимость материала по', 'прайс лист', 'прайс-лист',
        'цена поставщака', 'цена поставшика',
        'счет', 'http', 'https', 'www.'
    ];
    
    for (const marker of textMarkers) {
        if (lowerTrimmed.includes(marker)) {
            return { code: null, comment: trimmed, isTextPosition: true, isInvalid: false };
        }
    }
    
    // Убираем префикс
    const prefixMatch = trimmed.match(/^(?:ГЭСН|ФЕР|ТЕР|СН|МТСН|ТСН|МРР|ГСН)?\s*/i);
    const afterPrefix = prefixMatch ? trimmed.substring(prefixMatch[0].length) : trimmed;
    
    // Паттерны шифров
    const codePatterns = [
        /^(\d{1,2}\.\d{1,2}-\d{1,4}-\d{1,4}-\d{1,4}\/\d{1,2})/,
        /^(\d{1,2}\.\d{1,2}-\d{1,4}-\d{1,4}-\d{1,4})/,
        /^(\d{1,2}\.\d{1,2}-\d{1,4}-\d{1,4})/,
        /^(\d{1,2}\.\d{1,2}-\d{1,4})/
    ];
    
    for (const pattern of codePatterns) {
        const match = afterPrefix.match(pattern);
        if (match) {
            return {
                code: match[1],
                comment: afterPrefix.substring(match[0].length).trim(),
                isTextPosition: false,
                isInvalid: false
            };
        }
    }
    
    // Не подходит под паттерн шифра → текстовая позиция
    return {
        code: null,
        comment: trimmed,
        isTextPosition: true,
        isInvalid: false
    };
}

/**
 * Парсинг числа
 */
function parseNumber(value) {
    if (value === null || value === undefined || value === '') return 0;
    if (typeof value === 'number') return value;
    let str = String(value).trim();
    if (str === '') return 0;
    str = str.replace(/\s/g, '').replace(',', '.');
    const match = str.match(/-?\d+(?:\.\d+)?/);
    if (match) {
        const num = parseFloat(match[0]);
        return isNaN(num) ? 0 : num;
    }
    return 0;
}

/**
 * Парсинг числа с запятой
 */
function parseNumberWithComma(value) {
    if (value === null || value === undefined || value === '') return null;
    
    let str = String(value).trim();
    if (str === '') return null;
    
    str = str.replace(/\s/g, '');
    str = str.replace(/^[*хx≈~=<>+\\/|:;₽руб\s]+/i, '');
    
    if (str === '') return null;
    
    let result;
    
    if (str.includes(',') && str.includes('.')) {
        const lastComma = str.lastIndexOf(',');
        const lastDot = str.lastIndexOf('.');
        if (lastComma > lastDot) {
            result = str.replace(/\./g, '').replace(',', '.');
        } else {
            result = str.replace(/,/g, '');
        }
    } else if (str.includes(',')) {
        const parts = str.split(',');
        if (parts.length === 2 && parts[1].length === 3 && /^\d+$/.test(parts[1]) && /^\d+$/.test(parts[0])) {
            result = str.replace(',', '');
        } else {
            result = str.replace(',', '.');
        }
    } else if (str.includes('.')) {
        result = str;
    } else {
        result = str;
    }
    
    const cleaned = result.replace(/[^\d.\-]/g, '');
    let num = parseFloat(cleaned);
    
    if (isNaN(num)) return null;
    
    if (num > 0.01 && num < 100 && num !== Math.floor(num)) {
        return Math.round(num * 100) / 100;
    }
    
    return num;
}

/**
 * Поиск строк заголовков
 */
function findHeaderRows(data) {
    const headerRows = [];
    const allKeywords = [
        '№', 'п/п', 'шифр', 'расценки', 'код', 'ресурс',
        'наименование', 'работ', 'затрат', 'ед', 'изм', 'единица',
        'кол-во', 'количество', 'цена', 'стоимость', 'поправоч',
        'коэф', 'коэффициент', 'зимн', 'удорож', 'пересчет',
        'всего', 'итого'
    ];
    
    for (let i = 0; i < Math.min(50, data.length); i++) {
        const row = data[i];
        if (!row) continue;
        
        let matchCount = 0;
        const matchedKeywords = [];
        
        for (let col = 0; col < Math.min(row.length, 10); col++) {
            const cell = String(row[col] || '').toLowerCase().trim();
            if (cell === '') continue;
            
            for (const kw of allKeywords) {
                if (cell.includes(kw)) {
                    matchCount++;
                    if (!matchedKeywords.includes(kw)) matchedKeywords.push(kw);
                    break;
                }
            }
        }
        
        if (matchCount >= 3) {
            headerRows.push(i);
        }
    }
    
    return headerRows;
}

/**
 * Определение колонок из заголовков
 */
function detectColumnsFromMultiRowHeader(data, headerRows) {
    const columns = { position: -1, code: -1, coefficient: -1 };
    const keywords = {
        position: ['№', 'п/п', 'пп', 'номер', 'поз', 'pos', 'num'],
        code: ['шифр', 'расценки', 'код', 'ресурс', 'норматив', 'code'],
        coefficient: ['поправоч', 'коэф', 'зимн', 'удорож', 'пересчет', 'k', 'коэффициент', 'coeff']
    };
    
    const headerCells = [];
    for (const rowIdx of headerRows) {
        const row = data[rowIdx];
        if (!row) continue;
        for (let colIdx = 0; colIdx < row.length; colIdx++) {
            const cell = String(row[colIdx] || '').toLowerCase();
            if (!headerCells[colIdx]) headerCells[colIdx] = '';
            headerCells[colIdx] += ' ' + cell;
        }
    }
    
    // Точное совпадение для коэффициентов
    const exactCoeffPhrases = ['поправочные коэффициенты', 'поправочн'];
    for (let col = 0; col < headerCells.length; col++) {
        const cell = headerCells[col] || '';
        if (exactCoeffPhrases.some(phrase => cell.includes(phrase))) {
            columns.coefficient = col;
            break;
        }
    }
    
    if (columns.coefficient === -1) {
        for (let col = 0; col < headerCells.length; col++) {
            const cell = headerCells[col] || '';
            if (keywords.coefficient.some(kw => cell.includes(kw))) {
                columns.coefficient = col;
                break;
            }
        }
    }
    
    for (let col = 0; col < headerCells.length; col++) {
        const cell = headerCells[col] || '';
        if (columns.position === -1 && keywords.position.some(kw => cell.includes(kw))) {
            columns.position = col;
        }
        if (columns.code === -1 && keywords.code.some(kw => cell.includes(kw))) {
            columns.code = col;
        }
    }
    
    return columns;
}

/**
 * Поиск колонки суммы по содержимому
 */
function detectAmountColumnUniversal(data, headerRows) {
    // Сначала по заголовкам
    for (const headerRowIdx of headerRows) {
        const headerRow = data[headerRowIdx];
        if (!headerRow) continue;
        for (let col = 0; col < headerRow.length; col++) {
            const cell = String(headerRow[col] || '').toLowerCase();
            if (cell.includes('всего затрат') || cell === 'всего затрат, руб.' || 
                cell.includes('итого затрат') || cell.includes('всего затрат, руб') || 
                cell === 'всего' || cell === 'итого' || cell.includes('сумма')) {
                return col;
            }
        }
    }
    
    // Затем по содержимому
    const startSearchRow = headerRows.length > 0 ? Math.max(...headerRows) + 1 : 27;
    const columnSums = {};
    const columnCounts = {};
    
    for (let i = startSearchRow; i < Math.min(startSearchRow + 100, data.length); i++) {
        const row = data[i];
        if (!row) continue;
        
        const firstCell = row[0] ? String(row[0]).toLowerCase() : '';
        if (firstCell.includes('итого') || firstCell.includes('всего')) continue;
        
        for (let col = 5; col < Math.min(row.length, 15); col++) {
            const amount = parseNumberWithComma(row[col]);
            if (amount !== null && amount > 100 && amount < 10000000000) {
                if (!columnSums[col]) columnSums[col] = 0;
                if (!columnCounts[col]) columnCounts[col] = 0;
                columnSums[col] += amount;
                columnCounts[col]++;
            }
        }
    }
    
    let bestCol = 9;
    let maxSum = 0;
    for (let col = 5; col <= 12; col++) {
        const sum = columnSums[col] || 0;
        const count = columnCounts[col] || 0;
        if (sum > maxSum && count > 2) {
            maxSum = sum;
            bestCol = col;
        }
    }
    
    return bestCol;
}

/**
 * Поиск строки начала данных
 */
function findDataStartRow(data, headerRows) {
    if (!headerRows || headerRows.length === 0) return 27;
    
    const lastHeaderRow = Math.max(...headerRows);
    let startSearchRow = lastHeaderRow + 1;
    
    // Пропускаем пустые строки
    while (startSearchRow < data.length) {
        const row = data[startSearchRow];
        if (!row || row.length === 0 || row.every(cell => !cell || String(cell).trim() === '')) {
            startSearchRow++;
            continue;
        }
        break;
    }
    
    // Ищем первую строку с шифром
    for (let i = startSearchRow; i < Math.min(startSearchRow + 30, data.length); i++) {
        const row = data[i];
        if (!row) continue;
        
        for (let col = 1; col <= 4; col++) {
            const cell = row[col];
            if (!cell) continue;
            const cellStr = String(cell).trim();
            if (/^\d+\.\d+/.test(cellStr) || /^\d+-\d+/.test(cellStr)) {
                return i;
            }
        }
        
        const positionCell = row[0];
        if (positionCell && isPositionNumber(positionCell)) {
            return i;
        }
    }
    
    return startSearchRow;
}

/**
 * Проверка, является ли значение номером позиции
 */
function isPositionNumber(str) {
    if (!str && str !== 0) return false;
    const trimmed = String(str).trim();
    if (trimmed === '') return false;
    const pattern = /^\d+([,.]\d+)*$/;
    const result = pattern.test(trimmed);
    const hasLetters = /[а-яА-Яa-zA-Z]/.test(trimmed);
    return result && !hasLetters;
}

/**
 * Поиск колонки позиций
 */
function detectPositionColumn(data, startRow) {
    for (let i = startRow; i < Math.min(startRow + 20, data.length); i++) {
        const row = data[i];
        if (!row) continue;
        for (let col = 0; col <= 3; col++) {
            const cell = row[col];
            if (!cell) continue;
            const cellStr = String(cell).trim();
            if (isPositionNumber(cellStr) && !/[а-яА-Я]/.test(cellStr)) {
                return col;
            }
        }
    }
    return 0;
}

/**
 * Поиск колонки шифров
 */
function detectCodeColumn(data, startRow) {
    for (let i = startRow; i < Math.min(startRow + 30, data.length); i++) {
        const row = data[i];
        if (!row) continue;
        for (let col = 1; col <= 4; col++) {
            const cell = row[col];
            if (!cell) continue;
            const cellStr = String(cell).trim();
            if ((/^\d+\.\d+/.test(cellStr) || /^\d+-\d+/.test(cellStr)) && cellStr.length >= 5) {
                return col;
            }
        }
    }
    return 1;
}

/**
 * Извлечение итоговой суммы
 */
function extractTotalAmount(data, amountCol) {
    let totalAmount = 0;
    let foundRow = null;
    const totalKeywords = ['итого', 'всего', 'всего по смете', 'всего с ндс'];
    
    for (let i = data.length - 1; i >= 0; i--) {
        const row = data[i];
        if (!row) continue;
        const firstCell = String(row[0] || '').toLowerCase();
        if (totalKeywords.some(kw => firstCell.includes(kw))) {
            const amount = parseNumberWithComma(row[amountCol]);
            if (amount !== null && amount > 0) {
                totalAmount = amount;
                foundRow = i + 1;
                break;
            }
        }
    }
    
    if (totalAmount === 0 && data.length > 0) {
        const lastRow = data[data.length - 1];
        if (lastRow && lastRow[amountCol]) {
            totalAmount = parseNumberWithComma(lastRow[amountCol]) || 0;
            foundRow = data.length;
        }
    }
    
    return { totalAmount, foundRow };
}

/**
 * Фикс кодировки имени файла
 */
function fixFilename(filename) {
    if (!filename) return filename;
    try {
        const buffer = Buffer.from(filename, 'latin1');
        const decoded = iconv.decode(buffer, 'utf8');
        if (/[а-яА-Я]/.test(decoded)) return decoded;
    } catch (e) {}
    return filename;
}

module.exports = { performAnalysis, setGlobalMaps, fixFilename };