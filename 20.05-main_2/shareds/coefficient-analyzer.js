// shareds/coefficient-analyzer.js
// Логика проверки коэффициентов — РАСШИРЕННАЯ ВЕРСИЯ С ПОДДЕРЖКОЙ МНОЖЕСТВЕННЫХ КОЭФФФИЦИЕНТОВ

function roundTo2(num) {
    if (num === null || num === undefined) return null;
    return Math.round(parseFloat(num) * 100) / 100;
}

/**
 * Проверка коэффициента с учётом множественных эталонных значений
 * 
 * @param {Object} params
 * @param {number|null} params.actualCoefficient - коэффициент из сметы
 * @param {Array<{value: number, type: string, name: string, check: boolean}>} params.expectedCoefficients - массив эталонных коэффициентов из БД
 * @param {boolean} params.isRestoration - реставрационный ли код
 * @param {boolean} params.found - найден ли код в БД
 * @param {string} params.baseStatus - базовый статус из БД
 * @param {string} params.baseDescription - базовое описание из БД
 * 
 * @returns {Object} - результат проверки
 */
// shareds/coefficient-analyzer.js

function evaluateCoefficientAnalysis({
    actualCoefficient,
    expectedCoefficients = [],
    isRestoration = false,
    found = true,
    baseStatus = 'Доступен',
    baseDescription = ''
}) {
    // Нормализуем фактический коэффициент
    let actual = (actualCoefficient !== null && actualCoefficient !== undefined)
        ? roundTo2(actualCoefficient)
        : null;
    
    const effectiveActual = (actual === null || actual === 0) ? 1 : actual;
    
    // Случай 1: реставрация (всегда блокируем)
    if (isRestoration) {
        return {
            status: 'Нельзя применять',
            description: 'Реставрационные работы (отделы 51-59). Применение запрещено.',
            statusCategory: 'notallowed',
            coefficientMatch: null,
            expectedCoefficient: null,
            actualCoefficient: effectiveActual,
            coefficientChecks: [],
            allMatched: false,
            anyMatched: false,
            matchCount: 0,
            totalExpected: 0,
            // ⭐ НОВОЕ: флаг, что коэффициентная проверка пройдена
            coefficientPassed: false
        };
    }
    
    // Случай 2: код не найден в БД
    if (!found) {
        return {
            status: 'НЕ НАЙДЕН',
            description: '❌ Код отсутствует в базе данных',
            statusCategory: 'warning',
            coefficientMatch: null,
            expectedCoefficient: null,
            actualCoefficient: effectiveActual,
            coefficientChecks: [],
            allMatched: false,
            anyMatched: false,
            matchCount: 0,
            totalExpected: 0,
            coefficientPassed: false // ⭐
        };
    }
    
    // Случай 3: в БД есть коэффициенты для проверки
    const totalExpected = expectedCoefficients.length;
    
    if (totalExpected > 0) {
        // Проверяем каждый эталонный коэффициент
        const coefficientChecks = expectedCoefficients.map(coeff => {
            const expectedValue = roundTo2(coeff.value);
            const isMatch = Math.abs(effectiveActual - expectedValue) <= 0.01;
            
            return {
                expectedValue: expectedValue,
                coefficientType: coeff.type || 'increasing',
                coefficientName: coeff.name || '',
                description: coeff.description || '',
                isMatch: isMatch,
                matchStatus: isMatch ? '✅ Совпадает' : '⚠️ Не совпадает',
                actualValue: effectiveActual
            };
        });
        
        // Подсчитываем совпадения
        const matchCount = coefficientChecks.filter(c => c.isMatch).length;
        const anyMatched = matchCount > 0; // ⭐ КЛЮЧЕВОЕ УСЛОВИЕ
        const allMatched = matchCount === totalExpected;
        
        // ⭐ НОВАЯ ЛОГИКА: коэффициентная проверка ПРОЙДЕНА, если anyMatched === true
        const coefficientPassed = anyMatched;
        
        // Статус коэффициента
        let status, statusCategory, description, coefficientMatch;
        
        if (anyMatched) {
            // ✅ Коэффициентная проверка пройдена!
            coefficientMatch = true;
            
            if (allMatched) {
                // Идеально: все совпали
                status = 'Доступен';
                statusCategory = 'ok';
                description = `✅ Все ${totalExpected} коэффициентов соответствуют эталонным значениям`;
            } else {
                // Часть совпала, часть — нет (но проверка пройдена!)
                // ⭐ СТАТУС МЕНЯЕМ: теперь это просто информационное предупреждение
                status = 'Доступен'; // ← ИЗМЕНЕНО: больше не "Обратите внимание"
                statusCategory = 'ok';
                
                const matchedNames = coefficientChecks.filter(c => c.isMatch).map(c => c.coefficientName || c.expectedValue.toFixed(2)).join(', ');
                const mismatchedNames = coefficientChecks.filter(c => !c.isMatch).map(c => c.coefficientName || c.expectedValue.toFixed(2)).join(', ');
                
                description = `ℹ️ Коэффициент ${effectiveActual.toFixed(2)} совпадает с одним из эталонов (${matchedNames}), но не совпадает с ${mismatchedNames}`;
            }
        } else {
            // ❌ Ни один коэффициент не совпал
            coefficientMatch = false;
            coefficientPassed = false;
            status = 'Обратите внимание';
            statusCategory = 'warning';
            
            const expectedValues = coefficientChecks.map(c => c.expectedValue.toFixed(2)).join(', ');
            description = `⚠️ Фактический коэффициент ${effectiveActual.toFixed(2)} не соответствует ни одному эталонному значению (${expectedValues})`;
        }
        
        // Добавляем базовое описание из БД
        let finalDescription = description;
        if (baseDescription && baseDescription.trim() && baseDescription !== '—') {
            let cleanBaseDesc = baseDescription.replace(/^[⚠️✅ℹ️❌📝]\s*/, '').trim();
            if (cleanBaseDesc) {
                finalDescription = `${cleanBaseDesc}\n${finalDescription}`;
            }
        }
        
        return {
            status,
            description: finalDescription,
            statusCategory,
            coefficientMatch,
            expectedCoefficient: coefficientChecks.length > 0 ? coefficientChecks[0].expectedValue : null,
            actualCoefficient: effectiveActual,
            coefficientChecks,
            allMatched,
            anyMatched,          // ⭐ true если хоть один совпал
            matchCount,
            totalExpected,
            coefficientPassed    // ⭐ НОВОЕ: true если проверка пройдена
        };
    }
    
    // Случай 4: в БД НЕТ коэффициентов — упрощённая проверка (сравниваем с 1)
    const simpleCheck = evaluateSimpleCoefficient(effectiveActual, baseDescription);
    
    return {
        ...simpleCheck,
        coefficientChecks: [],
        allMatched: simpleCheck.coefficientMatch === true,
        anyMatched: simpleCheck.coefficientMatch === true,
        matchCount: simpleCheck.coefficientMatch === true ? 1 : 0,
        totalExpected: 0,
        coefficientPassed: simpleCheck.coefficientMatch === true // ⭐
    };
}

