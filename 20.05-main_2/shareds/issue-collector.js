// shareds/issue-collector.js
// Сбор и обработка проблем для позиций

const { normalizeCode } = require('./codes-db');

/**
 * Типы проблем
 */
const ISSUE_TYPES = {
    RESTORATION: 'restoration',
    FORBIDDEN: 'forbidden',
    TRIGGER_BLOCKED: 'trigger_blocked',
    TRIGGER_REQUIRED: 'trigger_required',
    COEFFICIENT_MISMATCH: 'coefficient_mismatch',
    TEXT: 'text',
    NOT_FOUND: 'not_found'
};

/**
 * Приоритеты проблем (0 — самый высокий)
 */
const ISSUE_PRIORITY = {
    [ISSUE_TYPES.RESTORATION]: 0,
    [ISSUE_TYPES.FORBIDDEN]: 1,
    [ISSUE_TYPES.TRIGGER_BLOCKED]: 2,
    [ISSUE_TYPES.NOT_FOUND]: 3,
    [ISSUE_TYPES.COEFFICIENT_MISMATCH]: 4,
    [ISSUE_TYPES.TRIGGER_REQUIRED]: 5,
    [ISSUE_TYPES.TEXT]: 6
};

/**
 * Собирает все проблемы для одной позиции
 */
function collectIssuesForPosition(pos, triggerResults = null) {
    const issues = [];
    
    // ========== 1. ПРОВЕРКА ТРИГГЕРОВ ==========
    if (triggerResults) {
        // Блокировка (самая критичная)
        const blocked = triggerResults.blocked?.find(b => 
            normalizeCode(b.code) === normalizeCode(pos.extractedCode || pos.code)
        );
        if (blocked) {
            issues.push({
                type: ISSUE_TYPES.TRIGGER_BLOCKED,
                severity: 'error',
                message: `Запрещён триггером "${blocked.triggerCode}"`,
                details: blocked.description || ''
            });
        }
        
        // Требование (предупреждение)
        const required = triggerResults.required?.find(r => 
            normalizeCode(r.code) === normalizeCode(pos.extractedCode || pos.code)
        );
        if (required) {
            issues.push({
                type: ISSUE_TYPES.TRIGGER_REQUIRED,
                severity: 'warning',
                message: `Требуется добавить вместе с "${required.triggerCode}"`,
                details: required.description || ''
            });
        }
    }
    
    // ========== 2. СТАТУС ИЗ БД ==========
    if (pos.isRestoration) {
        issues.push({
            type: ISSUE_TYPES.RESTORATION,
            severity: 'error',
            message: 'Реставрационные работы (отделы 51-59)',
            details: 'Применение запрещено для объектов образования'
        });
    }
    
    if (pos.status === 'Нельзя применять' && !pos.isRestoration && 
        !issues.some(i => i.type === ISSUE_TYPES.TRIGGER_BLOCKED)) {
        issues.push({
            type: ISSUE_TYPES.FORBIDDEN,
            severity: 'error',
            message: 'Код запрещён к применению',
            details: pos.description || ''
        });
    }
    
    // ========== 3. КОЭФФИЦИЕНТЫ ==========
    if (pos.coefficientMatch === false) {
        const actual = pos.actualCoefficient || 1;
        const expected = pos.expectedCoefficient || 1;
        const diff = Math.abs(actual - expected);
        const isHigh = actual > expected;
        
        issues.push({
            type: ISSUE_TYPES.COEFFICIENT_MISMATCH,
            severity: 'warning',
            message: `Коэффициент ${actual.toFixed(3)} ${isHigh ? 'выше' : 'ниже'} нормы ${expected.toFixed(3)}`,
            details: `Отклонение: ${diff.toFixed(3)} (${((diff/expected)*100).toFixed(1)}%)`
        });
    }
    
    // ========== 4. ТЕКСТОВЫЕ ПОЗИЦИИ ==========
    if (pos.isText || pos.isTextPosition) {
        const hasEquivalent = (pos.name || '').toLowerCase().includes('или эквивалент');
        const messages = ['Цена поставщика — требуется проверка'];
        
        if (!hasEquivalent && !(pos.description || '').includes('44-ФЗ')) {
            messages.push('Отсутствует указание "или эквивалент" (ч.1 ст.33 44-ФЗ)');
        }
        
        issues.push({
            type: ISSUE_TYPES.TEXT,
            severity: 'warning',
            message: messages.join('. '),
            details: pos.description || ''
        });
    }
    
    // ========== 5. НЕ НАЙДЕН ==========
    if (pos.status === 'НЕ НАЙДЕН' || pos.found === false) {
        issues.push({
            type: ISSUE_TYPES.NOT_FOUND,
            severity: 'error',
            message: 'Код отсутствует в базе данных',
            details: 'Требуется добавить код в справочник'
        });
    }
    
    // Сортируем по приоритету
    issues.sort((a, b) => ISSUE_PRIORITY[a.type] - ISSUE_PRIORITY[b.type]);
    
    return issues;
}

/**
 * Определяет итоговый статус по списку проблем
 */
function determineFinalStatus(issues) {
    // Если есть хоть одна ошибка (error) → "Нельзя применять"
    if (issues.some(i => i.severity === 'error')) {
        return {
            status: 'Нельзя применять',
            statusCategory: 'notallowed',
            icon: '❌',
            badgeClass: 'badge-danger'
        };
    }
    
    // Если есть предупреждения (warning) → "Обратите внимание"
    if (issues.some(i => i.severity === 'warning')) {
        return {
            status: 'Обратите внимание',
            statusCategory: 'warning',
            icon: '⚠️',
            badgeClass: 'badge-warning'
        };
    }
    
    // Всё хорошо
    return {
        status: 'Доступен',
        statusCategory: 'ok',
        icon: '✅',
        badgeClass: 'badge-success'
    };
}

/**
 * Получает статистику по проблемам
 */
function getIssueStats(positions) {
    const stats = {
        total: positions.length,
        byType: {},
        bySeverity: { error: 0, warning: 0, info: 0 },
        positionsWithIssues: 0
    };
    
    for (const pos of positions) {
        const issues = pos.issues || [];
        if (issues.length > 0) {
            stats.positionsWithIssues++;
        }
        
        for (const issue of issues) {
            stats.byType[issue.type] = (stats.byType[issue.type] || 0) + 1;
            stats.bySeverity[issue.severity] = (stats.bySeverity[issue.severity] || 0) + 1;
        }
    }
    
    return stats;
}

module.exports = {
    ISSUE_TYPES,
    ISSUE_PRIORITY,
    collectIssuesForPosition,
    determineFinalStatus,
    getIssueStats
};