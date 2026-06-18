// shareds/ks2-parser.js - РАСШИРЕННАЯ ВЕРСИЯ
// СУММА ПОЗИЦИИ БЕРЁТСЯ ИЗ КОЛОНКИ K: СУММИРУЕМ ЗНАЧЕНИЯ В СТРОКЕ ШИФРА И ВО ВСЕХ СТРОКАХ-ДЕТАЛЯХ
// ДОБАВЛЕНА ПОДДЕРЖКА:
// 1. Текстовых позиций (цена поставщика)
// 2. Расширенного поиска коэффициентов
// 3. Улучшенного определения шифров

const XLSX = require('xlsx');
const iconv = require('iconv-lite');

// Флаг для подробного логирования
const VERBOSE = false;

function log(...args) {
    if (VERBOSE) {
        console.log(...args);
    }
}

// ==================== БАЗОВЫЕ УТИЛИТЫ ====================

function parseNumber(value) {
    if (value === null || value === undefined || value === '') return 0;
    if (typeof value === 'number') {
        if (value > 0.01 && value < 100 && value !== Math.floor(value)) {
            return Math.round(value * 100) / 100;
        }
        return value;
    }
    let str = String(value).trim();
    if (str === '') return 0;
    str = str.replace(/\s/g, '').replace(',', '.');
    const match = str.match(/-?\d+(?:\.\d+)?/);
    if (match) {
        let num = parseFloat(match[0]);
        if (isNaN(num)) return 0;
        if (num > 0.01 && num < 100 && num !== Math.floor(num)) {
            num = Math.round(num * 100) / 100;
        }
        return num;
    }
    return 0;
}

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
    } 
    else if (str.includes(',')) {
        const parts = str.split(',');
        if (parts.length === 2 && parts[1].length === 3 && /^\d+$/.test(parts[1]) && /^\d+$/.test(parts[0])) {
            result = str.replace(',', '');
        } else {
            result = str.replace(',', '.');
        }
    }
    else if (str.includes('.')) {
        result = str;
    }
    else {
        result = str;
    }
    
    const cleaned = result.replace(/[^\d.\-]/g, '');
    let num = parseFloat(cleaned);
    
    if (isNaN(num)) return null;
    
    if (num > 0.01 && num < 100 && num !== Math.floor(num)) {
        const normalized = Math.round(num * 100) / 100;
        return normalized;
    }
    
    return num;
}

// ==================== РАСШИРЕННОЕ ИЗВЛЕЧЕНИЕ КОДА (ЦЕНА ПОСТАВЩИКА) ====================

const STOP_WORDS = [
    'цена поставщика', 'поставщик', 'приложение', 'письмо', 'разъяснение',
    'минстрой', 'поправка', 'примечание', 'сноска', 'цена поставщака',
    'прайс лист', 'прайс-лист', 'счет', 'http', 'https', 'www.'
];

function containsStopWords(str) {
    const lowerStr = str.toLowerCase();
    for (const word of STOP_WORDS) {
        if (lowerStr.includes(word)) {
            return true;
        }
    }
    return false;
}

/**
 * РАСШИРЕННОЕ ИЗВЛЕЧЕНИЕ КОДА
 * Поддерживает:
 * 1. Полные шифры (1.49-9201-1-3/1)
 * 2. Короткие шифры (1.49-9201-1)
 * 3. Определение текстовых позиций (цена поставщика)
 */
