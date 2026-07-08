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
        // ⭐ НОВАЯ ЛОГИКА ФОРМИРОВАНИЯ СТАТУСА

// 1. Если реставрация — сразу блокируем
if (found?.matchType === 'restoration') {
    // статус уже установлен в evaluateCoefficientAnalysis
} 
// 2. Если код запрещён в БД
else if (found?.status === 'Нельзя применять') {
    // статус уже установлен в evaluateCoefficientAnalysis
}
// 3. Если коэффициентная проверка НЕ ПРОЙДЕНА
else if (!analysis.coefficientPassed) {
    // Статус уже "Обратите внимание" из evaluateCoefficientAnalysis
}
// 4. Если всё хорошо
else {
    // Проверяем, не заблокирован ли код триггером (это отдельная логика)
    // Если триггер не блокирует — статус "Доступен"
}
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

module.exports = { performAnalysis, setGlobalMaps, fixFilename };