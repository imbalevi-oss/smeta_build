// shareds/test-parser.js
// ТЕСТЫ ДЛЯ ПАРСЕРА СМЕТ

const XLSX = require('xlsx');
const {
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
    parseFullEstimate
} = require('./estimate-parser');

// ==================== ТЕСТЫ ====================

// 1. ТЕСТЫ ДЛЯ ПОИСКА ШИФРА
function testCodeExtraction() {
    console.log('\n=== ТЕСТЫ ИЗВЛЕЧЕНИЯ ШИФРА ===');
    
    const validCodes = [
        { input: "1.49-9201-1-3/1 Устройство фундаментов", expected: "1.49-9201-1-3/1" },
        { input: "1.49-9201-1 Устройство фундаментов", expected: "1.49-9201-1" },
        { input: "ФЕР 1.49-9201-1-3/1 Устройство", expected: "1.49-9201-1-3/1" },
        { input: "ГЭСН 1.49-9201-1 Монтаж", expected: "1.49-9201-1" },
        { input: "1.49-9201-1-3/1", expected: "1.49-9201-1-3/1" },
        { input: "11.01-001-01 Кладка стен", expected: "11.01-001-01" },
        { input: "ТЕР 11.01-001-01", expected: "11.01-001-01" },
        { input: "МТСН 3.12-2012-1", expected: "3.12-2012-1" }
    ];
    
    let passedCount = 0;
    validCodes.forEach(test => {
        const result = extractCodeFromStrings(test.input);
        const passed = result.code === test.expected;
        if (passed) passedCount++;
        console.log(`${passed ? '✅' : '❌'} "${test.input.substring(0, 40)}" -> ${result.code || 'null'}`);
    });
    
    const textPositions = [
        "Цена поставщика: труба 100х50",
        "Материал по цене поставщика",
        "Ссылка на приложение 5",
        "Письмо Минстроя №123",
        "08.01-01-01-01 старый формат"
    ];
    
    console.log('\nПроверка текстовых позиций:');
    textPositions.forEach(input => {
        const result = extractCodeFromStrings(input);
        const passed = result.code === null && result.isTextPosition === true;
        if (passed) passedCount++;
        console.log(`${passed ? '✅' : '❌'} "${input.substring(0, 40)}" -> isTextPosition: ${result.isTextPosition}`);
    });
    
    console.log(`\nРезультат: ${passedCount}/${validCodes.length + textPositions.length} тестов пройдено`);
}

// 2. ТЕСТЫ ДЛЯ ПАРСИНГА ЧИСЕЛ
function testNumberParsing() {
    console.log('\n=== ТЕСТЫ ПАРСИНГА ЧИСЕЛ ===');
    
    const testCases = [
        { input: "1 234.56", expected: 1234.56, func: 'parseNumber' },
        { input: "1 234,56", expected: 1234.56, func: 'parseNumber' },
        { input: "1,234.56", expected: 1234.56, func: 'parseNumberWithComma' },
        { input: "1.234,56", expected: 1234.56, func: 'parseNumberWithComma' },
        { input: "1234.56", expected: 1234.56, func: 'parseNumber' },
        { input: "1234,56", expected: 1234.56, func: 'parseNumberWithComma' },
        { input: "0.05", expected: 0.05, func: 'parseNumber' },
        { input: "", expected: 0, func: 'parseNumber' },
        { input: null, expected: 0, func: 'parseNumber' }
    ];
    
    let passedCount = 0;
    testCases.forEach(test => {
        let result;
        if (test.func === 'parseNumber') {
            result = parseNumber(test.input);
        } else {
            result = parseNumberWithComma(test.input);
        }
        const passed = Math.abs(result - test.expected) < 0.01;
        if (passed) passedCount++;
        console.log(`${passed ? '✅' : '❌'} ${test.func}("${test.input}") = ${result} (ожидалось: ${test.expected})`);
    });
    
    console.log(`\nРезультат: ${passedCount}/${testCases.length} тестов пройдено`);
}

// 3. ТЕСТЫ ДЛЯ ПОИСКА ЗАГОЛОВКОВ
function testHeaderRowDetection() {
    console.log('\n=== ТЕСТЫ ПОИСКА ЗАГОЛОВКОВ ===');
    
    const testData = [
        ['№', 'п/п', 'Шифр', 'Наименование', 'Ед. изм.', 'Кол-во', 'Цена', 'Сумма'],
        ['1', '2', '3', '4', '5', '6', '7', '8'],
        ['', '', '', '', '', '', '', ''],
        ['№ п/п', 'Шифр расценки', 'Наименование работ', 'Единица измерения', 'Количество', 'Цена', 'Поправочный коэффициент', 'Всего затрат']
    ];
    
    const headerRows = findHeaderRows(testData);
    const passed = headerRows.includes(0) && headerRows.includes(3);
    console.log(`${passed ? '✅' : '❌'} Найдено строк заголовков: ${headerRows.length} (ожидалось минимум: 2)`);
    console.log(`   Индексы: ${headerRows.join(', ')}`);
}

