const {
    evaluateCoefficientAnalysis,
    encodeCoefficientMatch,
    decodeCoefficientMatch,
    getMaxExpectedValue
} = require('../coefficient-analyzer');

describe('coefficient-analyzer', () => {
    describe('encodeCoefficientMatch / decodeCoefficientMatch', () => {
        it('кодирует и декодирует true/false/null', () => {
            expect(encodeCoefficientMatch(true)).toBe(1);
            expect(encodeCoefficientMatch(false)).toBe(-1);
            expect(encodeCoefficientMatch(null)).toBe(0);

            expect(decodeCoefficientMatch(1)).toBe(true);
            expect(decodeCoefficientMatch(-1)).toBe(false);
            expect(decodeCoefficientMatch(0)).toBe(null);
        });
    });

    describe('getMaxExpectedValue', () => {
        it('возвращает максимум из эталонов', () => {
            expect(getMaxExpectedValue([
                { expectedValue: 1.1 },
                { expectedValue: 1.25 },
                { expectedValue: 1.05 }
            ])).toBe(1.25);
        });

        it('возвращает null для пустого массива', () => {
            expect(getMaxExpectedValue([])).toBe(null);
        });
    });

    describe('реставрация и статус из БД', () => {
        it('реставрационный код → «Нельзя применять»', () => {
            const result = evaluateCoefficientAnalysis({
                actualCoefficient: 1.15,
                isRestoration: true,
                found: true
            });

            expect(result.status).toBe('Нельзя применять');
            expect(result.statusCategory).toBe('notallowed');
            expect(result.coefficientPassed).toBe(false);
        });

        it('статус «Нельзя применять» из БД не перезаписывается', () => {
            const result = evaluateCoefficientAnalysis({
                actualCoefficient: 1,
                found: true,
                baseStatus: 'Нельзя применять',
                baseDescription: 'Запрещён администратором'
            });

            expect(result.status).toBe('Нельзя применять');
            expect(result.description).toContain('Запрещён администратором');
        });

        it('код не найден в БД → «НЕ НАЙДЕН»', () => {
            const result = evaluateCoefficientAnalysis({
                actualCoefficient: 1.1,
                found: false
            });

            expect(result.status).toBe('НЕ НАЙДЕН');
            expect(result.statusCategory).toBe('warning');
        });
    });

    describe('без эталонов в БД (правило > 1)', () => {
        it('коэффициент > 1 → «Обратите внимание»', () => {
            const result = evaluateCoefficientAnalysis({
                actualCoefficient: 1.15,
                found: true,
                expectedCoefficients: []
            });

            expect(result.status).toBe('Обратите внимание');
            expect(result.coefficientMatch).toBe(false);
            expect(result.description).toMatch(/1\.15/);
        });

        it('коэффициент = 1 → «Доступен»', () => {
            const result = evaluateCoefficientAnalysis({
                actualCoefficient: 1,
                found: true,
                expectedCoefficients: []
            });

            expect(result.status).toBe('Доступен');
            expect(result.coefficientMatch).toBe(true);
        });

        it('коэффициент < 1 → «Доступен»', () => {
            const result = evaluateCoefficientAnalysis({
                actualCoefficient: 0.85,
                found: true,
                expectedCoefficients: []
            });

            expect(result.status).toBe('Доступен');
            expect(result.coefficientMatch).toBe(null);
        });

        it('null/0 трактуется как 1', () => {
            const result = evaluateCoefficientAnalysis({
                actualCoefficient: null,
                found: true,
                expectedCoefficients: []
            });

            expect(result.actualCoefficient).toBe(1);
            expect(result.status).toBe('Доступен');
        });
    });

    describe('с эталонами в БД', () => {
        const expectedCoefficients = [
            { value: 1.1, type: 'increasing', name: 'Зимний' },
            { value: 1.2, type: 'increasing', name: 'Удорожание' }
        ];

        it('совпадение с одним эталоном → «Доступен»', () => {
            const result = evaluateCoefficientAnalysis({
                actualCoefficient: 1.1,
                found: true,
                expectedCoefficients
            });

            expect(result.status).toBe('Доступен');
            expect(result.anyMatched).toBe(true);
            expect(result.coefficientPassed).toBe(true);
            expect(result.matchCount).toBe(1);
        });

        it('ни один не совпал, но ≤ максимума → «Доступен»', () => {
            const result = evaluateCoefficientAnalysis({
                actualCoefficient: 1.15,
                found: true,
                expectedCoefficients
            });

            expect(result.status).toBe('Доступен');
            expect(result.anyMatched).toBe(false);
            expect(result.coefficientPassed).toBe(true);
            expect(result.description).toMatch(/не превышает максимум/);
        });

        it('ни один не совпал и > максимума → «Обратите внимание»', () => {
            const result = evaluateCoefficientAnalysis({
                actualCoefficient: 1.3,
                found: true,
                expectedCoefficients
            });

            expect(result.status).toBe('Обратите внимание');
            expect(result.statusCategory).toBe('warning');
            expect(result.anyMatched).toBe(false);
            expect(result.coefficientPassed).toBe(false);
            expect(result.description).toMatch(/выше максимального эталона/);
        });

        it('все эталоны совпали → «Доступен» с полным совпадением', () => {
            const singleExpected = [{ value: 1.05, name: 'Единственный' }];
            const result = evaluateCoefficientAnalysis({
                actualCoefficient: 1.05,
                found: true,
                expectedCoefficients: singleExpected
            });

            expect(result.status).toBe('Доступен');
            expect(result.allMatched).toBe(true);
            expect(result.description).toMatch(/Все 1 коэффициентов/);
        });

        it('допуск ±0.01 при сравнении', () => {
            const result = evaluateCoefficientAnalysis({
                actualCoefficient: 1.101,
                found: true,
                expectedCoefficients: [{ value: 1.1 }]
            });

            expect(result.anyMatched).toBe(true);
            expect(result.status).toBe('Доступен');
        });
    });
});
