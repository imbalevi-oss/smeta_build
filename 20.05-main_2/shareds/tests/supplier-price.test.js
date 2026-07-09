const {
    isExcludedFromSupplierPrice,
    isSupplierPricePosition,
    SUPPLIER_PRICE_EXCLUSIONS
} = require('../estimate-parser');

describe('supplier-price detection', () => {
    describe('isExcludedFromSupplierPrice', () => {
        it('исключает служебные строки (итого, раздел, ЗП)', () => {
            expect(isExcludedFromSupplierPrice('', 'Итого по разделу')).toBe(true);
            expect(isExcludedFromSupplierPrice('', 'ЗП (заработная плата)')).toBe(true);
            expect(isExcludedFromSupplierPrice('', 'Накладные расходы (НР)')).toBe(true);
            expect(isExcludedFromSupplierPrice('', 'Всего по смете')).toBe(true);
        });

        it('не исключает обычные материалы поставщика', () => {
            expect(isExcludedFromSupplierPrice('', 'Кирпич керамический')).toBe(false);
            expect(isExcludedFromSupplierPrice('', 'Цена поставщика на арматуру')).toBe(false);
        });

        it('пустой текст считается исключением', () => {
            expect(isExcludedFromSupplierPrice('', '')).toBe(true);
        });

        it('список исключений не пустой', () => {
            expect(SUPPLIER_PRICE_EXCLUSIONS.length).toBeGreaterThan(5);
            expect(SUPPLIER_PRICE_EXCLUSIONS).toContain('итого');
            expect(SUPPLIER_PRICE_EXCLUSIONS).toContain('зп');
        });
    });

    describe('isSupplierPricePosition', () => {
        it('распознаёт цену поставщика: есть №, нет шифра, не служебная строка', () => {
            expect(isSupplierPricePosition({
                positionNumber: '12',
                codeRaw: 'Материал по счёту №45',
                name: 'Арматура А500'
            })).toBe(true);
        });

        it('не распознаёт без порядкового номера', () => {
            expect(isSupplierPricePosition({
                positionNumber: '',
                codeRaw: 'Материал по счёту',
                name: 'Арматура'
            })).toBe(false);
        });

        it('не распознаёт строку с шифром расценки', () => {
            expect(isSupplierPricePosition({
                positionNumber: '5',
                codeRaw: '06.01-01-001',
                name: 'Земляные работы'
            })).toBe(false);
        });

        it('не распознаёт итоговые строки', () => {
            expect(isSupplierPricePosition({
                positionNumber: '99',
                codeRaw: '—',
                name: 'Итого по разделу 3'
            })).toBe(false);
        });

        it('не распознаёт пустой codeRaw', () => {
            expect(isSupplierPricePosition({
                positionNumber: '7',
                codeRaw: '',
                name: 'Кирпич'
            })).toBe(false);
        });

        it('распознаёт текстовую позицию с маркером цены поставщика', () => {
            expect(isSupplierPricePosition({
                positionNumber: '3',
                codeRaw: 'цена поставщика',
                name: 'Песок речной'
            })).toBe(true);
        });
    });
});
