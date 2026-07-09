// shareds/estimate-parser.js
// ЕДИНЫЙ ПАРСЕР СМЕТ (ВЕРСИЯ С ПОДРОБНЫМ ЛОГИРОВАНИЕМ КОЭФФИЦИЕНТОВ, ПОЗИЦИЙ, СУММ И ШИФРОВ)

const XLSX = require('xlsx');
const fs = require('fs');

// ==================== НАСТРОЙКА ЛОГИРОВАНИЯ ====================
const LOG_ENABLED = true;
const LOG_FILE = './parser-debug.log';

function log(message, data = null) {
    if (!LOG_ENABLED) return;
    
    const timestamp = new Date().toISOString();
    let logMessage = `[${timestamp}] ${message}`;
    
    if (data !== null) {
        if (typeof data === 'object') {
            logMessage += '\n' + JSON.stringify(data, null, 2);
        } else {
            logMessage += ' ' + data;
        }
    }
    
    console.log(logMessage);
    
    // Запись в файл
    try {
        fs.appendFileSync(LOG_FILE, logMessage + '\n');
    } catch (e) {
        // Игнорируем ошибки записи в файл
    }
}

function logSection(title) {
    log('='.repeat(80));
    log(`🔍 ${title}`);
    log('='.repeat(80));
}

function logTable(data, columns) {
    if (!data || data.length === 0) return;
    
    // Определяем ширину колонок
    const colWidths = {};
    columns.forEach(col => {
        colWidths[col] = Math.max(col.length, ...data.map(row => String(row[col] || '').length));
    });
    
    // Заголовок
    let header = columns.map(col => col.padEnd(colWidths[col])).join(' | ');
    log('─'.repeat(header.length + (columns.length - 1) * 3));
    log(header);
    log('─'.repeat(header.length + (columns.length - 1) * 3));
    
    // Данные
    data.forEach(row => {
        const line = columns.map(col => String(row[col] || '').padEnd(colWidths[col])).join(' | ');
        log(line);
    });
    log('─'.repeat(header.length + (columns.length - 1) * 3));
}

// ==================== КОНФИГУРАЦИЯ ====================
const PARSER_CONFIG = {
    columnKeywords: {
        position: ['№', 'п/п', 'пп', 'номер', 'поз', 'pos', 'num'],
        code: ['шифр', 'расценки', 'код', 'ресурс', 'норматив', 'code'],
        name: ['наименование', 'работ', 'затрат', 'name'],
        unit: ['единица', 'измерения', 'ед.изм', 'unit'],
        quantity: ['кол-во', 'количество', 'quantity', 'объем'],
        price: ['цена', 'стоимость', 'price', 'расценка'],
        coefficient: ['поправоч', 'коэф', 'зимн', 'удорож', 'пересчет', 'k', 'коэффициент', 'coeff'],
        amount: ['всего', 'итого', 'сумма', 'затрат', 'amount', 'total']
    },
    universal: {
        name: 'Универсальный',
        headerKeywords: [
            '№', 'п/п', 'пп', 'шифр', 'расценки', 'код', 'ресурс',
            'наименование', 'работ', 'затрат', 'ед', 'изм', 'единица',
            'кол-во', 'количество', 'цена', 'стоимость', 'поправоч',
            'коэф', 'коэффициент', 'зимн', 'удорож', 'пересчет',
            'пересчёт', 'всего', 'итого', 'затрат'
        ],
        searchCoefficientLines: 7
    },
    defect: {
        name: 'Дефектный акт',
        coefficientColumns: [17, 18, 20, 22],
        headerRow: 18,
        startRow: 21,
        totalKeywords: ['всего', 'итого', 'итог', 'ндс', 'всего по смете', 'всего с ндс']
    }
};
// ==================== РАСШИРЕННАЯ КОНФИГУРАЦИЯ КОЛОНОК ====================
const COLUMN_DEFINITIONS = {
    position: {
        priority: 3,
        exact: ['№ п/п', '№№ п/п', 'Поз.', '№', 'п/п', 'Позиция'],
        patterns: [
            /^№\s*п\/п/i,
            /^поз/i,
            /^№$/i
        ],
        fallback: 0
    },
    
    code: {
        priority: 5,
        exact: [
            'Шифр', 
            'Шифр расценки', 
            'Код', 
            'Норматив', 
            'Обоснование', 
            'Шифр расценки и коды ресурсов'
        ],
        patterns: [
            /шифр/i,
            /код/i,
            /норматив/i,
            /обоснование/i,
            /расценк/i
        ],
        fallback: 1
    },
    
    name: {
        priority: 4,
        exact: [
            'Наименование', 
            'Наименование работ', 
            'Наименование работ и затрат', 
            'Работы',
            'Наименование работ и затрат'
        ],
        patterns: [
            /наименование/i,
            /работ/i,
            /затрат/i,
            /описание/i
        ],
        fallback: 2
    },
    
    unit: {
        priority: 4,
        exact: ['Ед. изм.', 'Единица измерения', 'Единица'],
        patterns: [
            /ед\.?\s*изм/i,
            /единиц/i,
            /измерени/i
        ],
        fallback: 3
    },
    
    quantity: {
        priority: 4,
        exact: ['Кол-во', 'Количество', 'Объем', 'Кол-во единиц'],
        patterns: [
            /кол-во/i,
            /количество/i,
            /объём/i,
            /объем/i
        ],
        fallback: 4
    },
    
    price: {
        priority: 4,
        exact: ['Цена', 'Цена за ед.', 'Стоимость ед.', 'Расценка', 'Цена на ед. изм. руб.'],
        patterns: [
            /цена/i,
            /стоим/i,
            /расценк/i
        ],
        fallback: 5
    },
    
    coefficient: {
        priority: 6,
        exact: [
            'Поправочные коэффициенты',
            'Попра-вочные коэфф.',
            'Коэффициент',
            'Коэф.',
            'Поправка',
            'Коэфф.',
            'Поправоч. коэфф.'
        ],
        patterns: [
            /поправочн/i,
            /коэфф/i,
            /коэф\./i,
            /поправк/i,
            /зимн/i,
            /удорож/i,
            /пересчет/i,
            /пересчёт/i
        ],
        fallback: 6,
        searchNames: [
            'поправочные коэффициенты',
            'коэффициент',
            'коэфф.'
        ]
    },
    
    amount: {
        priority: 5,
        exact: [
            'ВСЕГО затрат, руб.',
            'Итого',
            'Всего',
            'Сумма',
            'Затраты',
            'Всего затрат'
        ],
        patterns: [
            /всего/i,
            /итого/i,
            /сумма/i,
            /затрат/i,
            /всего\s+затрат/i
        ],
        fallback: 9
    }
};

// ==================== ФУНКЦИИ ПОИСКА КОЛОНОК ====================

/**
 * УНИВЕРСАЛЬНАЯ ФУНКЦИЯ ПОИСКА КОЛОНОК
 * Находит колонку по точному совпадению, затем по паттерну
 */