function extractCodeFromString(str) {
    if (!str || typeof str !== 'string') {
        return { code: null, comment: '', isTextPosition: false };
    }
    
    const trimmed = str.trim();
    if (trimmed === '') {
        return { code: null, comment: '', isTextPosition: false };
    }
    
    const lowerTrimmed = trimmed.toLowerCase();
    
    // ШАГ 1: Проверка на явные текстовые маркеры
    for (const marker of STOP_WORDS) {
        if (lowerTrimmed.includes(marker)) {
            log(`  📝 Текстовая позиция (маркер): ${trimmed.substring(0, 50)}`);
            return { code: null, comment: trimmed, isTextPosition: true };
        }
    }
    
    // ШАГ 2: Убираем префикс (ГЭСН, ФЕР, ТЕР, ...)
    const prefixMatch = trimmed.match(/^(?:ГЭСН|ФЕР|ТЕР|СН|МТСН|ТСН|МРР|ГСН)?\s*/i);
    const afterPrefix = prefixMatch ? trimmed.substring(prefixMatch[0].length) : trimmed;
    
    // ШАГ 3: Паттерны шифров (строгие форматы)
    const codePatterns = [
        /^(\d{1,2}\.\d{1,2}-\d{1,4}-\d{1,4}-\d{1,4}\/\d{1,2})/, // полный с /
        /^(\d{1,2}\.\d{1,2}-\d{1,4}-\d{1,4}-\d{1,4})/,        // полный без /
        /^(\d{1,2}\.\d{1,2}-\d{1,4}-\d{1,4})/,                 // короткий
        /^(\d{1,2}\.\d{1,2}-\d{1,4})/                          // минимальный
    ];
    
    for (const pattern of codePatterns) {
        const match = afterPrefix.match(pattern);
        if (match) {
            const code = match[1];
            const comment = afterPrefix.substring(match[0].length).trim();
            
            log(`  ✓ Найден шифр: ${code}`);
            if (comment) {
                log(`    Комментарий: ${comment.substring(0, 50)}`);
            }
            
            return {
                code: code,
                comment: comment,
                isTextPosition: false
            };
        }
    }
    
    // ШАГ 4: Не подходит под паттерн шифра → текстовая позиция
    log(`  📝 Текстовая позиция (не шифр): ${trimmed.substring(0, 50)}`);
    return {
        code: null,
        comment: trimmed,
        isTextPosition: true
    };
}

// ==================== РАСШИРЕННЫЙ ПОИСК КОЭФФИЦИЕНТА ====================

/**
 * Поиск коэффициента в строке и следующих строках
 * Аналогично логике из estimate-parser
 */
function findCoefficientForRow(data, rowIndex, coeffCol, maxLinesDown = 3) {
    log(`  🔍 Поиск коэффициента для строки ${rowIndex + 1}, колонка ${coeffCol + 1}`);
    
    for (let offset = 0; offset <= maxLinesDown; offset++) {
        const checkRowIdx = rowIndex + offset;
        
        if (checkRowIdx >= data.length) {
            log(`    Достигнут конец файла на offset ${offset}`);
            break;
        }
        
        const checkRow = data[checkRowIdx];
        if (!checkRow || checkRow.length === 0) {
            log(`    Строка ${checkRowIdx + 1} пуста, пропускаем`);
            continue;
        }
        
        // Для offset > 0 проверяем, не началась ли новая позиция
        if (offset > 0) {
            const checkCodeCell = checkRow[2] ? String(checkRow[2]).trim() : '';
            if (checkCodeCell !== '') {
                const checkExtracted = extractCodeFromString(checkCodeCell);
                if (checkExtracted.code && checkExtracted.code !== '') {
                    log(`    Найдена новая позиция на offset ${offset}, прекращаем поиск`);
                    break;
                }
            }
        }
        
        const coeffCellRaw = checkRow[coeffCol];
        
        if (coeffCellRaw !== undefined && coeffCellRaw !== null && String(coeffCellRaw).trim() !== '') {
            // Очищаем от лишних символов
            let cleanValue = String(coeffCellRaw).trim();
            cleanValue = cleanValue.replace(/^[=*\s]+/, ''); // убираем =, *, пробелы в начале
            cleanValue = cleanValue.replace(/\s/g, '');
            
            const parsed = parseFloat(cleanValue.replace(',', '.'));
            
            // ✅ ИСПРАВЛЕНО: убрано ограничение < 100
            // Коэффициент — это любое положительное число, кроме 0 и 1
            if (!isNaN(parsed) && parsed !== 0 && parsed !== 1 && parsed > 0.01) {
                const rounded = Math.round(parsed * 100) / 100;
                log(`    ✓ Найден коэффициент на offset ${offset}: ${rounded} (исходный: ${coeffCellRaw})`);
                return {
                    value: rounded,
                    found: true,
                    offset: offset,
                    rawValue: coeffCellRaw
                };
            } else {
                log(`    Значение ${coeffCellRaw} не является валидным коэффициентом (parsed: ${parsed})`);
            }
        }
    }
    
    log(`    ✗ Коэффициент не найден`);
    return { value: null, found: false, offset: null };
}

