jest.mock('../db', () => ({
    query: jest.fn(),
    run: jest.fn(),
    getOne: jest.fn(),
    getLastInsertId: jest.fn(),
    createTableIfNotExists: jest.fn(),
    addColumnIfNotExists: jest.fn()
}));

const db = require('../db');
const { loadTriggersCache, checkTriggerInSession } = require('../codes-db');

const TRIGGER = '1.1-1-01';
const TARGET = '2.2-2-02';

function makeTrigger(overrides = {}) {
    return {
        id: 1,
        trigger_code: TRIGGER,
        trigger_code_normalized: TRIGGER.toLowerCase(),
        mode: 'block',
        description: 'Тестовый триггер',
        is_active: 1,
        ...overrides
    };
}

function makeTarget(overrides = {}) {
    return {
        trigger_id: 1,
        target_code: TARGET,
        target_code_normalized: TARGET.toLowerCase(),
        description: 'Целевой код',
        ...overrides
    };
}

async function seedTriggers(triggers, targetsByTriggerId = {}) {
    db.query.mockImplementation(async (sql) => {
        if (sql.includes('FROM trigger_codes WHERE is_active')) {
            return triggers;
        }
        const match = sql.match(/trigger_id = @p0/);
        if (match) {
            const triggerId = triggers[0]?.id;
            return targetsByTriggerId[triggerId] || [];
        }
        return [];
    });
    await loadTriggersCache();
}

describe('checkTriggerInSession', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('block: запрещает целевой код при наличии триггера', async () => {
        await seedTriggers([makeTrigger({ mode: 'block' })], { 1: [makeTarget()] });

        const result = await checkTriggerInSession([
            { extractedCode: TRIGGER, positionNumber: '1' },
            { extractedCode: TARGET, positionNumber: '2' }
        ]);

        expect(result.blocked).toHaveLength(1);
        expect(result.blocked[0].code).toBe(TARGET);
        expect(result.blocked[0].mode).toBe('block');
        expect(result.triggersFound).toHaveLength(1);
    });

    it('require: предупреждает на триггере, если целевого кода нет', async () => {
        await seedTriggers([makeTrigger({ mode: 'require' })], { 1: [makeTarget()] });

        const result = await checkTriggerInSession([
            { extractedCode: TRIGGER, positionNumber: '1' }
        ]);

        expect(result.required).toHaveLength(1);
        expect(result.required[0].triggerCode).toBe(TRIGGER);
        expect(result.required[0].code).toBe(TARGET);
    });

    it('warn: предупреждение на самом триггерном шифре', async () => {
        await seedTriggers([makeTrigger({ mode: 'warn' })], { 1: [] });

        const result = await checkTriggerInSession([
            { extractedCode: TRIGGER, positionNumber: '1' }
        ]);

        expect(result.warnings).toHaveLength(1);
        expect(result.warnings[0].mode).toBe('warn');
        expect(result.warnings[0].code).toBe(TRIGGER);
    });

    it('warn_target: предупреждение на целевом коде', async () => {
        await seedTriggers([makeTrigger({ mode: 'warn_target' })], { 1: [makeTarget()] });

        const result = await checkTriggerInSession([
            { extractedCode: TRIGGER, positionNumber: '1' },
            { extractedCode: TARGET, positionNumber: '2' }
        ]);

        expect(result.warnings).toHaveLength(1);
        expect(result.warnings[0].mode).toBe('warn_target');
        expect(result.warnings[0].code).toBe(TARGET);
    });

    it('warn_missing: предупреждение если связанного кода нет', async () => {
        await seedTriggers([makeTrigger({ mode: 'warn_missing' })], { 1: [makeTarget()] });

        const result = await checkTriggerInSession([
            { extractedCode: TRIGGER, positionNumber: '1' }
        ]);

        expect(result.warnings).toHaveLength(1);
        expect(result.warnings[0].mode).toBe('warn_missing');
        expect(result.warnings[0].missingTarget).toBe(TARGET);
    });

    it('возвращает пустой результат для пустой сметы', async () => {
        const result = await checkTriggerInSession([]);

        expect(result.blocked).toEqual([]);
        expect(result.required).toEqual([]);
        expect(result.warnings).toEqual([]);
    });
});