function detectColumn(data, columnDef, headerRows) {
    const { exact, patterns, fallback, priority } = columnDef;
    
    log(`[detectColumn] Поиск колонки с приоритетом ${priority}...`);
    
    // ШАГ 1: Ищем по ТОЧНОМУ совпадению в заголовках
    for (const rowIdx of headerRows) {
        const row = data[rowIdx];
        if (!row) continue;
        
        for (let col = 0; col < Math.min(row.length, 20); col++) {
            const cell = String(row[col] || '').trim();
            
            // Проверяем точные совпадения
            for (const exactName of exact) {
                if (cell === exactName || cell === exactName.toUpperCase()) {
                    log(`✅ Найдено ТОЧНОЕ совпадение: колонка ${col+1} (${String.fromCharCode(65+col)}) = "${cell}"`);
                    return col;
                }
            }
        }
    }
    
    // ШАГ 2: Ищем по ПАТТЕРНАМ в заголовках
    for (const rowIdx of headerRows) {
        const row = data[rowIdx];
        if (!row) continue;
        
        for (let col = 0; col < Math.min(row.length, 20); col++) {
            const cell = String(row[col] || '').trim();
            
            for (const pattern of patterns) {
                if (pattern.test(cell)) {
                    log(`✅ Найдено по ПАТТЕРНУ: колонка ${col+1} (${String.fromCharCode(65+col)}) = "${cell}"`);
                    return col;
                }
            }
        }
    }
    
    // ШАГ 3: Если не нашли в заголовках - ищем по содержимому
    // (только для важных колонок с высоким приоритетом)
    if (priority >= 5) {
        const foundCol = detectByContent(data, columnDef, headerRows);
        if (foundCol !== null) {
            return foundCol;
        }
    }
    
    // ШАГ 4: Возвращаем значение по умолчанию
    log(`⚠️ Колонка НЕ НАЙДЕНА → используется fallback: колонка ${fallback+1}`);
    return fallback;
}

/**
 * ПОИСК ПО СОДЕРЖИМОМУ
 */
function detectByContent(data, columnDef, headerRows) {
    const startRow = headerRows.length > 0 ? Math.max(...headerRows) + 1 : 25;
    
    // Для коэффициентов: ищем числа от 0.01 до 100, не равные 1
    if (columnDef === COLUMN_DEFINITIONS.coefficient) {
        let bestCol = null;
        let maxCount = 0;
        
        for (let col = 5; col < 12; col++) {
            let count = 0;
            let sampleValues = [];
            
            for (let i = startRow; i < Math.min(startRow + 50, data.length); i++) {
                const row = data[i];
                if (!row) continue;
                const val = parseNumberWithComma(row[col]);
                if (val !== null && val > 0.01 && val < 100 && val !== 1) {
                    count++;
                    if (sampleValues.length < 3) sampleValues.push(val);
                }
            }
            
            if (count > maxCount) {
                maxCount = count;
                bestCol = col;
            }
        }
        
        if (bestCol !== null && maxCount >= 3) {
            log(`✅ Найдена колонка коэффициентов по содержимому: ${bestCol+1} (найдено ${maxCount} значений)`);
            return bestCol;
        }
    }
    
    // Для сумм: ищем большие числа (> 1000)
    if (columnDef === COLUMN_DEFINITIONS.amount) {
        let bestCol = null;
        let maxSum = 0;
        
        for (let col = 8; col < 15; col++) {
            let sum = 0;
            let count = 0;
            
            for (let i = startRow; i < Math.min(startRow + 50, data.length); i++) {
                const row = data[i];
                if (!row) continue;
                const val = parseNumberWithComma(row[col]);
                if (val !== null && val > 1000) {
                    sum += val;
                    count++;
                }
            }
            
            if (sum > maxSum && count >= 3) {
                maxSum = sum;
                bestCol = col;
            }
        }
        
        if (bestCol !== null && maxSum > 10000) {
            log(`✅ Найдена колонка суммы по содержимому: ${bestCol+1} (сумма: ${maxSum.toFixed(2)})`);
            return bestCol;
        }
    }
    
    return null;
}

/**
 * ОПРЕДЕЛЯЕТ ВСЕ КОЛОНКИ
 */
function detectAllColumns(data) {
    logSection('ОПРЕДЕЛЕНИЕ ВСЕХ КОЛОНОК');
    
    // Находим строки заголовков
    const headerRows = findHeaderRows(data);
    
    if (headerRows.length === 0) {
        log('⚠️ Строки заголовков не найдены! Используем значения по умолчанию');
        return {
            columns: {
                position: 0,
                code: 1,
                name: 2,
                unit: 3,
                quantity: 4,
                price: 5,
                coefficient: 6,
                amount: 9
            },
            headerRows: [],
            startRow: 25
        };
    }
    
    const lastHeaderRow = Math.max(...headerRows);
    const startRow = findDataStartRow(data, headerRows);
    
    // Определяем каждую колонку
    const columns = {
        position: detectColumn(data, COLUMN_DEFINITIONS.position, headerRows),
        code: detectColumn(data, COLUMN_DEFINITIONS.code, headerRows),
        name: detectColumn(data, COLUMN_DEFINITIONS.name, headerRows),
        unit: detectColumn(data, COLUMN_DEFINITIONS.unit, headerRows),
        quantity: detectColumn(data, COLUMN_DEFINITIONS.quantity, headerRows),
        price: detectColumn(data, COLUMN_DEFINITIONS.price, headerRows),
        coefficient: detectColumn(data, COLUMN_DEFINITIONS.coefficient, headerRows),
        amount: detectColumn(data, COLUMN_DEFINITIONS.amount, headerRows)
    };
    
    // Логируем результат
    log('📊 ИТОГОВАЯ СТРУКТУРА КОЛОНОК:');
    const colInfo = [];
    for (const [name, index] of Object.entries(columns)) {
        const letter = String.fromCharCode(65 + index);
        colInfo.push({
            колонка: name,
            индекс: index + 1,
            буква: letter
        });
    }
    logTable(colInfo, ['колонка', 'индекс', 'буква']);
    
    return {
        columns,
        headerRows,
        startRow,
        lastHeaderRow
    };
}
// ==================== БАЗОВЫЕ УТИЛИТЫ ====================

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

function extractNumericValue(str) {
    if (!str) return 0;
    if (typeof str === 'number') return str;
    const match = String(str).match(/(\d+(?:[.,]\d+)?)/);
    if (match) {
        return parseFloat(match[1].replace(',', '.'));
    }
    return 0;
}

function extractUnit(str) {
    if (!str) return '';
    const strClean = String(str).trim();
    if (/^[а-яА-ЯёЁa-zA-Z][а-яА-ЯёЁa-zA-Z\/\.²³]*$/.test(strClean)) {
        return strClean.replace('2', '²').replace('3', '³');
    }
    const match = strClean.match(/\d+(?:[.,]\d+)?\s*([а-яА-ЯёЁa-zA-Z0-9\/\.²³]+)/);
    if (match && match[1]) {
        let unit = match[1].trim();
        unit = unit.replace('2', '²').replace('3', '³');
        return unit;
    }
    if (!/^[\d\s.,-]+$/.test(strClean) && strClean.length > 0) {
        return strClean;
    }
    return '';
}

function calculateVolume(quantity, unitStr) {
    const qty = parseNumber(quantity);
    const unitValue = extractNumericValue(unitStr);
    let result;
    if (unitValue > 0 && qty > 0) {
        result = qty * unitValue;
    } else {
        result = qty;
    }
    return result;
}

function formatVolume(volume, unitStr) {
    if (volume === 0) return '';
    const unit = extractUnit(unitStr);
    const formattedVolume = volume.toLocaleString('ru-RU', { 
        minimumFractionDigits: 0, 
        maximumFractionDigits: 3 
    });
    if (unit && unit.length > 0) {
        return `${formattedVolume} ${unit}`;
    }
    return formattedVolume;
}

function isMR(text) {
    if (!text) return false;
    const lowerText = text.toLowerCase().trim();
    if (lowerText === 'мр') return true;
    if (lowerText.startsWith('мр') || lowerText.startsWith('мр ')) return true;
    if (/\bмр\b/.test(lowerText)) return true;
    if (lowerText.includes('материал')) return true;
    return false;
}

// ==================== ИЗВЛЕЧЕНИЕ КОДА ====================

const STOP_WORDS = [
    'цена поставщика', 'поставщик', 'приложение', 'письмо', 'разъяснение',
    'минстрой', 'поправка', 'примечание', 'сноска', 'цена поставщака'
];