/**
 * Проверка, является ли строка детальной (ЗП, ЭМ, МР, НР, СП)
 */
function isDetailRow(text) {
    if (!text) return false;
    const lowerText = text.toLowerCase().trim();
    const detailKeywords = ['зп', 'эм', 'мр', 'нр', 'сп', 'зтр', 'в т.ч.', 'в тч', 'зпм'];
    return detailKeywords.some(kw => lowerText === kw || lowerText.startsWith(kw + ' ') || lowerText.startsWith(kw));
}

/**
 * Фикс кодировки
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

/**
 * Основная функция парсинга КС-2
 * ДОБАВЛЕНО:
 * 1. Определение текстовых позиций (цена поставщика)
 * 2. Расширенный поиск коэффициентов
 * 3. Улучшенное извлечение шифров
 */
function parseKS2(fileBuffer, fileName = '') {
    fileName = fixFilename(fileName);
    
    console.log(`\n📄 Начинаем парсинг КС-2: ${fileName}`);
    
    try {
        const workbook = XLSX.read(fileBuffer, { type: 'buffer', cellDates: true });
        const sheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[sheetName];
        const data = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
        
        console.log(`📊 Лист: ${sheetName}, строк: ${data.length}`);
        
        // Определяем колонки
        const codeCol = 2;           // C - шифр
        const positionCol1 = 0;      // A - № п/п
        const positionCol2 = 1;      // B - поз. по смете
        const nameCol = 3;           // D - наименование
        const unitCol = 4;           // E - ед.изм.
        const quantityCol = 5;       // F - количество
        const coeffCol = 8;          // I - коэффициент (колонка 9 в Excel)
        const totalCol = 10;         // K - сумма
        
        console.log(`📌 Колонки: код=${codeCol+1}, коэфф=${coeffCol+1}, сумма=${totalCol+1}`);
        
        // ==================== СБОР ПОЗИЦИЙ ====================
        const positions = [];
        let i = 0;
        let positionCounter = 1;
        let totalAmount = 0;
        let textPositionsCount = 0;
        let skippedCount = 0;
        
        while (i < data.length) {
            const row = data[i];
            if (!row) { i++; continue; }
            
            // Получаем шифр
            const codeCell = row[codeCol] ? String(row[codeCol]).trim() : '';
            if (!codeCell) { i++; skippedCount++; continue; }
            
            // Расширенное извлечение кода
            const { code, comment, isTextPosition } = extractCodeFromString(codeCell);
            
            // Пропускаем строки-заголовки
            const codeLower = codeCell.toLowerCase();
            if (codeLower.includes('шифр') || codeLower.includes('расценки') || 
                codeLower.includes('итого') || codeLower.includes('раздел') ||
                codeLower.includes('подраздел')) {
                log(`  Пропускаем заголовок: ${codeCell.substring(0, 30)}`);
                i++;
                continue;
            }
            
            // Проверяем на конец документа
            const firstCell = String(row[0] || '').toLowerCase();
            if (firstCell.includes('составил') || firstCell.includes('проверил') ||
                firstCell.includes('начальник') || firstCell.includes('главный инженер')) {
                console.log(`  📍 Достигнут конец документа`);
                break;
            }
            
            // Если код не найден и это текстовая позиция - обрабатываем как цену поставщика
            if (!code && isTextPosition) {
                textPositionsCount++;
                console.log(`\n📝 [${positionCounter}] ТЕКСТОВАЯ ПОЗИЦИЯ (цена поставщика):`);
                console.log(`    Шифр/текст: ${codeCell.substring(0, 80)}`);
                if (comment) console.log(`    Комментарий: ${comment.substring(0, 80)}`);
            }
            
            // Номера позиций
            const ks2Position = row[positionCol1] ? String(row[positionCol1]).trim() : String(positionCounter);
            const estimatePosition = row[positionCol2] ? String(row[positionCol2]).trim() : '';
            
            // Основные данные
            const name = row[nameCol] ? String(row[nameCol]).trim() : '';
            const unit = row[unitCol] ? String(row[unitCol]).trim() : '';
            const quantity = parseNumber(row[quantityCol]);
            
            // РАСШИРЕННЫЙ ПОИСК КОЭФФИЦИЕНТА
            const coefficientResult = findCoefficientForRow(data, i, coeffCol, 3);
            const coefficient = coefficientResult.value;
            
            let positionTotal = parseNumber(row[totalCol]); // сумма в строке шифра (колонка K)
            
            console.log(`\n📌 [${positionCounter}] Позиция:`);
            console.log(`    Шифр: ${code || 'НЕТ (текстовая)'}`);
            console.log(`    Наименование: ${name.substring(0, 60)}`);
            console.log(`    Сумма по строке: ${positionTotal.toLocaleString('ru-RU')}`);
            if (coefficient) {
                console.log(`    Коэффициент: ${coefficient} (найден на +${coefficientResult.offset} строк)`);
            }
            
            // ==================== СБОР ДЕТАЛЕЙ ====================
            let details = [];
            let detailsTotal = 0;
            let detailSumLog = [];
            let j = i + 1;
            let detailCount = 0;
            
            while (j < data.length) {
                const nextRow = data[j];
                if (!nextRow) { j++; continue; }
                
                // Проверяем, не началась ли новая позиция
                const nextCodeCell = nextRow[codeCol] ? String(nextRow[codeCol]).trim() : '';
                const nextExtracted = extractCodeFromString(nextCodeCell);
                
                // Если нашли новый код - выходим
                if (nextExtracted.code && nextExtracted.code !== code) {
                    log(`    Найдена новая позиция на строке ${j+1}, заканчиваем сбор деталей`);
                    break;
                }
                
                // Получаем текст из колонки наименования
                const detailName = nextRow[nameCol] ? String(nextRow[nameCol]).trim() : '';
                if (detailName === '') { j++; continue; }
                
                // Проверяем, является ли строка детальной
                if (isDetailRow(detailName)) {
                    detailCount++;
                    // Сумма детали ТОЛЬКО из колонки K
                    let detailTotal = parseNumber(nextRow[totalCol]);
                    
                    if (detailTotal > 0) {
                        detailsTotal += detailTotal;
                        detailSumLog.push(`${detailName}=${detailTotal}`);
                        
                        details.push({
                            type: detailName,
                            amount: detailTotal,
                            quantity: parseNumber(nextRow[quantityCol]),
                            unit: nextRow[unitCol] ? String(nextRow[unitCol]).trim() : '',
                            rowNumber: j + 1
                        });
                        
                        log(`      Деталь: ${detailName}, сумма=${detailTotal.toLocaleString('ru-RU')}`);
                    }
                }
                
                j++;
            }
            
            if (detailSumLog.length) {
                console.log(`    Сумма деталей: ${detailsTotal.toLocaleString('ru-RU')} (${detailSumLog.join(', ')})`);
            }
            
            // ИТОГОВАЯ СУММА ПОЗИЦИИ = сумма из строки шифра + суммы из всех деталей
            let total = positionTotal + detailsTotal;
            
            if (positionTotal === 0 && detailsTotal === 0) {
                console.log(`    ⚠️ ВНИМАНИЕ: нулевая сумма позиции!`);
            }
            
            totalAmount += total;
            console.log(`    💰 ИТОГО по позиции: ${total.toLocaleString('ru-RU')}`);
            
            // Вычисляем объём (для информации)
            let volume = '';
            if (quantity > 0 && unit) {
                const unitMatch = unit.match(/(\d+(?:[.,]\d+)?)/);
                if (unitMatch) {
                    const unitValue = parseFloat(unitMatch[1].replace(',', '.'));
                    if (unitValue > 0 && unitValue !== 1) {
                        const vol = quantity * unitValue;
                        const unitName = unit.replace(/\d+(?:[.,]\d+)?\s*/, '');
                        volume = `${vol.toLocaleString('ru-RU', { minimumFractionDigits: 0, maximumFractionDigits: 3 })} ${unitName}`;
                    } else {
                        volume = `${quantity.toLocaleString('ru-RU', { minimumFractionDigits: 0, maximumFractionDigits: 3 })} ${unit}`;
                    }
                } else {
                    volume = `${quantity.toLocaleString('ru-RU', { minimumFractionDigits: 0, maximumFractionDigits: 3 })} ${unit}`;
                }
            }
            
            positions.push({
                position: positionCounter++,
                ks2_position_number: ks2Position,
                estimate_position_number: estimatePosition,
                code: code || codeCell, // если код не найден, сохраняем исходную строку
                extractedCode: code,    // извлеченный код или null
                name: name,
                unit: unit,
                quantity: quantity,
                volume: volume,
                coefficient: coefficient,
                coefficientInfo: coefficientResult.found ? {
                    value: coefficient,
                    offset: coefficientResult.offset,
                    rawValue: coefficientResult.rawValue
                } : null,
                total: total,
                positionTotal: positionTotal,
                detailsTotal: detailsTotal,
                details: details,
                isTextPosition: isTextPosition || (!code && codeCell.length > 0), // помечаем текстовые позиции
                comment: comment, // сохраняем комментарий после шифра
                row_number: i + 1
            });
            
            i = j;
        }
        
        // ==================== ИТОГИ ====================
        console.log(`\n${'='.repeat(60)}`);
        console.log(`📊 ИТОГИ ПАРСИНГА КС-2:`);
        console.log(`   Всего позиций: ${positions.length}`);
        console.log(`   Текстовых позиций (цена поставщика): ${textPositionsCount}`);
        console.log(`   Пропущено строк: ${skippedCount}`);
        console.log(`   Общая сумма: ${totalAmount.toLocaleString('ru-RU')}`);
        console.log(`${'='.repeat(60)}\n`);
        
        return {
            success: positions.length > 0,
            fileName: fileName,
            sheetName: sheetName,
            totalItems: positions.length,
            totalAmount: totalAmount,
            totalAmountFormatted: totalAmount.toLocaleString('ru-RU'),
            textPositionsCount: textPositionsCount,
            items: positions,
            detectedColumns: {
                ks2Position: positionCol1 + 1,
                estimatePosition: positionCol2 + 1,
                code: codeCol + 1,
                name: nameCol + 1,
                unit: unitCol + 1,
                quantity: quantityCol + 1,
                coefficient: coeffCol + 1,
                total: totalCol + 1
            }
        };
        
    } catch (error) {
        console.error(`❌ Ошибка парсинга КС-2:`, error);
        return {
            success: false,
            error: error.message,
            fileName: fileName,
            items: [],
            totalAmount: 0,
            totalItems: 0,
            textPositionsCount: 0
        };
    }
}

module.exports = { 
    parseKS2, 
    extractCodeFromString, 
    parseNumber, 
    parseNumberWithComma,
    findCoefficientForRow,
    fixFilename 
};