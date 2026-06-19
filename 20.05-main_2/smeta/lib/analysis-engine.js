// lib/analysis-engine.js
// Движок анализа сметных файлов (полная версия)

const xlsx = require('xlsx');
const fs = require('fs');
const iconv = require('iconv-lite');

const codesDb = require('../../shareds/codes-db');
const logsDb = require('../../shareds/logs-db');
const usersDb = require('../../shareds/users-db');

const { 
    PARSER_CONFIG, 
    findHeaderRows,
    detectColumnsFromMultiRowHeader,
    detectPositionColumn,
    detectCodeColumn,
    detectCoefficientColumn,
    detectAmountColumnUniversal,
    findDataStartRow,
    isPositionNumber, 
    normalizePositionNumber, 
    isHeaderRow, 
    isPureText, 
    extractCodeFromStrings,
    extractTotalAmount, 
    parseNumberWithComma, 
    formatNumber,
    buildCoefficientIndex,
    findCoefficientFromIndex 
} = require('../../shareds/estimate-parser');

// Фикс кодировки имени файла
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
async function performAnalysis(filePath, originalName, userId, isRevised, projectId = null) {
    const ip = 'local';
    const sessionId = Date.now().toString() + '-' + Math.random().toString(36).substr(2, 8);
    const user = await usersDb.getUserById(userId);
    if (!user) throw new Error('Пользователь не найден');

    const fixedName = fixFilename(originalName);
    
    const moscowTime = new Date().toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' });

    const workbook = xlsx.readFile(filePath);
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const data = xlsx.utils.sheet_to_json(sheet, { header: 1, defval: '' });
    
    // ==================== УНИВЕРСАЛЬНОЕ ОПРЕДЕЛЕНИЕ КОЛОНОК ====================
    // Используем новую функцию detectAllColumns для автоматического определения
    const detected = detectAllColumns(data);
    
    const positionCol = detected.columns.position;
    const codeCol = detected.columns.code;
    const coeffCol = detected.columns.coefficient;
    const amountCol = detected.columns.amount;
    const startRow = detected.startRow;
    const headerRows = detected.headerRows;
    
    // Количество строк для поиска коэффициента ниже позиции
    const searchCoefficientLines = PARSER_CONFIG.universal.searchCoefficientLines || 7;
    
    // Логируем определённые колонки
    logSection('ОПРЕДЕЛЁННЫЕ КОЛОНКИ');
    log(`📌 Позиция: колонка ${positionCol+1} (${String.fromCharCode(65+positionCol)})`);
    log(`🔑 Шифр: колонка ${codeCol+1} (${String.fromCharCode(65+codeCol)})`);
    log(`📊 Коэффициент: колонка ${coeffCol+1} (${String.fromCharCode(65+coeffCol)})`);
    log(`💰 Сумма: колонка ${amountCol+1} (${String.fromCharCode(65+amountCol)})`);
    log(`▶️ Начало данных: строка ${startRow+1}`);
    log(`📋 Строк заголовков: ${headerRows.map(r => r+1).join(', ')}`);
    
    // Название сметы (улучшенный поиск)
    let estimateName = '';
    const nameKeywords = ['смета', 'расчёт', 'расчет', 'локальная смета', 'сметный расчет'];
    
    for (let i = 0; i < Math.min(30, data.length); i++) {
        if (data[i] && data[i][0]) {
            const cellText = String(data[i][0]).trim();
            if (cellText.length > 5 && cellText.length < 200) {
                const lowerText = cellText.toLowerCase();
                if (nameKeywords.some(kw => lowerText.includes(kw))) {
                    estimateName = cellText;
                    break;
                }
            }
        }
    }
    
    // Если не нашли по ключевым словам, берём первую непустую строку
    if (!estimateName) {
        for (let i = 0; i < Math.min(20, data.length); i++) {
            if (data[i] && data[i][0]) {
                const cellText = String(data[i][0]).trim();
                if (cellText.length > 5 && cellText.length < 200) {
                    estimateName = cellText;
                    break;
                }
            }
        }
    }
    
    // Итоговая сумма (улучшенный поиск)
    const totalAmountInfo = extractTotalAmount(data, amountCol);
    const totalAmount = totalAmountInfo.totalAmount || 0;
    const foundRow = totalAmountInfo.foundRow;
    
    // Индекс коэффициентов (построение карты для быстрого поиска)
    const coefficientIndex = buildCoefficientIndex(data, coeffCol);
    
    // ==================== СБОР ПОЗИЦИЙ ====================
    const positionRows = [];
    const END_PHRASES = ['составил', 'проверил', 'начальник', 'главный инженер', 'руководитель', 'подпись'];
    
    for (let i = startRow; i < data.length; i++) {
        const row = data[i];
        if (!row) continue;
        
        const firstCell = row[0] ? String(row[0]).toLowerCase() : '';
        const fullRowText = row.map(cell => String(cell || '').toLowerCase()).join(' ');
        
        // Проверка на конец документа
        const isDocumentEnd = END_PHRASES.some(phrase => 
            firstCell.includes(phrase) || fullRowText.includes(phrase)
        );
        
        if (isDocumentEnd) {
            log(`Достигнут конец документа на строке ${i+1}`);
            break;
        }
        
        // Пропускаем строки-заголовки
        if (firstCell && isHeaderRow(firstCell)) continue;
        
        // Проверяем, является ли строка позицией
        const positionValue = row[positionCol];
        const codeValue = row[codeCol] ? String(row[codeCol]).trim() : '';
        
        // Позиция определяется по:
        // 1. Наличию номера позиции в колонке position
        // 2. ИЛИ наличию шифра в колонке code (если номер позиции пустой)
        const hasPosition = positionValue && isPositionNumber(positionValue);
        const hasCode = codeValue && /^\d+\.\d+/.test(codeValue);
        
        if (hasPosition || hasCode) {
            positionRows.push(i);
            log(`Найдена позиция в строке ${i+1}: position="${positionValue}", code="${codeValue.substring(0, 20)}..."`);
        }
    }
    
    log(`Всего найдено позиций: ${positionRows.length}`);
    
    // ==================== АНАЛИЗ КАЖДОЙ ПОЗИЦИИ ====================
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
    const COEFF_TOLERANCE = 0.01;
    let textLines = 0;
    let skippedInvalidCodes = 0;
    
    for (let idx = 0; idx < positionRows.length; idx++) {
        const currentRow = positionRows[idx];
        const nextPositionRow = positionRows[idx + 1] ?? null;
        const row = data[currentRow];
        
        if (!row) continue;
        
        const positionNumber = normalizePositionNumber(row[positionCol]);
        const rowNumber = currentRow + 1;
        
        // Получаем значение из колонки шифра
        const rawCell = row[codeCol];
        if (rawCell === undefined || rawCell === null) continue;
        
        const fullCell = String(rawCell).trim();
        if (!fullCell || fullCell === '9999990001') {
            skippedInvalidCodes++;
            continue;
        }
        
        // ИЗВЛЕКАЕМ КОД ИЗ СТРОКИ
        const codeData = extractCodeFromStrings(fullCell);
        const extractedCode = codeData.code;
        const codeComment = codeData.comment;
        
        // Текстовая строка (не удалось извлечь код)
        if (!extractedCode) {
            if (isPureText(fullCell)) {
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
                    totalAmount: 0,
                    quantity: 0,
                    unit: ''
                });
            }
            continue;
        }
        
        // ==================== ПОИСК КОЭФФИЦИЕНТА ====================
        let actualCoefficient = null;
        let coeffSearchLimit = searchCoefficientLines;
        
        if (nextPositionRow !== null) {
            const distanceToNext = nextPositionRow - currentRow - 1;
            coeffSearchLimit = Math.min(searchCoefficientLines, distanceToNext);
        }
        
        const coeffResult = findCoefficientFromIndex(coefficientIndex, currentRow, coeffSearchLimit);
        if (coeffResult.found) {
            actualCoefficient = coeffResult.value;
            if (actualCoefficient !== null && actualCoefficient !== 1) {
                actualCoefficient = Math.round(actualCoefficient * 100) / 100;
            }
        } else {
            // Дополнительный поиск в строке (если коэффициент в той же строке, но не попал в индекс)
            for (let offset = 1; offset <= coeffSearchLimit; offset++) {
                const checkRow = currentRow + offset;
                if (coefficientIndex.has(checkRow)) {
                    actualCoefficient = coefficientIndex.get(checkRow);
                    if (actualCoefficient !== null && actualCoefficient !== 1) {
                        actualCoefficient = Math.round(actualCoefficient * 100) / 100;
                    }
                    break;
                }
            }
        }
        
        // Если коэффициент не найден, считаем его = 1
        const effectiveActual = (actualCoefficient === null || actualCoefficient === 0) ? 1 : actualCoefficient;
        
        // ==================== ПОИСК В БД ====================
        const found = await codesDb.findHierarchicalMatch(extractedCode, sessionCodeCache);
        
        // ==================== ОПРЕДЕЛЕНИЕ СТАТУСА ====================
        let status = 'Доступен';
        let description = '';
        let matchType = 'none';
        let matchedLevel = 'none';
        let hasCoefficient = false;
        let coefficientType = 'none';
        let expectedCoefficient = null;
        let coefficientMatch = null;
        let isRestoration = false;
        let category = 'ok';
        
        const isRestorationCode = (found && found.matchType === 'restoration') || 
                                  (extractedCode && /^5[1-9]\./.test(extractedCode));
        const isForbidden = (found && found.status === 'Нельзя применять');
        const hasDbCoefficient = (found && found.coefficient_value !== null && found.coefficient_value !== undefined);
        const checkRequired = (found && (found.check_coefficient === 1 || found.check_coefficient === true));
        
        if (found) {
            status = found.status || 'Доступен';
            description = found.description || '';
            matchType = found.matchType;
            matchedLevel = found.matchedLevel || matchType;
            isRestoration = (found.matchType === 'restoration');
            
            if (hasDbCoefficient) {
                expectedCoefficient = found.coefficient_value;
                hasCoefficient = true;
                coefficientType = found.coefficient_type || 'none';
            }
            
            if (matchTypeCount[matchType] !== undefined) matchTypeCount[matchType]++;
        } else {
            matchTypeCount.none++;
            statusCounts.notFound++;
            status = 'НЕ НАЙДЕН';
            description = 'Код отсутствует в базе данных';
            unknownSet.add(extractedCode);
        }
        
        // ==================== ЛОГИКА ОПРЕДЕЛЕНИЯ ПРОБЛЕМ ====================
        // Случай 1: Реставрационные работы
        if (isRestorationCode) {
            category = 'notallowed';
            status = 'Нельзя применять';
            description = 'Реставрационные работы (отделы 51-59). Применение запрещено.';
            statusCounts.notAllowed++;
        } 
        // Случай 2: Запрещённый код
        else if (isForbidden) {
            category = 'notallowed';
            status = 'Нельзя применять';
            description = found?.description || 'Применение запрещено';
            statusCounts.notAllowed++;
        } 
        // Случай 3: Есть ожидаемый коэффициент в БД
        else if (hasDbCoefficient && expectedCoefficient !== null) {
            if (Math.abs(effectiveActual - expectedCoefficient) <= COEFF_TOLERANCE) {
                coefficientMatch = true;
                coefficientMatches++;
                description = `✅ Коэффициент ${formatNumber(effectiveActual)} соответствует ожидаемому (${formatNumber(expectedCoefficient)})`;
                category = 'ok';
                status = found?.status || 'Доступен';
            } else {
                coefficientMatch = false;
                coefficientMismatches++;
                const diff = effectiveActual - expectedCoefficient;
                const sign = diff > 0 ? 'выше' : 'ниже';
                description = `⚠️ Коэффициент ${formatNumber(effectiveActual)} ${sign} ожидаемого (${formatNumber(expectedCoefficient)}) на ${Math.abs(diff).toFixed(2)}`;
                category = 'warning';
                status = 'Обратите внимание';
            }
        } 
        // Случай 4: Нет ожидаемого коэффициента в БД, но коэффициент > 1
        else if (effectiveActual > 1) {
            category = 'warning';
            status = 'Обратите внимание';
            coefficientMatch = false;
            coefficientMismatches++;
            description = `⚠️ Коэффициент ${formatNumber(effectiveActual)} применён без обоснования (отсутствует в БД)`;
        } 
        // Случай 5: Нет ожидаемого коэффициента в БД, коэффициент < 1 (понижающий)
        else if (effectiveActual < 1) {
            category = 'ok';
            status = 'Доступен';
            description = `ℹ️ Понижающий коэффициент ${formatNumber(effectiveActual)} (проверьте обоснованность)`;
            coefficientMatch = null;
        } 
        // Случай 6: Проверка обязательного коэффициента
        else if (checkRequired && hasDbCoefficient && effectiveActual !== null) {
            if (Math.abs(effectiveActual - expectedCoefficient) > COEFF_TOLERANCE) {
                category = 'warning';
                status = 'Обратите внимание';
                coefficientMatch = false;
                coefficientMismatches++;
                description = `⚠️ Обязательный коэффициент ${formatNumber(effectiveActual)} не соответствует ожидаемому (${formatNumber(expectedCoefficient)})`;
            } else {
                coefficientMatch = true;
                coefficientMatches++;
                description = `✅ Обязательный коэффициент ${formatNumber(effectiveActual)} соответствует ожидаемому`;
            }
        } 
        // Случай 7: Всё остальное (норма)
        else {
            category = 'ok';
            status = found ? (status || 'Доступен') : 'НЕ НАЙДЕН';
            if (!found) {
                description = 'Код отсутствует в базе данных';
            }
        }
        
        // Подсчёт статистики по категориям
        if (category === 'notallowed') {
            statusCounts.notAllowed++;
        } else if (category === 'warning') {
            statusCounts.warning++;
        } else if (category === 'ok' && found) {
            statusCounts.available++;
        } else if (!found && category !== 'text') {
            statusCounts.notFound++;
        }
        
        // ==================== ДОБАВЛЯЕМ РЕЗУЛЬТАТ ====================
        results.push({
            code: fullCell,
            extractedCode: extractedCode,
            status: status,
            description: description,
            found: !!found,
            matchType: matchType,
            matchedLevel: matchedLevel,
            isRestoration: isRestorationCode,
            hasCoefficient: (effectiveActual !== 1) || hasCoefficient,
            coefficientType: coefficientType,
            expectedCoefficient: expectedCoefficient,
            actualCoefficient: effectiveActual,
            coefficientMatch: coefficientMatch,
            coefficientRequired: checkRequired,
            coefficientChecked: checkRequired,
            isText: false,
            hasComment: false,
            positionNumber: positionNumber,
            rowNumber: rowNumber,
            fullRow: (row || []).map(cell => cell || '').join('\t'),
            category: category
        });
    }
    
    // ==================== СТАТИСТИКА ====================
    const foundCount = results.filter(r => r.found && !r.isText).length;
    const notFoundCount = results.filter(r => !r.found && !r.isText && !r.isRestoration).length;
    const problemResults = results.filter(r => r.category === 'warning' || r.category === 'notallowed');
    
    logSection('СТАТИСТИКА АНАЛИЗА');
    log(`📊 Всего позиций: ${results.length}`);
    log(`📊 Найдено в БД: ${foundCount}`);
    log(`📊 Не найдено: ${notFoundCount}`);
    log(`📊 Текстовые строки: ${textLines}`);
    log(`📊 Пропущено некорректных кодов: ${skippedInvalidCodes}`);
    log(`📊 Коэффициенты: совпало ${coefficientMatches}, не совпало ${coefficientMismatches}`);
    log(`📊 Предупреждений: ${statusCounts.warning}`);
    log(`📊 Запрещено: ${statusCounts.notAllowed}`);
    
    // ==================== СОХРАНЕНИЕ В БД ====================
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
    
    // ==================== ВОЗВРАТ РЕЗУЛЬТАТА ====================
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
            requiredButMissing: coefficientRequiredButMissing
        },
        statusCounts: {
            available: statusCounts.available,
            warning: results.filter(r => r.category === 'warning').length,
            notAllowed: results.filter(r => r.category === 'notallowed').length,
            text: textLines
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
        checkMode: 'universal_auto_detect',
        detectedColumns: {
            positionCol: positionCol + 1,
            codeCol: codeCol + 1,
            coeffCol: coeffCol + 1,
            amountCol: amountCol + 1,
            startRow: startRow + 1,
            headerRows: headerRows.map(r => r + 1)
        }
    };
}

module.exports = { performAnalysis, setGlobalMaps, fixFilename };