// 4. ТЕСТЫ ДЛЯ НОМЕРОВ ПОЗИЦИЙ
function testPositionNumberDetection() {
    console.log('\n=== ТЕСТЫ НОМЕРОВ ПОЗИЦИЙ ===');
    
    const validPositions = ['1', '2', '3', '10', '1.1', '2.3', '1.1.1'];
    const invalidPositions = ['1a', '2b', 'abc', '1.1a', '', null];
    
    let passedCount = 0;
    console.log('Валидные номера:');
    validPositions.forEach(pos => {
        const result = isPositionNumber(pos);
        if (result) passedCount++;
        console.log(`${result ? '✅' : '❌'} "${pos}" -> ${result}`);
    });
    
    console.log('\nНевалидные номера:');
    invalidPositions.forEach(pos => {
        const result = !isPositionNumber(pos);
        if (result) passedCount++;
        console.log(`${result ? '✅' : '❌'} "${pos}" -> ${isPositionNumber(pos)}`);
    });
    
    console.log(`\nРезультат: ${passedCount}/${validPositions.length + invalidPositions.length} тестов пройдено`);
}

// 5. ТЕСТЫ ДЛЯ ТЕКСТОВЫХ ПОЗИЦИЙ
function testPureTextDetection() {
    console.log('\n=== ТЕСТЫ ТЕКСТОВЫХ ПОЗИЦИЙ ===');
    
    const textPositions = [
        "Цена поставщика: труба",
        "Материал по цене поставщика",
        "Согласно письма №123",
        "Произвольный текст без шифра"
    ];
    
    const nonTextPositions = [
        "1.49-9201-1 Устройство",
        "ФЕР 11.01-001-01 Кладка",
        "1.23-456-7/1 Монтаж"
    ];
    
    let passedCount = 0;
    console.log('Должны быть текстовыми:');
    textPositions.forEach(pos => {
        const result = isPureText(pos);
        if (result) passedCount++;
        console.log(`${result ? '✅' : '❌'} "${pos.substring(0, 40)}" -> ${result}`);
    });
    
    console.log('\nДолжны быть НЕ текстовыми:');
    nonTextPositions.forEach(pos => {
        const result = !isPureText(pos);
        if (result) passedCount++;
        console.log(`${result ? '✅' : '❌'} "${pos.substring(0, 40)}" -> ${isPureText(pos)}`);
    });
    
    console.log(`\nРезультат: ${passedCount}/${textPositions.length + nonTextPositions.length} тестов пройдено`);
}

// 6. ТЕСТЫ ДЛЯ ЕДИНИЦ ИЗМЕРЕНИЯ
function testUnitExtraction() {
    console.log('\n=== ТЕСТЫ ИЗВЛЕЧЕНИЯ ЕДИНИЦ ===');
    
    const testCases = [
        { input: "10 шт", expected: "шт" },
        { input: "5 м3", expected: "м³" },
        { input: "100 м2", expected: "м²" },
        { input: "2 т", expected: "т" },
        { input: "1000", expected: "" },
        { input: "шт", expected: "шт" }
    ];
    
    let passedCount = 0;
    testCases.forEach(test => {
        const result = extractUnit(test.input);
        const passed = result === test.expected;
        if (passed) passedCount++;
        console.log(`${passed ? '✅' : '❌'} extractUnit("${test.input}") = "${result}" (ожидалось: "${test.expected}")`);
    });
    
    console.log(`\nРезультат: ${passedCount}/${testCases.length} тестов пройдено`);
}

// 7. ТЕСТЫ ДЛЯ КОЭФФИЦИЕНТОВ
function testCoefficientDetection() {
    console.log('\n=== ТЕСТЫ ПОИСКА КОЭФФИЦИЕНТОВ ===');
    
    const testData = [
        ['№', 'Шифр', 'Наименование', 'Ед.', 'Кол-во', 'Цена', 'Поправочные коэффициенты', 'Сумма'],
        ['1', '1.23', 'Работа', 'шт', '10', '100', '1.15', '1150'],
        ['2', '2.34', 'Материал', 'м3', '5', '200', '1.2', '1200']
    ];
    
    const startRow = 1;
    const coeffCol = detectCoefficientColumn(testData, startRow);
    
    console.log(`Колонка коэффициентов: ${coeffCol} (ожидалось: 6) - ${coeffCol === 6 ? '✅' : '❌'}`);
    
    const coeffValue = parseNumberWithComma(testData[1][coeffCol]);
    console.log(`Значение коэффициента: ${coeffValue} (ожидалось: 1.15) - ${coeffValue === 1.15 ? '✅' : '❌'}`);
}