// Строки с порядковым номером, но НЕ «цена поставщика»
const SUPPLIER_PRICE_EXCLUSIONS = [
    'итого', 'всего', 'подытог', 'подытого', 'раздел', 'подраздел',
    'сметная стоимость', 'строительные работы', 'монтажные работы',
    'ндс', 'налог', 'зп', 'эм', 'мр', 'нр', 'сп', 'зтр',
    'трудозатраты', 'накладные расходы', 'сметная прибыль',
    'материальные ресурсы', 'машины и механизмы', 'фот',
    'шифр', 'расценки', 'наименование', 'ед.изм', 'п/п'
];

function isExcludedFromSupplierPrice(codeRaw = '', name = '') {
    const text = `${codeRaw || ''} ${name || ''}`.toLowerCase().trim();
    if (!text) return true;

    return SUPPLIER_PRICE_EXCLUSIONS.some(marker => text.includes(marker));
}

/**
 * Цена поставщика: есть порядковый номер, нет шифра, не служебная строка
 */
function isSupplierPricePosition({ codeRaw = '', name = '', positionNumber = '' } = {}) {
    if (!positionNumber || String(positionNumber).trim() === '') {
        return false;
    }

    if (isExcludedFromSupplierPrice(codeRaw, name)) {
        return false;
    }

    const extracted = extractCodeFromStrings(String(codeRaw || '').trim());
    if (extracted.code) {
        return false;
    }

    const trimmed = String(codeRaw || '').trim();
    if (!trimmed) {
        return false;
    }

    return true;
}

function containsStopWords(str) {
    const lowerStr = str.toLowerCase();
    for (const word of STOP_WORDS) {
        if (lowerStr.includes(word)) {
            return true;
        }
    }
    return false;
}

function extractCodeFromStrings(str) {
    if (!str || typeof str !== 'string') {
        log(`[extractCode] Входные данные невалидны: ${str}`);
        return { code: null, comment: str || '', isTextPosition: true };
    }
    
    const trimmed = str.trim();
    if (trimmed === '') {
        log(`[extractCode] Пустая строка`);
        return { code: null, comment: '', isTextPosition: false };
    }
    
    const lowerTrimmed = trimmed.toLowerCase();
    log(`[extractCode] Обработка: "${trimmed}"`);
    
    // ШАГ 0: Явные маркеры текстовой строки
    const textMarkers = [
        'цена поставщика', 'материал по цене поставщика',
        'стоимость материала по', 'прайс лист', 'прайс-лист',
        'цена поставщака', 'цена поставшика',
        'счет', 'http', 'https', 'www.',
    ];
    
    for (const marker of textMarkers) {
        if (lowerTrimmed.includes(marker)) {
            log(`[extractCode] ⚠️ Найден маркер текста: "${marker}" → isTextPosition=true`);
            return { code: null, comment: trimmed, isTextPosition: true };
        }
    }
    
    // ШАГ 1: Убираем префикс (ГЭСН, ФЕР, ТЕР, ...)
    const prefixMatch = trimmed.match(/^(?:ГЭСН|ФЕР|ТЕР|СН|МТСН|ТСН|МРР|ГСН)?\s*/i);
    const afterPrefix = prefixMatch ? trimmed.substring(prefixMatch[0].length) : trimmed;
    
    if (prefixMatch) {
        log(`[extractCode] Префикс удалён: "${prefixMatch[0]}" → осталось: "${afterPrefix}"`);
    }
    
    // ШАГ 2: ЕДИНЫЙ паттерн шифра
    const codePattern = /^(\d{1,2}\.\d{1,2}-\d{1,4}(?:-\d{1,4}){1,3}(?:\/\d{1,2})?)/;
    
    const match = afterPrefix.match(codePattern);
    
    if (match) {
        const code = match[1];
        const comment = afterPrefix.substring(match[0].length).trim();
        log(`[extractCode] ✅ НАЙДЕН ШИФР: "${code}", комментарий: "${comment}"`);
        
        return {
            code: code,
            comment: comment,
            isTextPosition: false
        };
    }
    
    // ШАГ 3: Не шифр → текстовая строка
    log(`[extractCode] ❌ ШИФР НЕ НАЙДЕН → isTextPosition=true`);
    return {
        code: null,
        comment: trimmed,
        isTextPosition: true
    };
}

// ==================== ФУНКЦИИ ПОИСКА ЗАГОЛОВКОВ И КОЛОНОК ====================

function findHeaderRows(data) {
    logSection('ПОИСК СТРОК ЗАГОЛОВКОВ');
    
    const headerRows = [];
    const allKeywords = [
        '№', 'п/п', 'шифр', 'расценки', 'код', 'ресурс',
        'наименование', 'работ', 'затрат', 'ед', 'изм', 'единица',
        'кол-во', 'количество', 'цена', 'стоимость', 'поправоч',
        'коэф', 'коэффициент', 'зимн', 'удорож', 'пересчет',
        'всего', 'итого'
    ];
    
    // Ищем строки, где есть несколько ключевых слов
    for (let i = 0; i < Math.min(50, data.length); i++) {
        const row = data[i];
        if (!row) continue;
        
        let matchCount = 0;
        const matchedKeywords = [];
        
        // Проверяем первые 10 колонок
        for (let col = 0; col < Math.min(row.length, 10); col++) {
            const cell = String(row[col] || '').toLowerCase().trim();
            
            // Пропускаем пустые ячейки
            if (cell === '') continue;
            
            for (const kw of allKeywords) {
                if (cell.includes(kw)) {
                    matchCount++;
                    if (!matchedKeywords.includes(kw)) matchedKeywords.push(kw);
                    break;
                }
            }
        }
        
        // Если нашли 3+ ключевых слова - это строка заголовка
        if (matchCount >= 3) {
            headerRows.push(i);
            log(`Строка ${i+1}: найдено ${matchCount} ключевых слов: ${matchedKeywords.join(', ')}`);
        }
    }
    
    if (headerRows.length === 0) {
        log('⚠️ Строки заголовков НЕ НАЙДЕНЫ!');
    } else {
        log(`✅ Найдено ${headerRows.length} строк заголовков: ${headerRows.map(r => r+1).join(', ')}`);
    }
    
    return headerRows;
}

