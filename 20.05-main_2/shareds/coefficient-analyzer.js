// shareds/coefficient-analyzer.js
// Логика проверки коэффициентов — множественные эталоны + правила «Обратите внимание»

function roundTo2(num) {
    if (num === null || num === undefined) return null;
    return Math.round(parseFloat(num) * 100) / 100;
}

function getMaxExpectedValue(coefficientChecks = []) {
    if (!coefficientChecks.length) return null;
    return Math.max(...coefficientChecks.map(c => c.expectedValue));
}

/**
 * @param {Object} params
 * @param {number|null} params.actualCoefficient
 * @param {Array<{value: number, type: string, name: string, check: boolean}>} params.expectedCoefficients
 * @param {boolean} params.isRestoration
 * @param {boolean} params.found
 * @param {string} params.baseStatus
 * @param {string} params.baseDescription
 */
function evaluateCoefficientAnalysis({
    actualCoefficient,
    expectedCoefficients = [],
    isRestoration = false,
    found = true,
    baseStatus = 'Доступен',
    baseDescription = ''
}) {
    let actual = (actualCoefficient !== null && actualCoefficient !== undefined)
        ? roundTo2(actualCoefficient)
        : null;

    const effectiveActual = (actual === null || actual === 0) ? 1 : actual;

    // Реставрация — всегда «Нельзя применять»
    if (isRestoration) {
        return buildResult({
            status: 'Нельзя применять',
            description: 'Реставрационные работы (отделы 51-59). Применение запрещено.',
            statusCategory: 'notallowed',
            coefficientMatch: null,
            actualCoefficient: effectiveActual,
            coefficientPassed: false
        });
    }

    // Статус из БД «Нельзя применять» не перезаписываем
    if (found && baseStatus === 'Нельзя применять') {
        return buildResult({
            status: 'Нельзя применять',
            description: baseDescription || 'Применение запрещено',
            statusCategory: 'notallowed',
            coefficientMatch: null,
            actualCoefficient: effectiveActual,
            coefficientPassed: false
        });
    }

    if (!found) {
        return buildResult({
            status: 'НЕ НАЙДЕН',
            description: '❌ Код отсутствует в базе данных',
            statusCategory: 'warning',
            coefficientMatch: null,
            actualCoefficient: effectiveActual,
            coefficientPassed: false
        });
    }

    const totalExpected = expectedCoefficients.length;

    // В БД заданы эталонные коэффициенты
    if (totalExpected > 0) {
        const coefficientChecks = expectedCoefficients.map(coeff => {
            const expectedValue = roundTo2(coeff.value);
            const isMatch = Math.abs(effectiveActual - expectedValue) <= 0.01;

            return {
                expectedValue,
                coefficientType: coeff.type || 'increasing',
                coefficientName: coeff.name || '',
                description: coeff.description || '',
                isMatch,
                matchStatus: isMatch ? '✅ Совпадает' : '⚠️ Не совпадает',
                actualValue: effectiveActual
            };
        });

        const matchCount = coefficientChecks.filter(c => c.isMatch).length;
        const anyMatched = matchCount > 0;
        const allMatched = matchCount === totalExpected;
        const maxExpected = getMaxExpectedValue(coefficientChecks);

        let status, statusCategory, description, coefficientMatch, coefficientPassed;

        if (anyMatched) {
            coefficientMatch = true;
            coefficientPassed = true;
            status = 'Доступен';
            statusCategory = 'ok';

            if (allMatched) {
                description = `✅ Все ${totalExpected} коэффициентов соответствуют эталонным значениям`;
            } else {
                const matchedNames = coefficientChecks.filter(c => c.isMatch).map(c => c.coefficientName || c.expectedValue.toFixed(2)).join(', ');
                const mismatchedNames = coefficientChecks.filter(c => !c.isMatch).map(c => c.coefficientName || c.expectedValue.toFixed(2)).join(', ');
                description = `ℹ️ Коэффициент ${effectiveActual.toFixed(2)} совпадает с эталоном (${matchedNames}), но не совпадает с ${mismatchedNames}`;
            }
        } else if (maxExpected !== null && effectiveActual > maxExpected) {
            // Ни один не совпал, фактический выше максимального эталона → «Обратите внимание»
            coefficientMatch = false;
            coefficientPassed = false;
            status = 'Обратите внимание';
            statusCategory = 'warning';

            const expectedValues = coefficientChecks.map(c => c.expectedValue.toFixed(2)).join(', ');
            description = `⚠️ Коэффициент ${effectiveActual.toFixed(2)} выше максимального эталона (${maxExpected.toFixed(2)}). Допустимые: ${expectedValues}`;
        } else {
            // Ни один не совпал, но не превышает максимум — допустимо
            coefficientMatch = null;
            coefficientPassed = true;
            status = baseStatus === 'Обратите внимание' ? 'Обратите внимание' : 'Доступен';
            statusCategory = status === 'Обратите внимание' ? 'warning' : 'ok';

            const expectedValues = coefficientChecks.map(c => c.expectedValue.toFixed(2)).join(', ');
            description = `ℹ️ Коэффициент ${effectiveActual.toFixed(2)} не совпадает с эталонами (${expectedValues}), но не превышает максимум ${maxExpected.toFixed(2)}`;
        }

        return buildResult({
            status,
            description: mergeDescription(baseDescription, description),
            statusCategory,
            coefficientMatch,
            expectedCoefficient: coefficientChecks[0]?.expectedValue ?? null,
            actualCoefficient: effectiveActual,
            coefficientChecks,
            allMatched,
            anyMatched,
            matchCount,
            totalExpected,
            coefficientPassed
        });
    }

    // В БД нет коэффициентов — правило «> 1 → Обратите внимание»
    const simpleCheck = evaluateSimpleCoefficient(effectiveActual, baseDescription, baseStatus);

    return {
        ...simpleCheck,
        description: mergeDescription(baseDescription, simpleCheck.description),
        coefficientChecks: [],
        allMatched: simpleCheck.coefficientMatch === true,
        anyMatched: simpleCheck.coefficientMatch === true,
        matchCount: simpleCheck.coefficientMatch === true ? 1 : 0,
        totalExpected: 0,
        coefficientPassed: simpleCheck.coefficientMatch === true,
        actualCoefficient: effectiveActual
    };
}