// 8. ТЕСТЫ ДЛЯ РАСЧЕТА ОБЪЕМОВ
function testVolumeCalculation() {
    console.log('\n=== ТЕСТЫ РАСЧЕТА ОБЪЕМОВ ===');
    
    const testCases = [
        { quantity: 10, unit: "шт", expected: 10 },
        { quantity: 5, unit: "м3", expected: 5 },
        { quantity: 2.5, unit: "т", expected: 2.5 },
        { quantity: "10", unit: "шт", expected: 10 }
    ];
    
    let passedCount = 0;
    testCases.forEach(test => {
        const volume = calculateVolume(test.quantity, test.unit);
        const passed = Math.abs(volume - test.expected) < 0.01;
        if (passed) passedCount++;
        console.log(`${passed ? '✅' : '❌'} volume(${test.quantity}, ${test.unit}) = ${volume} (ожидалось: ${test.expected})`);
    });
    
    console.log(`\nРезультат: ${passedCount}/${testCases.length} тестов пройдено`);
}

// 9. ТЕСТЫ ДЛЯ ОПРЕДЕЛЕНИЯ МАТЕРИАЛОВ
function testMRDetection() {
    console.log('\n=== ТЕСТЫ ОПРЕДЕЛЕНИЯ МАТЕРИАЛОВ ===');
    
    const testCases = [
        { input: "МР", expected: true },
        { input: "мр", expected: true },
        { input: "ЗП", expected: false },
        { input: "ЭМ", expected: false },
        { input: "НР", expected: false },
        { input: "материал", expected: true }
    ];
    
    let passedCount = 0;
    testCases.forEach(test => {
        const result = isMR(test.input);
        const passed = result === test.expected;
        if (passed) passedCount++;
        console.log(`${passed ? '✅' : '❌'} isMR("${test.input}") = ${result} (ожидалось: ${test.expected})`);
    });
    
    console.log(`\nРезультат: ${passedCount}/${testCases.length} тестов пройдено`);
}

// 10. КОМПЛЕКСНЫЙ ТЕСТ ПАРСИНГА
function testFullEstimateParsing() {
    console.log('\n=== КОМПЛЕКСНЫЙ ТЕСТ ПАРСИНГА СМЕТЫ ===');
    
    const testData = [
        ['Сводный сметный расчет', '', '', '', '', '', '', '', '', ''],
        ['', '', '', '', '', '', '', '', '', ''],
        ['№', 'Шифр', 'Наименование работ', 'Ед. изм.', 'Кол-во', 'Цена', 'Коэф.', 'Сумма', '', ''],
        ['1', '1.49-9201-1', 'Устройство фундаментов', 'м3', '10', '5000', '1.15', '57500', '', ''],
        ['', 'ЗП', '', '', '', '', '', '5000', '', ''],
        ['', 'ЭМ', '', '', '', '', '', '3000', '', ''],
        ['', 'МР', '', '', '', '', '', '1500', '', ''],
        ['2', 'Цена поставщика: труба', 'Материал по прайсу', 'м', '100', '200', '', '20000', '', ''],
        ['3', '11.01-001-01', 'Кладка стен', 'м3', '50', '800', '1.05', '42000', '', ''],
        ['', '', '', '', '', '', '', '', '', ''],
        ['ИТОГО:', '', '', '', '', '', '', '119500', '', ''],
        ['НДС 22%:', '', '', '', '', '', '', '26290', '', ''],
        ['ВСЕГО с НДС:', '', '', '', '', '', '', '145790', '', '']
    ];
    
    const ws = XLSX.utils.aoa_to_sheet(testData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Смета');
    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    
    const result = parseFullEstimate(buffer);
    
    console.log(`Успешность парсинга: ${result.success ? '✅' : '❌'}`);
    if (result.success) {
        console.log(`Всего позиций: ${result.positions.length}`);
        console.log(`Общая сумма: ${result.totalAmount}`);
        console.log(`Сумма НДС: ${result.ndsAmount}`);
        console.log(`Итого с НДС: ${result.totalWithNds}`);
        
        const hasDetails = result.positions.some(p => p.details.length > 0);
        console.log(`Наличие детальных строк: ${hasDetails ? '✅' : '❌'}`);
        
        const hasTextPosition = result.positions.some(p => p.isTextPosition);
        console.log(`Наличие текстовых позиций: ${hasTextPosition ? '✅' : '❌'}`);
    }
}

// ЗАПУСК ВСЕХ ТЕСТОВ
function runAllTests() {
    console.log('='.repeat(60));
    console.log('ЗАПУСК ВСЕХ ТЕСТОВ ПАРСЕРА СМЕТ');
    console.log('='.repeat(60));
    
    testCodeExtraction();
    testNumberParsing();
    testHeaderRowDetection();
    testPositionNumberDetection();
    testPureTextDetection();
    testUnitExtraction();
    testCoefficientDetection();
    testVolumeCalculation();
    testMRDetection();
    testFullEstimateParsing();
    
    console.log('\n' + '='.repeat(60));
    console.log('ТЕСТИРОВАНИЕ ЗАВЕРШЕНО');
    console.log('='.repeat(60));
}

// Экспорт тестов
module.exports = {
    runAllTests,
    testCodeExtraction,
    testNumberParsing,
    testHeaderRowDetection,
    testPositionNumberDetection,
    testPureTextDetection,
    testUnitExtraction,
    testCoefficientDetection,
    testVolumeCalculation,
    testMRDetection,
    testFullEstimateParsing
};

// Запуск тестов при прямом вызове
if (require.main === module) {
    runAllTests();
}