function detectColumnsFromMultiRowHeader(data, headerRows) {
    logSection('ОПРЕДЕЛЕНИЕ КОЛОНОК ИЗ ЗАГОЛОВКОВ');
    
    const columns = { position: -1, code: -1, coefficient: -1, amount: -1 };
    const keywords = PARSER_CONFIG.columnKeywords;
    const headerCells = [];
    
    log(`Анализ ${headerRows.length} строк заголовков...`);
    
    // Объединяем все строки заголовков
    for (const rowIdx of headerRows) {
        const row = data[rowIdx];
        if (!row) continue;
        
        for (let colIdx = 0; colIdx < row.length; colIdx++) {
            const cell = String(row[colIdx] || '').toLowerCase();
            if (!headerCells[colIdx]) headerCells[colIdx] = '';
            headerCells[colIdx] += ' ' + cell;
        }
    }
    
    // ===== 1. СНАЧАЛА ТОЧНОЕ СОВПАДЕНИЕ ДЛЯ КОЭФФИЦИЕНТОВ =====
    const exactCoeffPhrases = ['поправочные коэффициенты', 'поправочн'];
    for (let col = 0; col < headerCells.length; col++) {
        const cell = headerCells[col] || '';
        if (exactCoeffPhrases.some(phrase => cell.includes(phrase))) {
            columns.coefficient = col;
            log(`📊 Колонка коэффициентов (точное совпадение): ${col+1} (${String.fromCharCode(65+col)}) - "${cell.trim()}"`);
            break;
        }
    }
    
    // ===== 2. ЕСЛИ НЕ НАШЛИ, ИЩЕМ ПО КЛЮЧЕВЫМ СЛОВАМ =====
    if (columns.coefficient === -1) {
        for (let col = 0; col < headerCells.length; col++) {
            const cell = headerCells[col] || '';
            if (keywords.coefficient.some(kw => cell.includes(kw))) {
                columns.coefficient = col;
                log(`📊 Колонка коэффициентов (по ключевым словам): ${col+1} (${String.fromCharCode(65+col)}) - "${cell.trim()}"`);
                break;
            }
        }
    }
    
    // ===== 3. ПОЗИЦИЯ =====
    for (let col = 0; col < headerCells.length; col++) {
        const cell = headerCells[col] || '';
        if (columns.position === -1 && keywords.position.some(kw => cell.includes(kw))) {
            columns.position = col;
            log(`📌 Колонка позиции: ${col+1} (${String.fromCharCode(65+col)}) - "${cell.trim()}"`);
        }
    }
    
    // ===== 4. ШИФР =====
    for (let col = 0; col < headerCells.length; col++) {
        const cell = headerCells[col] || '';
        if (columns.code === -1 && keywords.code.some(kw => cell.includes(kw))) {
            columns.code = col;
            log(`🔑 Колонка шифра: ${col+1} (${String.fromCharCode(65+col)}) - "${cell.trim()}"`);
        }
    }
    
    // ===== 5. СУММА (если не нашли по заголовкам, позже определим по содержимому) =====
    // Пока оставляем -1, затем вызовем detectAmountColumnUniversal
    
    return columns;
}