function evaluateSimpleCoefficient(actual, baseDescription, baseStatus = 'Доступен') {
    let status, statusCategory, coefficientMatch, description;

    if (actual > 1) {
        coefficientMatch = false;
        description = `⚠️ Повышающий коэффициент ${actual.toFixed(2)} (ожидается 1)`;
        status = 'Обратите внимание';
        statusCategory = 'warning';
    } else if (actual < 1) {
        description = `📉 Понижающий коэффициент ${actual.toFixed(2)} (допустимо)`;
        status = baseStatus === 'Обратите внимание' ? 'Обратите внимание' : 'Доступен';
        statusCategory = status === 'Обратите внимание' ? 'warning' : 'ok';
        coefficientMatch = null;
    } else {
        description = `✅ Коэффициент 1 (норма)`;
        status = baseStatus === 'Обратите внимание' ? 'Обратите внимание' : 'Доступен';
        statusCategory = status === 'Обратите внимание' ? 'warning' : 'ok';
        coefficientMatch = true;
    }

    if (baseDescription && baseDescription.trim() && baseDescription !== '—' && actual !== 1) {
        description = mergeDescription(baseDescription, description);
    }

    return { status, description, statusCategory, coefficientMatch };
}

function mergeDescription(baseDescription, message) {
    if (!baseDescription || !baseDescription.trim() || baseDescription === '—') {
        return message;
    }
    const cleanBaseDesc = baseDescription.replace(/^[⚠️✅ℹ️❌📝📌🚫]\s*/, '').trim();
    if (!cleanBaseDesc) return message;
    if (message.includes(cleanBaseDesc)) return message;
    return `${cleanBaseDesc}\n${message}`;
}

function buildResult({
    status,
    description,
    statusCategory,
    coefficientMatch,
    expectedCoefficient = null,
    actualCoefficient,
    coefficientChecks = [],
    allMatched = false,
    anyMatched = false,
    matchCount = 0,
    totalExpected = 0,
    coefficientPassed = false
}) {
    return {
        status,
        description,
        statusCategory,
        coefficientMatch,
        expectedCoefficient,
        actualCoefficient,
        coefficientChecks,
        allMatched,
        anyMatched,
        matchCount,
        totalExpected,
        coefficientPassed
    };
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
    decodeCoefficientMatch,
    getMaxExpectedValue
};