/**
 * Упрощённая проверка, когда в БД нет коэффициентов
 */
function evaluateSimpleCoefficient(actual, baseDescription) {
    let status, statusCategory, coefficientMatch, description;
    
    if (actual > 1) {
        coefficientMatch = false;
        description = `⚠️ Повышающий коэффициент ${actual.toFixed(2)} (ожидается 1)`;
        status = 'Обратите внимание';
        statusCategory = 'warning';
    } else if (actual < 1) {
        description = `📉 Понижающий коэффициент ${actual.toFixed(2)} (допустимо)`;
        status = 'Доступен';
        statusCategory = 'ok';
        coefficientMatch = null;
    } else {
        description = `✅ Коэффициент 1 (норма)`;
        status = 'Доступен';
        statusCategory = 'ok';
        coefficientMatch = true;
    }
    
    // Добавляем базовое описание из БД
    if (baseDescription && baseDescription.trim() && baseDescription !== '—' && actual !== 1) {
        let cleanBaseDesc = baseDescription.replace(/^[⚠️✅ℹ️❌📝]\s*/, '').trim();
        if (cleanBaseDesc) {
            description = `${cleanBaseDesc}\n${description}`;
        }
    }
    
    return { status, description, statusCategory, coefficientMatch };
}

function encodeCoefficientMatch(value) {
    if (value === true) return 1;
    if (value === false) return -1;
    return 0;
}

function decodeCoefficientMatch(value) {
    if (value === 1) return true;
    if (value === -1) return false;
    return null;
}

module.exports = {
    evaluateCoefficientAnalysis,
    encodeCoefficientMatch,
    decodeCoefficientMatch
};