function detectAmountColumnUniversal(data, headerRows) {
    logSection('ПОИСК КОЛОНКИ СУММ ПО СОДЕРЖИМОМУ');
    
    let foundCol = null;
    
    // Сначала ищем по заголовкам
    for (const headerRowIdx of headerRows) {
        const headerRow = data[headerRowIdx];
        if (!headerRow) continue;
        
        for (let col = 0; col < headerRow.length; col++) {
            const cell = String(headerRow[col] || '').toLowerCase();
            if (cell.includes('всего затрат') || cell === 'всего затрат, руб.' || 
                cell.includes('итого затрат') || cell.includes('всего затрат, руб') || 
                cell === 'всего' || cell === 'итого' || cell.includes('сумма')) {
                foundCol = col;
                log(`✅ Найдена колонка суммы по заголовку: ${col+1} (${String.fromCharCode(65+col)}) - "${cell}"`);
                return foundCol;
            }
        }
    }
    
    // Если не нашли по заголовкам, ищем по содержимому
    const startSearchRow = headerRows.length > 0 ? Math.max(...headerRows) + 1 : 27;
    log(`Поиск по содержимому начиная со строки ${startSearchRow+1}...`);
    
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
    
    // Логируем статистику по колонкам
    const statsData = [];
    for (let col = 5; col <= 12; col++) {
        const sum = columnSums[col] || 0;
        const count = columnCounts[col] || 0;
        if (count > 0) {
            statsData.push({
                колонка: String.fromCharCode(65+col),
                индекс: col,
                сумма: sum.toFixed(2),
                количество: count
            });
        }
    }
    
    if (statsData.length > 0) {
        logTable(statsData, ['колонка', 'индекс', 'сумма', 'количество']);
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
    
    log(`✅ Выбрана колонка суммы: ${bestCol+1} (${String.fromCharCode(65+bestCol)}) с суммой ${maxSum.toFixed(2)}`);
    return bestCol;
}

function findDataStartRow(data, headerRows) {
    logSection('ОПРЕДЕЛЕНИЕ СТРОКИ НАЧАЛА ДАННЫХ');
    
    if (!headerRows || headerRows.length === 0) {
        log('⚠️ Заголовки не найдены → старт со строки 27');
        return 27;
    }
    
    const lastHeaderRow = Math.max(...headerRows);
    log(`Последняя строка заголовка: ${lastHeaderRow+1}`);
    
    let startSearchRow = lastHeaderRow + 1;
    log(`Начало поиска со строки: ${startSearchRow+1}`);
    
    // Пропускаем пустые строки
    let emptySkipped = 0;
    while (startSearchRow < data.length) {
        const row = data[startSearchRow];
        if (!row || row.length === 0 || row.every(cell => !cell || String(cell).trim() === '')) {
            log(`Строка ${startSearchRow+1} пустая → пропускаем`);
            startSearchRow++;
            emptySkipped++;
            continue;
        }
        break;
    }
    
    if (emptySkipped > 0) {
        log(`Пропущено ${emptySkipped} пустых строк`);
    }
    
    // Ищем первую строку, которая содержит ШИФР (код расценки)
    log('Поиск первой строки с шифром...');
    for (let i = startSearchRow; i < Math.min(startSearchRow + 30, data.length); i++) {
        const row = data[i];
        if (!row) continue;
        
        for (let col = 1; col <= 4; col++) {
            const cell = row[col];
            if (!cell) continue;
            
            const cellStr = String(cell).trim();
            if (/^\d+\.\d+/.test(cellStr) || /^\d+-\d+/.test(cellStr)) {
                log(`✅ Найдена строка с шифром: ${i+1}, колонка ${col+1} (${String.fromCharCode(65+col)}): "${cellStr}"`);
                return i;
            }
        }
        
        const positionCell = row[0];
        if (positionCell && isPositionNumber(positionCell)) {
            log(`✅ Найдена строка с номером позиции: ${i+1}: "${positionCell}"`);
            return i;
        }
    }
    
    log(`⚠️ Данные не найдены → старт со строки ${startSearchRow+1}`);
    return startSearchRow;
}

function isPositionNumber(str) {
    if (!str && str !== 0) return false;
    const trimmed = String(str).trim();
    if (trimmed === '') return false;
    
    // Поддерживаем и точку, и запятую как разделитель
    // Например: 1, 1.1, 1,1, 1.11, 1,11, 1.1.1, 1,1,1
    const pattern = /^\d+([,.]\d+)*$/;
    const result = pattern.test(trimmed);
    const hasLetters = /[а-яА-Яa-zA-Z]/.test(trimmed);
    
    return result && !hasLetters;
}

function isPureText(str) {
    if (!str || typeof str !== 'string') return false;
    
    const trimmed = str.trim();
    if (trimmed === '') return false;
    
    const extracted = extractCodeFromStrings(trimmed);
    
    if (extracted.code) {
        return false;
    }
    
    return true;
}

// ==================== ПОИСК КОЭФФИЦИЕНТОВ ====================

function findCoefficientForPosition(data, rowIndex, coeffCol, maxSearchLines = 3) {
    const log = (msg) => { /* ... */ };
    
    // Проверяем текущую строку
    const currentRow = data[rowIndex];
    if (currentRow && currentRow[coeffCol] !== undefined && currentRow[coeffCol] !== null) {
        const rawValue = String(currentRow[coeffCol]).trim();
        if (rawValue !== '') {
            const result = extractCoefficient(rawValue);
            if (result.found) {
                return {
                    value: result.value,
                    found: true,
                    offset: 0,
                    rowIndex: rowIndex,
                    rawValue: rawValue,
                    originalValue: result.originalValue
                };
            }
        }
    }
    
    // Проверяем следующие строки
    for (let offset = 1; offset <= maxSearchLines; offset++) {
        const checkRowIdx = rowIndex + offset;
        if (checkRowIdx >= data.length) break;
        
        const checkRow = data[checkRowIdx];
        if (!checkRow || checkRow.length === 0) continue;
        
        // Проверяем, не началась ли новая позиция
        const checkCodeCell = checkRow[1] ? String(checkRow[1]).trim() : '';
        if (checkCodeCell !== '') {
            const checkExtracted = extractCodeFromStrings(checkCodeCell);
            if (checkExtracted.code || checkExtracted.isTextPosition) {
                break;
            }
        }
        
        if (checkRow[coeffCol] !== undefined && checkRow[coeffCol] !== null) {
            const rawValue = String(checkRow[coeffCol]).trim();
            if (rawValue !== '') {
                const result = extractCoefficient(rawValue);
                if (result.found) {
                    return {
                        value: result.value,
                        found: true,
                        offset: offset,
                        rowIndex: checkRowIdx,
                        rawValue: rawValue,
                        originalValue: result.originalValue
                    };
                }
            }
        }
    }
    
    return { value: null, found: false, offset: null, rowIndex: null, rawValue: null };
}

/**
 * УЛУЧШЕННАЯ ФУНКЦИЯ ИЗВЛЕЧЕНИЯ КОЭФФИЦИЕНТА
 * Обрабатывает:
 * - 1.15, 1,15
 * - =1.15, *1.15, ~1.15, >1.15, <1.15
 * - (1.15), (1,15)
 * - 1.15 руб., коэф 1.15
 * - 1.15%, 1.15/
 * - 1.15 , 1.15,
 * - 1.15)
 */
function extractCoefficient(raw) {
    if (!raw) return { found: false, value: null };
    
    let value = String(raw).trim();
    
    // ШАГ 1: Убираем пробелы
    value = value.replace(/\s/g, '');
    
    // ШАГ 2: Убираем ВСЕ символы в начале, кроме цифр, точки и запятой
    // Но сохраняем знак минуса для отрицательных
    const cleanedStart = value.replace(/^[^0-9\-.,]+/, '');
    if (cleanedStart !== value) {
        value = cleanedStart;
    }
    
    // ШАГ 3: Убираем ВСЕ символы в конце, кроме цифр, точки и запятой
    const cleanedEnd = value.replace(/[^0-9.,]+$/, '');
    if (cleanedEnd !== value) {
        value = cleanedEnd;
    }
    
    // ШАГ 4: Если остались скобки внутри, убираем и их
    value = value.replace(/[()\[\]{}]/g, '');
    
    // ШАГ 5: Если после очистки пусто — не коэффициент
    if (value === '') {
        return { found: false, value: null };
    }
    
    // ШАГ 6: Парсим число (заменяем запятую на точку)
    let numberStr = value.replace(',', '.');
    
    // Если после замены осталось несколько точек — оставляем только последнюю
    const parts = numberStr.split('.');
    if (parts.length > 2) {
        // Оставляем только последнюю точку
        numberStr = parts[0] + '.' + parts.slice(1).join('');
    }
    
    const parsed = parseFloat(numberStr);
    
    // ШАГ 7: Проверяем, что это валидный коэффициент
    // Коэффициент — это число > 0.01, не равное 0 и не равное 1
    if (!isNaN(parsed) && parsed !== 0 && parsed !== 1 && parsed > 0.01) {
        return {
            found: true,
            value: Math.round(parsed * 100) / 100,
            originalValue: raw
        };
    }
    
    return { found: false, value: null };
}
// Тестовые случаи
const testCases = [
    // ✅ Должны найтись
    '1.15',
    '1,15',
    '=1.15',
    '*1.15',
    '~1.15',
    '>1.15',
    '<1.15',
    '(1.15)',
    '(1,15)',
    '1.15 руб.',
    'коэф 1.15',
    '1.15%',
    '1.15/',
    '1.15,',
    '1.15)',
    '(1.15)',
    '[1.15]',
    '{1.15}',
    ' 1.15 ',
    '  1,15  ',
    '=  1.15',
    '~ 1,15',
    
    // ❌ Не должны найтись (не коэффициенты)
    '1',
    '0',
    '0.0',
    '1.0',
    'текст',
    '',
    null,
    undefined,
    '0.001', // слишком маленький
    '100.5', // слишком большой
];

testCases.forEach(test => {
    const result = extractCoefficient(test);
    console.log(`"${test}" → ${result.found ? `✅ ${result.value}` : '❌ не найден'}`);
});
// ==================== ПОИСК СУММ ====================

function findAmountForPosition(data, rowIndex, amountCol, maxSearchLines = 3) {
    log(`[findAmount] Поиск суммы для строки ${rowIndex+1}, колонка ${amountCol+1} (${String.fromCharCode(65+amountCol)})`);
    
    // Проверяем текущую строку
    const currentRow = data[rowIndex];
    if (currentRow && currentRow[amountCol] !== undefined && currentRow[amountCol] !== null) {
        const rawValue = String(currentRow[amountCol]).trim();
        if (rawValue !== '') {
            const parsed = parseNumberWithComma(rawValue);
            if (parsed !== null && parsed > 0) {
                log(`[findAmount] ✅ Найдена в текущей строке: ${parsed} (raw: "${rawValue}")`);
                return {
                    value: parsed,
                    found: true,
                    offset: 0,
                    rowIndex: rowIndex,
                    rawValue: rawValue
                };
            }
        }
    }
    
    // Проверяем следующие строки (детали)
    for (let offset = 1; offset <= maxSearchLines; offset++) {
        const checkRowIdx = rowIndex + offset;
        if (checkRowIdx >= data.length) break;
        
        const checkRow = data[checkRowIdx];
        if (!checkRow || checkRow.length === 0) continue;
        
        // Проверяем, не началась ли новая позиция
        const checkCodeCell = checkRow[1] ? String(checkRow[1]).trim() : '';
        if (checkCodeCell !== '') {
            const checkExtracted = extractCodeFromStrings(checkCodeCell);
            if (checkExtracted.code || checkExtracted.isTextPosition) {
                log(`[findAmount] Достигнут конец позиции на строке ${checkRowIdx+1}`);
                break;
            }
        }
        
        // Проверяем сумму
        if (checkRow[amountCol] !== undefined && checkRow[amountCol] !== null) {
            const rawValue = String(checkRow[amountCol]).trim();
            if (rawValue !== '') {
                const parsed = parseNumberWithComma(rawValue);
                if (parsed !== null && parsed > 0) {
                    log(`[findAmount] ✅ Найдена на ${offset} строк ниже: ${parsed} (raw: "${rawValue}")`);
                    return {
                        value: parsed,
                        found: true,
                        offset: offset,
                        rowIndex: checkRowIdx,
                        rawValue: rawValue
                    };
                }
            }
        }
    }
    
    log(`[findAmount] ❌ Сумма НЕ НАЙДЕНА`);
    return {
        value: null,
        found: false,
        offset: null,
        rowIndex: null,
        rawValue: null
    };
}

// ==================== ПОИСК ШИФРОВ ====================

function findCodeForPosition(data, rowIndex, codeCol) {
    log(`[findCode] Поиск шифра для строки ${rowIndex+1}, колонка ${codeCol+1} (${String.fromCharCode(65+codeCol)})`);
    
    const row = data[rowIndex];
    if (!row) {
        log(`[findCode] ❌ Строка не существует`);
        return { code: null, isTextPosition: false, rawValue: null };
    }
    
    const rawValue = row[codeCol] ? String(row[codeCol]).trim() : '';
    if (rawValue === '') {
        log(`[findCode] ❌ Пустая ячейка`);
        return { code: null, isTextPosition: false, rawValue: '' };
    }
    
    log(`[findCode] Обработка: "${rawValue}"`);
    const result = extractCodeFromStrings(rawValue);
    
    if (result.code) {
        log(`[findCode] ✅ Найден шифр: "${result.code}"`);
    } else if (result.isTextPosition) {
        log(`[findCode] 📝 Текстовая позиция: "${rawValue}"`);
    } else {
        log(`[findCode] ❌ Шифр не найден`);
    }
    
    return {
        code: result.code,
        isTextPosition: result.isTextPosition,
        comment: result.comment,
        rawValue: rawValue
    };
}

// ==================== ОСНОВНАЯ ФУНКЦИЯ ПАРСИНГА ====================

function parseFullEstimate(fileBuffer) {
    logSection('НАЧАЛО ПАРСИНГА СМЕТЫ');
    
    try {
        const workbook = XLSX.read(fileBuffer, { type: 'buffer', cellDates: true });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        const data = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
        
        log(`📄 Имя листа: ${workbook.SheetNames[0]}`);
        log(`📊 Всего строк: ${data.length}`);
        
        // Определяем структуру файла
        const headerRows = findHeaderRows(data);
        const startRow = findDataStartRow(data, headerRows);
        const columns = detectColumnsFromMultiRowHeader(data, headerRows);
        const amountCol = detectAmountColumnUniversal(data, headerRows);
        
        const codeCol = columns.code !== -1 ? columns.code : 1;      // B
        const nameCol = 2;                                            // C
        const unitCol = 3;                                           // D
        const quantityCol = 4;                                       // E
        const priceCol = 5;                                          // F
      let coeffCol = columns.coefficient;
if (coeffCol === -1) {
    coeffCol = detectCoefficientColumn(data, startRow);
    log(`📊 Колонка коэффициентов (по содержимому): ${coeffCol+1} (${String.fromCharCode(65+coeffCol)})`);
} else {
    log(`📊 Колонка коэффициентов (из заголовков): ${coeffCol+1} (${String.fromCharCode(65+coeffCol)})`);
} // G
        const positionCol = columns.position !== -1 ? columns.position : 0; // A
        
        logSection('ИТОГОВАЯ СТРУКТУРА КОЛОНОК');
        log(`📌 Позиция: колонка ${positionCol+1} (${String.fromCharCode(65+positionCol)})`);
        log(`🔑 Шифр: колонка ${codeCol+1} (${String.fromCharCode(65+codeCol)})`);
        log(`📊 Коэффициент: колонка ${coeffCol+1} (${String.fromCharCode(65+coeffCol)})`);
        log(`💰 Сумма: колонка ${amountCol+1} (${String.fromCharCode(65+amountCol)})`);
        log(`📝 Наименование: колонка ${nameCol+1} (${String.fromCharCode(65+nameCol)})`);
        log(`📦 Ед.изм: колонка ${unitCol+1} (${String.fromCharCode(65+unitCol)})`);
        log(`🔢 Количество: колонка ${quantityCol+1} (${String.fromCharCode(65+quantityCol)})`);
        log(`💲 Цена: колонка ${priceCol+1} (${String.fromCharCode(65+priceCol)})`);
        log(`▶️ Начало данных: строка ${startRow+1}`);
        
        // ==================== СБОР ПОЗИЦИЙ С ДЕТАЛЬНЫМ ЛОГИРОВАНИЕМ ====================
        logSection('СБОР ПОЗИЦИЙ');
        
        const positions = [];
        let i = startRow;
        let positionCounter = 0;
        let skippedZeroSum = 0;
        let coeffFoundCount = 0;
        let coeffNotFoundCount = 0;
        let amountFoundCount = 0;
        let amountNotFoundCount = 0;
        
        while (i < data.length) {
            const row = data[i];
            if (!row || row.length === 0) { 
                log(`Строка ${i+1}: пустая → пропускаем`);
                i++; 
                continue; 
            }
            
            const codeRaw = row[codeCol] ? String(row[codeCol]).trim() : '';
            const firstCell = row[0] ? String(row[0]).toLowerCase() : '';
            
            // Проверяем конец документа
            if (firstCell.includes('составил') || firstCell.includes('проверил') ||
                firstCell.includes('начальник') || firstCell.includes('главный инженер') ||
                firstCell.includes('руководитель')) {
                log(`Строка ${i+1}: достигнут конец документа ("${firstCell}") → завершаем`);
                break;
            }
            
            // Пропускаем пустые строки
            if (codeRaw === '') { 
                log(`Строка ${i+1}: пустой шифр → пропускаем`);
                i++; 
                continue; 
            }
            
            // Пропускаем строки-заголовки
            const codeLower = codeRaw.toLowerCase();
            if (codeLower.includes('шифр') || codeLower.includes('расценки') || 
                codeLower.includes('наименование') || codeLower.includes('ед.изм')) {
                log(`Строка ${i+1}: строка-заголовок → пропускаем`);
                i++;
                continue;
            }
            
            positionCounter++;
            log('');
            log(`📌 ПОЗИЦИЯ #${positionCounter} (строка ${i+1})`);
            log(`  Шифр ячейка: "${codeRaw}"`);
            
            // ========== ПОИСК ШИФРА ==========
            const codeResult = findCodeForPosition(data, i, codeCol);
            
            // ========== ПОИСК НОМЕРА ПОЗИЦИИ ==========
// ========== ПОИСК НОМЕРА ПОЗИЦИИ ==========
// Номер позиции берётся ТОЛЬКО из файла, автонумерация НЕ используется
const positionValue = row[positionCol] ? String(row[positionCol]).trim() : '';
const hasPositionNumber = positionValue && isPositionNumber(positionValue);
const positionNumber = hasPositionNumber ? positionValue : '';
log(`  Номер позиции: "${positionNumber}" (${hasPositionNumber ? 'из ячейки' : 'не найден'})`);
            
            // ========== ПОИСК КОЭФФИЦИЕНТА ==========
            const coeffResult = findCoefficientForPosition(data, i, coeffCol);
            if (coeffResult.found) {
                coeffFoundCount++;
                log(`  ✅ Коэффициент: ${coeffResult.value} (найдено в строке ${coeffResult.rowIndex+1})`);
            } else {
                coeffNotFoundCount++;
                log(`  ❌ Коэффициент: не найден`);
            }
            
            // ========== ПОИСК СУММЫ ==========
            const amountResult = findAmountForPosition(data, i, amountCol);
            if (amountResult.found) {
                amountFoundCount++;
                log(`  ✅ Сумма: ${amountResult.value} (найдена в строке ${amountResult.rowIndex+1})`);
            } else {
                amountNotFoundCount++;
                log(`  ❌ Сумма: не найдена`);
            }
            
            // ========== СБОР ДЕТАЛЕЙ ==========
            let details = [];
            let j = i + 1;
            log(`  Поиск деталей начиная со строки ${j+1}...`);
            
            while (j < data.length) {
                const nextRow = data[j];
                if (!nextRow) break;
                
                const nextCodeRaw = nextRow[codeCol] ? String(nextRow[codeCol]).trim() : '';
                const nextPositionVal = nextRow[positionCol] ? String(nextRow[positionCol]).trim() : '';
                const nextExtracted = extractCodeFromStrings(nextCodeRaw).code;
                
                // Условия завершения позиции
                if (nextPositionVal && isPositionNumber(nextPositionVal)) {
                    log(`  Детали завершены: найдена новая позиция в строке ${j+1}`);
                    break;
                }
                if (nextExtracted && nextExtracted !== codeResult.code) {
                    log(`  Детали завершены: найден новый шифр в строке ${j+1}: "${nextExtracted}"`);
                    break;
                }
                if (isPureText(nextCodeRaw)) {
                    log(`  Детали завершены: найдена текстовая строка в строке ${j+1}`);
                    break;
                }
                
                const detailName = nextRow[nameCol] ? String(nextRow[nameCol]).trim() : '';
                if (detailName === '') { 
                    j++; 
                    continue; 
                }
                
                const detailNameLower = detailName.toLowerCase();
                const isDetail = detailNameLower === 'зп' || detailNameLower === 'эм' || 
                                detailNameLower === 'мр' || detailNameLower === 'нр' || 
                                detailNameLower === 'сп' || detailNameLower === 'зтр' ||
                                detailNameLower.startsWith('зп ') || detailNameLower.startsWith('эм ') ||
                                detailNameLower.startsWith('мр ') || detailNameLower.startsWith('нр ') ||
                                detailNameLower.startsWith('сп ');
                
                if (!isDetail) {
                    j++;
                    continue;
                }
                
                const detailAmount = parseNumber(nextRow[amountCol]);
                const detailQuantity = parseNumber(nextRow[quantityCol]);
                const detailPrice = parseNumber(nextRow[priceCol]);
                const detailUnit = nextRow[unitCol] ? String(nextRow[unitCol]).trim() : '';
                
                log(`    Деталь: ${detailName} = ${detailAmount} (строка ${j+1})`);
                
                details.push({
                    type: detailName,
                    amount: detailAmount,
                    quantity: detailQuantity,
                    price: detailPrice,
                    unit: detailUnit,
                    rowNumber: j + 1
                });
                j++;
            }
            
            // Основные данные позиции
            const name = row[nameCol] ? String(row[nameCol]).trim() : '';
            const unit = row[unitCol] ? String(row[unitCol]).trim() : '';
            const quantity = parseNumber(row[quantityCol]);
            const price = parseNumber(row[priceCol]);
            
            const amountFromRow = parseNumber(row[amountCol]);
            const sumDetails = details.reduce((s, d) => s + d.amount, 0);
            const totalAmount = amountFromRow + sumDetails;
            
            // Пропускаем позиции с нулевой суммой
            if (totalAmount === 0) {
                log(`  ⚠️ Позиция пропущена: сумма = 0`);
                skippedZeroSum++;
                i = j;
                continue;
            }
            
            const volume = calculateVolume(quantity, unit);
            const formattedVolume = formatVolume(volume, unit);
            
            const mrDetails = details.filter(d => isMR(d.type));
            const mrTotalAmount = mrDetails.reduce((s, d) => s + d.amount, 0);
            
            log(`  📊 ИТОГО: сумма = ${totalAmount.toFixed(2)}, МР = ${mrTotalAmount.toFixed(2)}`);
            
            positions.push({
                positionNumber: positionNumber,
                code: codeRaw,
                extractedCode: codeResult.code,
                name: name,
                unit: unit,
                quantity: quantity,
                price: price,
                coefficient: coeffResult.found ? coeffResult.value : null,
                volume: volume,
                formattedVolume: formattedVolume,
                totalAmount: totalAmount,
                amountFromRow: amountFromRow,
                details: details,
                mrDetails: mrDetails,
                mrTotalAmount: mrTotalAmount,
                sumAllDetails: sumDetails,
                isTextPosition: codeResult.isTextPosition,
                hasDetails: details.length > 0,
                positionName: name,
                fileName: null,
                rowNumber: i + 1
            });
            
            i = j;
        }
        
        // ==================== СТАТИСТИКА ====================
        logSection('СТАТИСТИКА ПАРСИНГА');
        log(`📊 Всего позиций: ${positions.length}`);
        log(`📊 Пропущено (нулевая сумма): ${skippedZeroSum}`);
        log(`📊 Коэффициенты: найдено ${coeffFoundCount}, не найдено ${coeffNotFoundCount}`);
        log(`📊 Суммы: найдено ${amountFoundCount}, не найдено ${amountNotFoundCount}`);
        log(`📊 Текстовые позиции: ${positions.filter(p => p.isTextPosition).length}`);
        log(`📊 Всего деталей: ${positions.reduce((s, p) => s + p.details.length, 0)}`);
        log(`📊 МР деталей: ${positions.reduce((s, p) => s + p.mrDetails.length, 0)}`);
        
        // ==================== РАСЧЁТ ИТОГОВ ====================
        const totalFullAmount = positions.reduce((s, p) => s + p.totalAmount, 0);
        const totalMrAmount = positions.reduce((s, p) => s + p.mrTotalAmount, 0);
        
        const ndsRate = 0.22;
        const ndsAmount = totalFullAmount * ndsRate;
        const totalWithNds = totalFullAmount + ndsAmount;
        
        logSection('ИТОГОВЫЕ СУММЫ');
        log(`💰 Общая сумма: ${totalFullAmount.toFixed(2)}`);
        log(`💰 Сумма МР: ${totalMrAmount.toFixed(2)}`);
        log(`💰 НДС (22%): ${ndsAmount.toFixed(2)}`);
        log(`💰 Итого с НДС: ${totalWithNds.toFixed(2)}`);
        
        return {
            success: true,
            estimateName: workbook.SheetNames[0],
            
            totalAmount: totalFullAmount,
            totalAmountFormatted: totalFullAmount.toLocaleString('ru-RU', {minimumFractionDigits: 2, maximumFractionDigits: 2}),
            ndsAmount: ndsAmount,
            ndsAmountFormatted: ndsAmount.toLocaleString('ru-RU', {minimumFractionDigits: 2, maximumFractionDigits: 2}),
            totalWithNds: totalWithNds,
            totalWithNdsFormatted: totalWithNds.toLocaleString('ru-RU', {minimumFractionDigits: 2, maximumFractionDigits: 2}),
            
            totalMrAmount: totalMrAmount,
            positions: positions,
            
            stats: {
                totalPositions: positions.length,
                skippedZeroSum: skippedZeroSum,
                textPositions: positions.filter(p => p.isTextPosition).length,
                totalMrAmount: totalMrAmount,
                totalDetailRows: positions.reduce((s, p) => s + p.details.length, 0),
                totalMrRows: positions.reduce((s, p) => s + p.mrDetails.length, 0),
                ndsAmount: ndsAmount,
                totalWithNds: totalWithNds,
                ndsRate: ndsRate,
                coeffFound: coeffFoundCount,
                coeffNotFound: coeffNotFoundCount,
                amountFound: amountFoundCount,
                amountNotFound: amountNotFoundCount
            }
        };
        
    } catch (error) {
        log(`❌ ОШИБКА ПАРСИНГА: ${error.message}`);
        console.error(error);
        return {
            success: false,
            error: error.message,
            estimateName: 'Ошибка',
            totalAmount: 0,
            totalMrAmount: 0,
            totalAmountFormatted: '0',
            ndsAmount: 0,
            ndsAmountFormatted: '0',
            totalWithNds: 0,
            totalWithNdsFormatted: '0',
            positions: [],
            stats: {}
        };
    }
}

/**
 * Упрощённый интерфейс для analyze.js
 */
function parseEstimate(fileBuffer, originalName) {
    logSection(`ПАРСИНГ ФАЙЛА: ${originalName || 'без имени'}`);
    
    const result = parseFullEstimate(fileBuffer);
    
    if (!result.success) {
        return {
            success: false,
            error: result.error,
            items: [],
            totalAmount: 0,
            totalAmountFormatted: '0',
            sheetName: 'Ошибка',
            detectedColumns: { position: 0, code: 1, amount: 9, coefficient: 6 }
        };
    }
    
    const items = result.positions
        .filter(pos => pos.totalAmount !== 0)
        .map(pos => ({
            positionNumber: pos.positionNumber,
            code: pos.code,
            name: pos.name,
            totalAmount: pos.totalAmount,
            quantity: pos.quantity,
            unit: pos.unit,
            coefficient: pos.coefficient,
            isTextPosition: pos.isTextPosition,
            details: pos.details,
            mrDetails: pos.mrDetails,
            mrTotalAmount: pos.mrTotalAmount,
            volume: pos.volume,
            formattedVolume: pos.formattedVolume,
            price: pos.price,
            rowNumber: pos.rowNumber
        }));
    
    const filteredTotalAmount = items.reduce((sum, item) => sum + item.totalAmount, 0);
    
    return {
        success: true,
        items: items,
        totalAmount: filteredTotalAmount,
        totalAmountFormatted: filteredTotalAmount.toLocaleString('ru-RU'),
        sheetName: result.estimateName,
        detectedColumns: { position: 0, code: 1, amount: 9, coefficient: 6 }
    };
}

function buildCoefficientIndex(data, coeffCol) {
    logSection('ПОСТРОЕНИЕ ИНДЕКСА КОЭФФИЦИЕНТОВ');
    const coefficientIndex = new Map();
    let foundCount = 0;
    
    for (let i = 0; i < data.length; i++) {
        const row = data[i];
        if (!row) continue;
        
        const coeffVal = parseNumberWithComma(row[coeffCol]);
        if (coeffVal !== null && coeffVal !== 0 && coeffVal !== 1) {
            coefficientIndex.set(i, coeffVal);
            foundCount++;
            if (foundCount <= 10) {
                log(`Коэффициент на строке ${i+1}: ${coeffVal}`);
            }
        }
    }
    
    log(`Всего найдено коэффициентов: ${foundCount}`);
    return coefficientIndex;
}

function findCoefficientFromIndex(coefficientIndex, startRow, maxLinesDown) {
    if (coefficientIndex.has(startRow)) {
        log(`[findCoeffIdx] Коэффициент в текущей строке: ${coefficientIndex.get(startRow)}`);
        return {
            value: coefficientIndex.get(startRow),
            found: true,
            offset: 0
        };
    }
    
    for (let offset = 1; offset <= maxLinesDown; offset++) {
        const checkRow = startRow + offset;
        if (coefficientIndex.has(checkRow)) {
            log(`[findCoeffIdx] Коэффициент на ${offset} строк ниже: ${coefficientIndex.get(checkRow)}`);
            return {
                value: coefficientIndex.get(checkRow),
                found: true,
                offset: offset
            };
        }
    }
    
    log(`[findCoeffIdx] Коэффициент не найден в пределах ${maxLinesDown} строк`);
    return {
        value: null,
        found: false,
        offset: null
    };
}

function detectPositionColumn(data, startRow) {
    logSection('ПОИСК КОЛОНКИ ПОЗИЦИЙ');
    
    for (let i = startRow; i < Math.min(startRow + 20, data.length); i++) {
        const row = data[i];
        if (!row) continue;
        
        for (let col = 0; col <= 3; col++) {
            const cell = row[col];
            if (!cell) continue;
            
            const cellStr = String(cell).trim();
            const isPosition = isPositionNumber(cellStr);
            
            if (isPosition) {
                if (!/[а-яА-Я]/.test(cellStr)) {
                    log(`✅ Колонка позиций: ${col+1} (${String.fromCharCode(65+col)})`);
                    return col;
                }
            }
        }
    }
    
    log(`⚠️ Колонка позиций не найдена → используется колонка 1 (A)`);
    return 0;
}

function detectCodeColumn(data, startRow) {
    logSection('ПОИСК КОЛОНКИ ШИФРОВ');
    
    let foundCol = null;
    
    for (let i = startRow; i < Math.min(startRow + 30, data.length); i++) {
        const row = data[i];
        if (!row) continue;
        
        for (let col = 1; col <= 4; col++) {
            const cell = row[col];
            if (!cell) continue;
            
            const cellStr = String(cell).trim();
            const isCode = /^\d+\.\d+/.test(cellStr) || /^\d+-\d+/.test(cellStr);
            
            if (isCode && cellStr.length >= 5) {
                foundCol = col;
                log(`✅ Колонка шифров: ${col+1} (${String.fromCharCode(65+col)}) - пример: "${cellStr}"`);
                return foundCol;
            }
        }
    }
    
    log(`⚠️ Колонка шифров не найдена → используется колонка 2 (B)`);
    return 1;
}

function detectCoefficientColumn(data, startRow) {
    logSection('ПОИСК КОЛОНКИ КОЭФФИЦИЕНТОВ');
    
    const coeffKeywords = ['поправоч', 'коэфф', 'коэффициент', 'coeff', 'k', 'зимн', 'удорож', 'пересчет'];
    
    // Сначала ищем по заголовкам
    for (let i = 0; i < Math.min(30, data.length); i++) {
        const row = data[i];
        if (!row) continue;
        for (let col = 0; col < row.length; col++) {
            const cell = String(row[col] || '').toLowerCase();
            if (cell.includes('попра-вочные') || cell.includes('поправочные')) {
                log(`✅ Колонка коэффициентов по заголовку: ${col+1} (${String.fromCharCode(65+col)})`);
                return col;
            }
            for (const kw of coeffKeywords) {
                if (cell.includes(kw)) {
                    log(`✅ Колонка коэффициентов по заголовку: ${col+1} (${String.fromCharCode(65+col)}) - "${kw}"`);
                    return col;
                }
            }
        }
    }
    
    // Ищем по содержимому
    for (let col = 6; col <= 9; col++) {
        let coeffCount = 0;
        let coeffValues = [];
        
        for (let i = startRow; i < Math.min(startRow + 50, data.length); i++) {
            const row = data[i];
            if (!row) continue;
            const val = parseNumberWithComma(row[col]);
            if (val !== null && val !== 0 && val !== 1 && val > 0.01 && val < 100) {
                coeffCount++;
                coeffValues.push(val);
            }
        }
        
        if (coeffCount >= 3) {
            log(`✅ Колонка коэффициентов по содержимому: ${col+1} (${String.fromCharCode(65+col)}) - найдено ${coeffCount} значений`);
            return col;
        }
    }
    
    log(`⚠️ Колонка коэффициентов не найдена → используется колонка 7 (G)`);
    return 6;
}

function extractTotalAmount(data, amountCol) {
    logSection('ИЗВЛЕЧЕНИЕ ИТОГОВОЙ СУММЫ');
    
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
                log(`✅ Итоговая сумма: ${totalAmount} (строка ${foundRow})`);
                break;
            }
        }
    }
    
    if (totalAmount === 0 && data.length > 0) {
        const lastRow = data[data.length - 1];
        if (lastRow && lastRow[amountCol]) {
            totalAmount = parseNumberWithComma(lastRow[amountCol]);
            foundRow = data.length;
            log(`ℹ️ Итоговая сумма из последней строки: ${totalAmount}`);
        }
    }
    
    return { totalAmount, foundRow };
}

function normalizePositionNumber(value) {
    if (value === null || value === undefined) return '';
    return String(value).trim();
}

function formatNumber(num) {
    if (num === null || num === undefined) return '';
    return num.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// ==================== ЭКСПОРТ ====================
module.exports = {
    parseFullEstimate,
    parseEstimate,
    extractCodeFromStrings,
    parseNumber,
    parseNumberWithComma,
    extractUnit,
    calculateVolume,
    formatVolume,
    isMR,
    buildCoefficientIndex,
    findCoefficientFromIndex,
    findHeaderRows,
    detectColumnsFromMultiRowHeader,
    detectAmountColumnUniversal,
    findDataStartRow,
    isPositionNumber,
    isPureText, 
    detectPositionColumn,
    detectCodeColumn,
    detectCoefficientColumn,
    extractTotalAmount,
    formatNumber,
    normalizePositionNumber,
    findCoefficientForPosition,
    findAmountForPosition,
    findCodeForPosition,
    log,
    logSection,
    logTable,
    COLUMN_DEFINITIONS,
    detectColumn,
    detectByContent,
    detectAllColumns,
    isExcludedFromSupplierPrice,
    isSupplierPricePosition,
    SUPPLIER_PRICE_EXCLUSIONS
};