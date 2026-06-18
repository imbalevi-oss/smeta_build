// modules/reports.js

import { AppState } from './state.js';
import { showSuccess, showError } from './ui-notifications.js';

export function generateFullReport() {
    if (!AppState.lastSessionId) {
        showError('Нет данных для отчета');
        return;
    }
    window.open(`/api/report/${AppState.lastSessionId}/html`, '_blank');
}
1.49-9201-1-3/1
function getEffectiveActualCoefficient(item) {
    let actual = item.actualCoefficient ?? item.actual_coefficient;
    if (actual !== null && actual !== undefined && actual !== 1) {
        return actual;
    }
    return 1;
}
/*   это вариант без доп фильтров на мусор и на 0.9
export async function copyFilteredCodes() {
    const currentResults = AppState.currentResults || [];

    if (!currentResults.length) {
        showError('Нет данных для копирования');
        return;
    }

    try {
        const currentDateTime = new Date().toLocaleString('ru-RU', {
            timeZone: 'Europe/Moscow',
            day: '2-digit',
            month: '2-digit',
            year: 'numeric'
        });

        function getActualCoefficientIfExists(item) {
            let actual = item.actualCoefficient ?? item.actual_coefficient;
            if (actual !== null && actual !== undefined && actual !== 0 && actual !== 1) {
                return actual;
            }
            return null;
        }

        function getSpecialCodeText(code, position, actualCoefficient = null) {
            const specialCodes = {
                '1.49-9201-1-3/1': {
                    title: 'Вывоз мусора',
                    textTemplate: (coeff) => {
                        if (coeff && coeff !== 1) {
                            const coeffFormatted = coeff.toString().replace('.', ',');
                            return `    Проверьте обоснованность его применения. Необходимо проверить коэффициент, учитывающий расстояние вывоза строительного мусора, в зависимости от округа, в котором расположен объект ремонта. Коэф. = среднее расстояние перевозки отходов строительства и сноса по округам минус 1 км.
    Данные о расстоянии перевозки отходов строительства и сноса принимаются согласно приложению № 2 к письму Москомэкспертизы от 17.11.2023 № МКЭ-ОД/23-19.
`;
                        }
                        return '';
                    }
                }
            };

            for (const [key, value] of Object.entries(specialCodes)) {
                if (code === key || (code && code.includes(key))) {
                    const text = value.textTemplate(actualCoefficient);
                    if (text) {
                        return { title: value.title, text: text };
                    }
                }
            }
            return null;
        }

        function shouldShowDescription(item) {
            const matchType = item.matchType || item.match_type || '';
            
            const hideDescriptionForTypes = [
                'chapter', 'collection', 'section', 'parent', 'parent_collection'
            ];
            
            if (hideDescriptionForTypes.includes(matchType)) {
                return false;
            }
            return true;
        }

        const notAllowedCodes = currentResults.filter(item =>
            (item.status === 'Нельзя применять' || item.isRestoration) &&
            !(item.isText || item.is_text === 1)
        );

        const warningCodes = currentResults.filter(item => {
            if (item.isText || item.is_text === 1) return false;
            if (item.status === 'Нельзя применять' || item.isRestoration) return false;
            
            const actual = getActualCoefficientIfExists(item);
            const expected = item.expectedCoefficient ?? item.expected_coefficient ?? 1;
            
            // Есть реальный коэффициент больше 1
            if (actual !== null && actual > 1) return true;
            
            // Коэффициента нет, но ожидается не 1
            if (actual === null && expected !== 1) return true;
            
            // Статус "Обратите внимание" И коэффициент завышен
            if (item.status === 'Обратите внимание' && actual !== null && actual > expected) return true;
            
            return false;
        });

        const textLinesCount = currentResults.filter(item =>
            item.isText || item.is_text === 1
        ).length;

        let text = `ГКУ СФК ДОНМ ${currentDateTime} проведен автоматизированный мониторинг применения сметных нормативов в сметах, прилагаемых к контрактам. По итогам проведенного мониторинга по контракту от ________ № _______ на _________________ в сметной документации выявлены следующие недостатки с признаками «Нельзя применить», «Требует внимания», «Дополнительное замечание»:

`;

        // ==================== БЛОК «Нельзя применять» ====================
        if (notAllowedCodes.length > 0) {
            text += `Признак «Нельзя применить»
Неправомерное применение для объектов отрасли «Образование» стоимостных нормативов, разработанных для объектов, к которым установлены специальные эксплуатационные требования, связанные с их функциональным назначением и конструктивным решением, включая объекты культурного наследия.

`;
            for (let i = 0; i < notAllowedCodes.length; i++) {
                const item = notAllowedCodes[i];
                const code = item.extractedCode || item.code || '—';
                const position = item.positionNumber || item.position_number || '—';
                const actual = getActualCoefficientIfExists(item);
                const special = getSpecialCodeText(code, position, actual);
                
                let line = `${i+1}. Шифр: ${code} (позиция ${position})`;
                if (special && special.text) {
                    line += `\n    ${special.text}`;
                } else {
                    let fullDescription = item.description || item.dbDescription || '';
                    if (fullDescription && fullDescription !== '—') {/*
                        let cleanDesc = fullDescription.replace().replace(/\s+/g, ' ').trim();
                        if (cleanDesc) line += `\n    ${cleanDesc}`;
                    }
                }
                text += line + '\n';
            }
        }

        // ==================== БЛОК «Требует внимания» ====================
        if (warningCodes.length > 0) {
            if (notAllowedCodes.length > 0) {
                text += '\n';
            }
            
            text += `Признак «Требует внимания»
Информация о необходимости проверки корректности и обоснования применения к стоимостным нормативам повышающих (и/или понижающих) коэффициентов, с учетом условий производства работ и необходимости их обоснования.

`;
            for (let i = 0; i < warningCodes.length; i++) {
                const item = warningCodes[i];
                const code = item.extractedCode || item.code || '—';
                const position = item.positionNumber || item.position_number || '—';
                const actual = getActualCoefficientIfExists(item);
                
                let line = `${i+1}. Шифр: ${code} (позиция ${position})`;
                
                if (actual !== null) {
                    const actualFormatted = actual.toString().replace('.', ',');
                    line += `- в смете применён коэффициент ${actualFormatted}`;
                }
                
                text += line + '\n';
                
                const special = getSpecialCodeText(code, position, actual);
                
                if (special && special.text) {
                    text += `    ${special.text}\n`;
                } else {
                    const shouldShow = shouldShowDescription(item);
                    
                    if (shouldShow) {
                        let dbDescription = item.dbDescription || item.description || '';
                        let cleanDesc = dbDescription.replace().replace(/\s+/g, ' ').trim();
                        
                        if (cleanDesc && cleanDesc !== '—' && cleanDesc !== '') {
                            text += `    ${cleanDesc}\n`;
                        }
                    }
                }
            }
            text += '\n';
        }

        // ==================== БЛОК «Дополнительное замечание» ====================
        if (textLinesCount > 0) {
            if (notAllowedCodes.length > 0 || warningCodes.length > 0) {
                text += '\n';
            }
            text += `Признак «Дополнительное замечание»
    Информация о включении в сметную документацию материальных ресурсов «по цене поставщика». В сметной документации обнаружено ${textLinesCount} позиций, сформированных «по цене поставщика»
    Заказчику необходимо дополнительно проверить в открытых источниках информацию об актуальной рыночной стоимости материальных ресурсов «по цене поставщика» (с учетом положений Распоряжения Правительства Москвы от 16.05.2014 № 242-РП «Об утверждении Методических рекомендаций по применению методов определения начальной (максимальной) цены контракта, цены контракта, заключаемого с единственным поставщиком (подрядчиком, исполнителем), начальной цены единицы товара, работы, услуги»).
    
    `;
        }

        text += `В связи с вышеизложенным Учреждению необходимо:

`;
        let пункт = 1;

        if (notAllowedCodes.length > 0) {
            text += `${пункт}. По признаку «Нельзя применить» в течение трех рабочих дней с даты получения данного письма рассчитать с учетом полученных замечаний стоимость работ по позициям сметы, указанным в данном письме, и направить предварительный расчет стоимости работ по таким позициям сметы в ГКУ СФК ДОНМ по форме, прилагаемой к письму.

`;
            пункт++;
        }

        if (warningCodes.length > 0) {
            text += `${пункт}. По признаку «Требует внимания» в течение трех рабочих дней обосновать/подтвердить применение/неприменение повышающих/понижающих коэффициентов, и в случае исправления расчётов стоимости работ направить предварительный расчет стоимости работ по таким позициям сметы в ГКУ СФК ДОНМ по форме, прилагаемой к письму.

`;
            пункт++;
        }

        text += `${пункт}. Учесть выявленные недостатки при приемке и оплате работ по контракту.

`;
        пункт++;

        text += `${пункт}. Предоставить в ГКУ СФК ДОНМ информацию о принятых мерах и результатах приемки работ по контракту.`;

        if (navigator.clipboard && window.isSecureContext) {
            await navigator.clipboard.writeText(text);
        } else {
            const textarea = document.createElement('textarea');
            textarea.value = text;
            textarea.style.position = 'fixed';
            textarea.style.top = '-9999px';
            textarea.style.left = '-9999px';
            document.body.appendChild(textarea);
            textarea.select();
            document.execCommand('copy');
            document.body.removeChild(textarea);
        }

        const totalIssues = notAllowedCodes.length + warningCodes.length;
        showSuccess(`Письмо скопировано в буфер обмена (проблем: ${totalIssues}, цена поставщика: ${textLinesCount})`);

    } catch (err) {
        console.error('Ошибка копирования:', err);
        showError('Не удалось скопировать текст');
    }
}
*/



export async function copyFilteredCodes() {
    // 🔥 БЕРЁМ ВСЕ ПОЗИЦИИ из detailedPositionsData
    const allPositions = AppState.detailedPositionsData || [];
    
    if (!allPositions.length) {
        showError('Нет данных для копирования');
        return;
    }

    try {
        const currentDateTime = new Date().toLocaleString('ru-RU', {
            timeZone: 'Europe/Moscow',
            day: '2-digit',
            month: '2-digit',
            year: 'numeric'
        });

        // ========== ФУНКЦИЯ ПОЛУЧЕНИЯ КОЭФФИЦИЕНТА ==========
        function getActualCoefficientIfExists(item) {
            let actual = item.actualCoefficient ?? item.actual_coefficient;
            if (actual !== null && actual !== undefined && actual !== 0 && actual !== 1) {
                return actual;
            }
            return null;
        }

        // ========== ФУНКЦИЯ ПРОВЕРКИ, ЯВЛЯЕТСЯ ЛИ ОПИСАНИЕ ЗАГОЛОВКОМ СБОРНИКА/ГЛАВЫ ==========
        function isHeadingDescription(description) {
            if (!description || description === '—') return false;
            
            const lowerDesc = description.toLowerCase();
            
            // Паттерны для заголовков сборников и глав
            const headingPatterns = [
                /^глава\s+\d+/i,           // "Глава 1", "глава 2" и т.д.
                /^лава\s+\d+/i,            // "лава 1" (с опечаткой)
                /^сборник\s+\d+/i,         // "Сборник 10", "Сборник 1"
                /^раздел\s+\d+/i,          // "Раздел 1"
                /^часть\s+\d+/i,           // "Часть 1"
                /^отдел\s+\d+/i,           // "Отдел 1"
                /^таблица\s+\d+/i,         // "Таблица 1"
                /^приложение\s+\d+/i,      // "Приложение 1"
                /^\.\s*глава\s+\d+/i,      // ". Глава 1"
                /^\.\s*лава\s+\d+/i,       // ". лава 1"
                /^\.\s*сборник\s+\d+/i     // ". Сборник 10"
            ];
            
            // Проверяем начало строки (первые 60 символов обычно достаточно)
            const startOfDesc = lowerDesc.substring(0, 60);
            
            for (const pattern of headingPatterns) {
                if (pattern.test(startOfDesc)) {
                    return true;
                }
            }
            
            // Дополнительная проверка: если строка короткая и содержит ключевые слова
            const shortHeadingKeywords = ['глава', 'лава', 'сборник', 'раздел', 'часть', 'отдел'];
            const words = lowerDesc.split(/\s+/).filter(w => w.length > 0);
            
            if (words.length <= 5) { // Короткая строка
                for (const keyword of shortHeadingKeywords) {
                    if (lowerDesc.includes(keyword) && /\d/.test(lowerDesc)) { // есть цифра
                        return true;
                    }
                }
            }
            
            return false;
        }

        // ========== ПРОВЕРКА НАЛИЧИЯ КОДА 1.50 (ТОЛЬКО ТОЧНЫЕ СОВПАДЕНИЯ) ==========
        const code150ExactList = [
            '1.50-3203-33-1/1',
            '1.50-3203-33-2/1',
            '1.50-3203-32-1/1',
            '1.50-3203-32-2/1',
            '1.50-3203-35-1/1',
            '1.50-3203-35-2/1'
        ];

        const hasCode150 = allPositions.some(item => {
            const code = item.extractedCode || item.code || '';
            return code150ExactList.includes(code);
        });

        // ========== ОТЛАДКА ==========
        console.log('===== ДЕБАГ КОПИРОВАНИЯ =====');
        console.log('Есть точный код 1.50 в смете:', hasCode150);
        console.log('Всего позиций в allPositions:', allPositions.length);

        // ========== МАССИВЫ ДЛЯ ПРОВЕРКИ КОДОВ 1.13 ==========
        const code113Prefixes = [
            // 1.13-3103 (21 код)
            '1.13-3103-1', '1.13-3103-2', '1.13-3103-3', '1.13-3103-4', '1.13-3103-5',
            '1.13-3103-6', '1.13-3103-7', '1.13-3103-8', '1.13-3103-9', '1.13-3103-10',
            '1.13-3103-11', '1.13-3103-12', '1.13-3103-13', '1.13-3103-14', '1.13-3103-15',
            '1.13-3103-16', '1.13-3103-17', '1.13-3103-18', '1.13-3103-19', '1.13-3103-20',
            '1.13-3103-21',
            // 1.13-3101 (8 кодов)
            '1.13-3101-1', '1.13-3101-2', '1.13-3101-3', '1.13-3101-4',
            '1.13-3101-5', '1.13-3101-6', '1.13-3101-7', '1.13-3101-8',
            // Остальные
            '1.13-3503-1', '1.13-3503-3', '1.13-3603-2', '1.13-3603-22',
            '1.13-3501-1', '1.13-3501-2'
        ];

        const code113ExactList = [
            '1.13-3101-8-1/1',
            '1.13-3101-7-8/1',
            '1.13-3101-7-7/1',
            '1.13-3101-7-6/1',
            '1.13-3101-7-5/1',
            '1.13-3101-7-4/1',
            '1.13-3101-7-3/1',
            '1.13-3101-7-2/1',
            '1.13-3101-7-1/1',
            '1.13-3101-6-4/1',
            '1.13-3101-6-3/1',
            '1.13-3101-6-2/1',
            '1.13-3101-5-6/1',
            '1.13-3101-5-5/1',
            '1.13-3101-5-4/1',
            '1.13-3101-5-3/1',
            '1.13-3101-5-2/1',
            '1.13-3101-5-1/1',
            '1.13-3101-4-6/1',
            '1.13-3101-4-5/1',
            '1.13-3101-4-4/1',
            '1.13-3101-4-3/1',
            '1.13-3101-4-2/1',
            '1.13-3101-4-1/1',
            '1.13-3101-3-12/1',
            '1.13-3101-3-11/1',
            '1.13-3101-3-10/1',
            '1.13-3101-3-9/1',
            '1.13-3101-3-8/1',
            '1.13-3101-3-7/1',
            '1.13-3101-3-6/1',
            '1.13-3101-3-5/1',
            '1.13-3101-3-4/1',
            '1.13-3101-3-3/1',
            '1.13-3101-3-2/1',
            '1.13-3101-3-1/1',
            '1.13-3101-2-6/1',
            '1.13-3101-2-5/1',
            '1.13-3101-2-4/1',
            '1.13-3101-2-3/1',
            '1.13-3101-2-2/1',
            '1.13-3101-2-1/1',
            '1.13-3101-1-12/1',
            '1.13-3101-1-11/1',
            '1.13-3101-1-10/1',
            '1.13-3101-1-9/1',
            '1.13-3101-1-8/1',
            '1.13-3101-1-7/1',
            '1.13-3101-1-6/1',
            '1.13-3101-1-5/1',
            '1.13-3101-1-4/1',
            '1.13-3101-1-3/1',
            '1.13-3101-1-2/1',
            '1.13-3101-1-1/1',
            '1.13-3603-22-1/1',
            '1.13-3603-2-1/1',
            '1.13-3501-1-6/2',
            '1.13-3501-1-6/1',
            '1.13-3501-1-5/1',
            '1.13-3501-1-4/2',
            '1.13-3501-1-4/1',
            '1.13-3501-1-3/2',
            '1.13-3501-1-3/1',
            '1.13-3501-1-2/2',
            '1.13-3501-1-2/1',
            '1.13-3501-1-1/2',
            '1.13-3501-1-1/1',
            '1.13-3503-3-4/2',
            '1.13-3503-3-4/1',
            '1.13-3503-3-3/2',
            '1.13-3503-3-3/1',
            '1.13-3503-3-2/2',
            '1.13-3503-3-2/1',
            '1.13-3503-3-1/2',
            '1.13-3503-3-1/1',
            '1.13-3501-2-1/2',
            '1.13-3501-2-1/1',
            '1.13-3503-1-2/2',
            '1.13-3503-1-2/1',
            '1.13-3503-1-1/2',
            '1.13-3503-1-1/1',
            '1.13-3103-1-1/1', '1.13-3103-1-2/1', '1.13-3103-1-3/1', '1.13-3103-1-4/1',
            '1.13-3103-1-5/1', '1.13-3103-1-6/1', '1.13-3103-1-7/1', '1.13-3103-1-8/1',
            '1.13-3103-1-9/1', '1.13-3103-1-10/1', '1.13-3103-1-11/1', '1.13-3103-1-12/1',
            '1.13-3103-2-1/1', '1.13-3103-2-2/1', '1.13-3103-2-3/1', '1.13-3103-2-4/1',
            '1.13-3103-2-5/1', '1.13-3103-2-6/1', '1.13-3103-2-7/1', '1.13-3103-2-8/1',
            '1.13-3103-2-9/1', '1.13-3103-2-10/1', '1.13-3103-2-11/1', '1.13-3103-2-12/1',
            '1.13-3103-3-1/1', '1.13-3103-3-2/1', '1.13-3103-3-3/1',
            '1.13-3103-4-1/1', '1.13-3103-4-2/1',
            '1.13-3103-5-1/1', '1.13-3103-5-2/1',
            '1.13-3103-6-1/1', '1.13-3103-6-2/1', '1.13-3103-6-3/1', '1.13-3103-6-4/1',
            '1.13-3103-6-5/1', '1.13-3103-6-6/1', '1.13-3103-6-7/1',
            '1.13-3103-7-1/1',
            '1.13-3103-8-1/1', '1.13-3103-8-2/1',
            '1.13-3103-9-1/1', '1.13-3103-9-2/1', '1.13-3103-9-3/1', '1.13-3103-9-4/1',
            '1.13-3103-10-1/1', '1.13-3103-10-2/1', '1.13-3103-10-3/1', '1.13-3103-10-4/1',
            '1.13-3103-11-1/1', '1.13-3103-11-2/1', '1.13-3103-11-3/1', '1.13-3103-11-4/1',
            '1.13-3103-11-5/1', '1.13-3103-11-6/1',
            '1.13-3103-12-1/1', '1.13-3103-12-2/1', '1.13-3103-12-3/1', '1.13-3103-12-4/1',
            '1.13-3103-12-5/1', '1.13-3103-12-6/1',
            '1.13-3103-13-1/1', '1.13-3103-13-2/1', '1.13-3103-13-3/1', '1.13-3103-13-4/1',
            '1.13-3103-13-5/1', '1.13-3103-13-6/1',
            '1.13-3103-14-1/1', '1.13-3103-14-2/1', '1.13-3103-14-3/1', '1.13-3103-14-4/1',
            '1.13-3103-16-1/1', '1.13-3103-16-2/1',
            '1.13-3103-17-1/1', '1.13-3103-17-2/1', '1.13-3103-17-3/1', '1.13-3103-17-4/1',
            '1.13-3103-17-5/1', '1.13-3103-17-6/1', '1.13-3103-17-7/1', '1.13-3103-17-8/1',
            '1.13-3103-17-9/1', '1.13-3103-17-10/1', '1.13-3103-17-11/1', '1.13-3103-17-12/1',
            '1.13-3103-19-1/1', '1.13-3103-19-2/1', '1.13-3103-19-3/1', '1.13-3103-19-4/1',
            '1.13-3103-19-5/1', '1.13-3103-19-6/1', '1.13-3103-19-7/1', '1.13-3103-19-8/1',
            '1.13-3103-19-9/1', '1.13-3103-19-10/1', '1.13-3103-19-11/1', '1.13-3103-19-12/1',
            '1.13-3103-20-1/1', '1.13-3103-20-2/1',
            '1.13-3103-21-1/1', '1.13-3103-21-2/1', '1.13-3103-21-3/1', '1.13-3103-21-4/1',
            '1.13-3103-21-5/1', '1.13-3103-21-6/1'
        ];

        // ========== ОСНОВНАЯ ФУНКЦИЯ ПРОВЕРКИ ==========
       function shouldIncludeCode(item) {
    const code = item.extractedCode || item.code || '';
    const actualCoeff = getActualCoefficientIfExists(item);
    
    // ========== БЛОКИРОВКА КОЭФФИЦИЕНТОВ 0.1, 0.2, 0.3 ==========
    if (actualCoeff !== null) {
        // Округляем до 1 знака после запятой для надёжности
        const roundedCoeff = Math.round(actualCoeff * 10) / 10;
        if (roundedCoeff === 0.1 || roundedCoeff === 0.2 || roundedCoeff === 0.3) {
            return false; // НЕ выводим позиции с такими коэффициентами
        }
    }
    
    // ========== 1. КОД 1.49 ==========
    if (code === '1.49-9201-1-3/1' || code.startsWith('1.49-9201-1-3/1')) {
        return actualCoeff !== null && actualCoeff > 65;
    }
    
    // ========== 2. КОЭФФИЦИЕНТ > 1 - ВСЕГДА ВЫВОДИМ ==========
    if (actualCoeff !== null && actualCoeff > 1) {
        return true;
    }
    
    // ========== 3. КОДЫ 1.13 (только из массивов) ==========
    const isCode113 = code113ExactList.includes(code) || 
                      code113Prefixes.some(prefix => code.startsWith(prefix));
    
    if (isCode113) {
        return hasCode150;
    }
    
    // ========== 4. ОСТАЛЬНЫЕ КОДЫ ==========
    if (item.isText || item.is_text === 1) return true;
    if (item.status === 'Нельзя применять' || item.isRestoration) return true;
    if (item.status === 'Обратите внимание') return true;
    
    return false;
}
        // ========== ФИЛЬТРАЦИЯ КОДОВ ==========
        const codesToInclude = allPositions.filter(shouldIncludeCode);

        // ========== ОТЛАДКА - статистика ==========
        const included113 = codesToInclude.filter(item => {
            const code = item.extractedCode || item.code || '';
            return code.startsWith('1.13');
        });
        const all113 = allPositions.filter(item => {
            const code = item.extractedCode || item.code || '';
            return code.startsWith('1.13');
        });
        console.log(`📊 1.13 в результате: ${included113.length} из ${all113.length}`);
        console.log(`📊 Всего отфильтровано позиций: ${codesToInclude.length}`);

        // ========== ФОРМИРОВАНИЕ ТЕКСТА ПИСЬМА ==========
        let text = `ГКУ СФК ДОНМ ${currentDateTime} проведен автоматизированный мониторинг применения сметных нормативов в сметах, прилагаемых к контрактам. По итогам проведенного мониторинга по контракту от ________ № _______ на _________________ в сметной документации выявлены следующие недостатки с признаками «Нельзя применить», «Требует внимания», «Возможный риск»:

`;

        // ==================== БЛОК «Нельзя применять» ====================
        const notAllowedCodes = codesToInclude.filter(item =>
            (item.status === 'Нельзя применять' || item.isRestoration) &&
            !(item.isText || item.is_text === 1)
        );

        if (notAllowedCodes.length > 0) {
            text += `Признак «Нельзя применить»
Неправомерное применение для объектов отрасли «Образование» стоимостных нормативов, разработанных для объектов, к которым установлены специальные эксплуатационные требования, связанные с их функциональным назначением и конструктивным решением, включая объекты культурного наследия.

`;
            for (let i = 0; i < notAllowedCodes.length; i++) {
                const item = notAllowedCodes[i];
                const code = item.extractedCode || item.code || '—';
                const position = item.positionNumber || item.position_number || '—';
                const actual = getActualCoefficientIfExists(item);
                
                let line = `${i+1}. Шифр: ${code} (позиция ${position})`;
                if (actual !== null && actual > 1) {
                    line += ` - применённый коэффициент ${actual.toString().replace('.', ',')}`;
                }
                
                let fullDescription = item.description || item.dbDescription || '';
                if (fullDescription && fullDescription !== '—') {
                    let cleanDesc = fullDescription.replace(/^[⚠️✅ℹ️❌📝]\s*/, '').replace(/\s+/g, ' ').trim();
                    // Пропускаем, если это заголовок сборника или главы
                    if (cleanDesc && !isHeadingDescription(cleanDesc)) {
                        line += `\n    ${cleanDesc}`;
                    }
                }
                text += line + '\n';
            }
        }

        // ==================== БЛОК «Требует внимания» ====================
        const warningCodes = codesToInclude.filter(item => {
            if (item.isText || item.is_text === 1) return false;
            if (item.status === 'Нельзя применять' || item.isRestoration) return false;
            if (item.status === 'Обратите внимание') return true;
            return false;
        });

        if (warningCodes.length > 0) {
            if (notAllowedCodes.length > 0) text += '\n';
            
            text += `Признак «Требует внимания»
Проверить обоснованность применения к стоимостным нормативам повышающих (и/или понижающих) коэффициентов, с учетом условий производства работ:

`;
            for (let i = 0; i < warningCodes.length; i++) {
                const item = warningCodes[i];
                const code = item.extractedCode || item.code || '—';
                const position = item.positionNumber || item.position_number || '—';
                const actual = getActualCoefficientIfExists(item);
                
                let line = `${i+1}. Шифр: ${code} (позиция ${position})`;
                
                if (actual !== null) {
                    const actualFormatted = actual.toString().replace('.', ',');
                    line += ` - применённый коэффициент ${actualFormatted}`;
                }
                
                let dbDescription = item.dbDescription || item.description || '';
                let cleanDesc = dbDescription.replace(/^[⚠️✅ℹ️❌📝]\s*/, '').replace(/\s+/g, ' ').trim();
                // Пропускаем, если это заголовок сборника или главы
                if (cleanDesc && cleanDesc !== '—' && cleanDesc !== '' && !isHeadingDescription(cleanDesc)) {
                    line += `\n    ${cleanDesc}`;
                }
                text += line + '\n';
            }
            text += '\n';
        }

        // ==================== БЛОК «Возможный риск» ====================
        const textLinesCount = codesToInclude.filter(item =>
            item.isText || item.is_text === 1
        ).length;

        if (textLinesCount > 0) {
            if (notAllowedCodes.length > 0 || warningCodes.length > 0) text += '\n';
            text += `Признак «Возможный риск»
    В сметной документации обнаружено ${textLinesCount} позиций, сформированных «по цене поставщика».
    Заказчику необходимо дополнительно проверить в открытых источниках информацию об актуальной рыночной стоимости материальных ресурсов «по цене поставщика» (с учетом положений распоряжения Правительства Москвы от 16.05.2014 № 242-РП). В случае выявления завышения стоимости материального ресурса более чем на 25%, рекомендуется рассмотреть возможность снижения стоимости материального ресурса на основании п. 1 ч. 1 ст. 95 Закона о контрактной системе.
    `;
        }

       // ==================== ЗАКЛЮЧЕНИЕ ====================
// ==================== ЗАКЛЮЧЕНИЕ ====================
const hasNotAllowedOrWarning = notAllowedCodes.length > 0 || warningCodes.length > 0;
const hasOnlyPriceSupplier = textLinesCount > 0 && !hasNotAllowedOrWarning;

if (hasNotAllowedOrWarning) {
    // Полный текст с "В связи с вышеизложенным..."
    text += `В связи с вышеизложенным Учреждению необходимо:

`;
    let пункт = 1;

    if (notAllowedCodes.length > 0) {
        text += `${пункт}. По признаку «Нельзя применить» в течение трех рабочих дней с даты получения данного письма рассчитать с учетом полученных замечаний стоимость работ по позициям сметы, указанным в данном письме, и направить предварительный расчет стоимости работ по таким позициям сметы в ГКУ СФК ДОНМ по форме, прилагаемой к письму.

`;
        пункт++;
    }

    if (warningCodes.length > 0) {
        text += `${пункт}. По признаку «Требует внимания» обосновать/подтвердить применение/неприменение повышающих/понижающих коэффициентов, и в случае исправления расчётов стоимости работ направить предварительный расчет стоимости работ по таким позициям сметы в ГКУ СФК ДОНМ по форме, прилагаемой к письму.

`;
        пункт++;
    }

    // Пункт 3 — Учесть недостатки
    text += `${пункт}. Учесть выявленные недостатки при приемке и оплате работ по контракту.

`;
    пункт++;

    // Пункт 4 — Предоставить информацию о принятых мерах
    text += `${пункт}. Предоставить в ГКУ СФК ДОНМ в течение 3-х рабочих дней информацию о принятых мерах.
        
`;
    пункт++;
       
    text += `${пункт}. После осуществления приемки выполненных работ по контракту предоставить в течение 3-х рабочих дней в ГКУ СФК ДОНМ акты о приемке выполненных работ по форме КС-2.\n`;
    
    text += '\n';
    text += `Приложение: Форма для заполнения в формате EXCEL.`;
    
    
} else if (hasOnlyPriceSupplier) {
    // Если олько по цене поставщика — один пункт
    text += ` В связи с вышеизложенным Учреждению необходимо предоставить в ГКУ СФК ДОНМ в течение 3-х рабочих дней информацию о принятых мерах.
        
`;
}

        // ==================== КОПИРОВАНИЕ В БУФЕР ====================
        if (navigator.clipboard && window.isSecureContext) {
            await navigator.clipboard.writeText(text);
        } else {
            const textarea = document.createElement('textarea');
            textarea.value = text;
            textarea.style.position = 'fixed';
            textarea.style.top = '-9999px';
            textarea.style.left = '-9999px';
            document.body.appendChild(textarea);
            textarea.select();
            document.execCommand('copy');
            document.body.removeChild(textarea);
        }

        const totalIssues = notAllowedCodes.length + warningCodes.length;
        showSuccess(`Письмо скопировано в буфер обмена (проблем: ${totalIssues}, цена поставщика: ${textLinesCount})`);

    } catch (err) {
        console.error('Ошибка копирования:', err);
        showError('Не удалось скопировать текст');
    }
}
export async function exportToWord() {
    const allPositions = AppState.detailedPositionsData || [];
    
    if (!allPositions.length) {
        showError('Нет данных для экспорта');
        return;
    }

    try {
        const currentDateTime = new Date().toLocaleString('ru-RU', {
            timeZone: 'Europe/Moscow',
            day: '2-digit',
            month: '2-digit',
            year: 'numeric'
        });

        // ========== ЗАГРУЗКА ЛОГОТИПА ==========
        let logoImageBuffer = null;
        
        try {
            // Ищем letter.png в разных возможных местах
            const logoPaths = [
                '/images/letter.png',
                '/letter.png',
                './letter.png',
                '../letter.png',
                '/assets/letter.png',
                '/img/letter.png'
            ];
            
            for (const path of logoPaths) {
                try {
                    const response = await fetch(path);
                    if (response.ok) {
                        const blob = await response.blob();
                        logoImageBuffer = await blob.arrayBuffer();
                        console.log(`✅ Логотип загружен: ${path}`);
                        break;
                    }
                } catch (err) {
                    // продолжаем пробовать
                }
            }
            
            if (!logoImageBuffer) {
                console.warn('⚠️ Логотип letter.png не найден, работаем без него');
            }
        } catch (err) {
            console.warn('Ошибка загрузки логотипа:', err);
        }

        // ========== ФУНКЦИИ ФИЛЬТРАЦИИ (из copyFilteredCodes) ==========
        function getActualCoefficientIfExists(item) {
            let actual = item.actualCoefficient ?? item.actual_coefficient;
            if (actual !== null && actual !== undefined && actual !== 0 && actual !== 1) return actual;
            return null;
        }

        function isHeadingDescription(description) {
            if (!description || description === '—') return false;
            const lowerDesc = description.toLowerCase();
            const headingPatterns = [
                /^глава\s+\d+/i, /^лава\s+\d+/i, /^сборник\s+\d+/i,
                /^раздел\s+\d+/i, /^часть\s+\d+/i, /^отдел\s+\d+/i,
                /^таблица\s+\d+/i, /^приложение\s+\d+/i,
                /^\.\s*глава\s+\d+/i, /^\.\s*лава\s+\d+/i, /^\.\s*сборник\s+\d+/i
            ];
            const startOfDesc = lowerDesc.substring(0, 60);
            for (const pattern of headingPatterns) {
                if (pattern.test(startOfDesc)) return true;
            }
            const shortHeadingKeywords = ['глава', 'лава', 'сборник', 'раздел', 'часть', 'отдел'];
            const words = lowerDesc.split(/\s+/).filter(w => w.length > 0);
            if (words.length <= 5) {
                for (const keyword of shortHeadingKeywords) {
                    if (lowerDesc.includes(keyword) && /\d/.test(lowerDesc)) return true;
                }
            }
            return false;
        }

        const code150ExactList = [
            '1.50-3203-33-1/1', '1.50-3203-33-2/1', '1.50-3203-32-1/1',
            '1.50-3203-32-2/1', '1.50-3203-35-1/1', '1.50-3203-35-2/1'
        ];
        
        const hasCode150 = allPositions.some(item => {
            const code = item.extractedCode || item.code || '';
            return code150ExactList.includes(code);
        });

        const code113Prefixes = [
            '1.13-3103-1', '1.13-3103-2', '1.13-3103-3', '1.13-3103-4', '1.13-3103-5',
            '1.13-3103-6', '1.13-3103-7', '1.13-3103-8', '1.13-3103-9', '1.13-3103-10',
            '1.13-3103-11', '1.13-3103-12', '1.13-3103-13', '1.13-3103-14', '1.13-3103-15',
            '1.13-3103-16', '1.13-3103-17', '1.13-3103-18', '1.13-3103-19', '1.13-3103-20',
            '1.13-3103-21', '1.13-3101-1', '1.13-3101-2', '1.13-3101-3', '1.13-3101-4',
            '1.13-3101-5', '1.13-3101-6', '1.13-3101-7', '1.13-3101-8', '1.13-3503-1',
            '1.13-3503-3', '1.13-3603-2', '1.13-3603-22', '1.13-3501-1', '1.13-3501-2'
        ];

        const code113ExactList = [
            '1.13-3101-8-1/1', '1.13-3101-7-8/1', '1.13-3101-7-7/1', '1.13-3101-7-6/1',
            '1.13-3101-7-5/1', '1.13-3101-7-4/1', '1.13-3101-7-3/1', '1.13-3101-7-2/1',
            '1.13-3101-7-1/1', '1.13-3101-6-4/1', '1.13-3101-6-3/1', '1.13-3101-6-2/1',
            '1.13-3101-5-6/1', '1.13-3101-5-5/1', '1.13-3101-5-4/1', '1.13-3101-5-3/1',
            '1.13-3101-5-2/1', '1.13-3101-5-1/1', '1.13-3101-4-6/1', '1.13-3101-4-5/1',
            '1.13-3101-4-4/1', '1.13-3101-4-3/1', '1.13-3101-4-2/1', '1.13-3101-4-1/1',
            '1.13-3101-3-12/1', '1.13-3101-3-11/1', '1.13-3101-3-10/1', '1.13-3101-3-9/1',
            '1.13-3101-3-8/1', '1.13-3101-3-7/1', '1.13-3101-3-6/1', '1.13-3101-3-5/1',
            '1.13-3101-3-4/1', '1.13-3101-3-3/1', '1.13-3101-3-2/1', '1.13-3101-3-1/1'
        ];

        function shouldIncludeCode(item) {
            const code = item.extractedCode || item.code || '';
            const actualCoeff = getActualCoefficientIfExists(item);
            
            if (actualCoeff !== null) {
                const roundedCoeff = Math.round(actualCoeff * 10) / 10;
                if (roundedCoeff === 0.1 || roundedCoeff === 0.2 || roundedCoeff === 0.3) return false;
            }
            
            if (code === '1.49-9201-1-3/1' || code.startsWith('1.49-9201-1-3/1')) {
                return actualCoeff !== null && actualCoeff > 65;
            }
            
            if (actualCoeff !== null && actualCoeff > 1) return true;
            
            const isCode113 = code113ExactList.includes(code) || 
                              code113Prefixes.some(prefix => code.startsWith(prefix));
            if (isCode113) return hasCode150;
            
            if (item.isText || item.is_text === 1) return true;
            if (item.status === 'Нельзя применять' || item.isRestoration) return true;
            if (item.status === 'Обратите внимание') return true;
            
            return false;
        }

        // ========== ФИЛЬТРАЦИЯ ==========
        const codesToInclude = allPositions.filter(shouldIncludeCode);
        
        const notAllowedCodes = codesToInclude.filter(item =>
            (item.status === 'Нельзя применять' || item.isRestoration) &&
            !(item.isText || item.is_text === 1)
        );
        
        const warningCodes = codesToInclude.filter(item => {
            if (item.isText || item.is_text === 1) return false;
            if (item.status === 'Нельзя применять' || item.isRestoration) return false;
            if (item.status === 'Обратите внимание') return true;
            return false;
        });
        
        const textLinesCount = codesToInclude.filter(item =>
            item.isText || item.is_text === 1
        ).length;

        // ========== ФОРМИРУЕМ ТЕКСТ ==========
        let bodyText = `ГКУ СФК ДОНМ ${currentDateTime} проведен автоматизированный мониторинг применения сметных нормативов в сметах, прилагаемых к контрактам. По итогам проведенного мониторинга по контракту от ________ № _______ на _________________ в сметной документации выявлены следующие недостатки с признаками «Нельзя применить», «Требует внимания», «Возможный риск»:

`;

        // Блок «Нельзя применять»
        if (notAllowedCodes.length > 0) {
            bodyText += `Признак «Нельзя применить»
Неправомерное применение для объектов отрасли «Образование» стоимостных нормативов, разработанных для объектов, к которым установлены специальные эксплуатационные требования, связанные с их функциональным назначением и конструктивным решением, включая объекты культурного наследия.

`;
            for (let i = 0; i < notAllowedCodes.length; i++) {
                const item = notAllowedCodes[i];
                const code = item.extractedCode || item.code || '—';
                const position = item.positionNumber || item.position_number || '—';
                const actual = getActualCoefficientIfExists(item);
                
                let line = `${i+1}. Шифр: ${code} (позиция ${position})`;
                if (actual !== null && actual > 1) {
                    line += ` - применённый коэффициент ${actual.toString().replace('.', ',')}`;
                }
                
                let fullDescription = item.description || item.dbDescription || '';
                if (fullDescription && fullDescription !== '—') {
                    let cleanDesc = fullDescription.replace(/^[⚠️✅ℹ️❌📝]\s*/, '').replace(/\s+/g, ' ').trim();
                    if (cleanDesc && !isHeadingDescription(cleanDesc)) {
                        line += `\n    ${cleanDesc}`;
                    }
                }
                bodyText += line + '\n';
            }
        }

        // Блок «Требует внимания»
        if (warningCodes.length > 0) {
            if (notAllowedCodes.length > 0) bodyText += '\n';
            bodyText += `Признак «Требует внимания»
Проверить обоснованность применения к стоимостным нормативам повышающих (и/или понижающих) коэффициентов, с учетом условий производства работ:

`;
            for (let i = 0; i < warningCodes.length; i++) {
                const item = warningCodes[i];
                const code = item.extractedCode || item.code || '—';
                const position = item.positionNumber || item.position_number || '—';
                const actual = getActualCoefficientIfExists(item);
                
                let line = `${i+1}. Шифр: ${code} (позиция ${position})`;
                if (actual !== null) {
                    line += ` - применённый коэффициент ${actual.toString().replace('.', ',')}`;
                }
                
                let dbDescription = item.dbDescription || item.description || '';
                let cleanDesc = dbDescription.replace(/^[⚠️✅ℹ️❌📝]\s*/, '').replace(/\s+/g, ' ').trim();
                if (cleanDesc && cleanDesc !== '—' && cleanDesc !== '' && !isHeadingDescription(cleanDesc)) {
                    line += `\n    ${cleanDesc}`;
                }
                bodyText += line + '\n';
            }
            bodyText += '\n';
        }

        // Блок «Возможный риск»
        if (textLinesCount > 0) {
            if (notAllowedCodes.length > 0 || warningCodes.length > 0) bodyText += '\n';
            bodyText += `Признак «Возможный риск»
    В сметной документации обнаружено ${textLinesCount} позиций, сформированных «по цене поставщика»
    Заказчику необходимо дополнительно проверить в открытых источниках информацию об актуальной рыночной стоимости материальных ресурсов «по цене поставщика» (с учетом положений распоряжения Правительства Москвы от 16.05.2014 № 242-РП). В случае выявления завышения стоимости материального ресурса более чем на 25%, рекомендуется рассмотреть возможность снижения стоимости материального ресурса на основании п. 1 ч. 1 ст. 95 Закона о контрактной системе.
    
    `;
        }

        // Заключение
        bodyText += `В связи с вышеизложенным Учреждению необходимо:

`;
        let пункт = 1;
        if (notAllowedCodes.length > 0) {
            bodyText += `${пункт}. По признаку «Нельзя применить» в течение трех рабочих дней с даты получения данного письма рассчитать с учетом полученных замечаний стоимость работ по позициям сметы, указанным в данном письме, и направить предварительный расчет стоимости работ по таким позициям сметы в ГКУ СФК ДОНМ по форме, прилагаемой к письму.

`;
            пункт++;
        }
        if (warningCodes.length > 0) {
            bodyText += `${пункт}. По признаку «Требует внимания» обосновать/подтвердить применение/неприменение повышающих/понижающих коэффициентов, и в случае исправления расчётов стоимости работ направить предварительный расчет стоимости работ по таким позициям сметы в ГКУ СФК ДОНМ по форме, прилагаемой к письму.

`;
            пункт++;
        }
        bodyText += `${пункт}. Учесть выявленные недостатки при приемке и оплате работ по контракту.

`;
        пункт++;
        bodyText += `${пункт}. Предоставить в ГКУ СФК ДОНМ в течение 3-х рабочих дней информацию о принятых мерах.
        
`;
        пункт++;
        bodyText += `${пункт}. После осуществления приемки выполненных работ по контракту предоставить в течение 3-х рабочих дней в ГКУ СФК ДОНМ акты о приемке выполненных работ по форме КС-2 в формате EXCEL.`;

        // ========== СОЗДАЁМ DOCX ==========
      if (!window.docx) {
    throw new Error('Библиотека docx не загружена. Проверьте подключение скрипта.');
}

const { Document, Packer, Paragraph, TextRun, AlignmentType, ImageRun } = window.docx;

        // Формируем массив элементов документа
        const docChildren = [];

        // Добавляем логотип (если загрузился)
        if (logoImageBuffer) {
            docChildren.push(
                new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [
                        new ImageRun({
                            data: logoImageBuffer,
                            transformation: { width: 150, height: 150 },
                            type: 'png',
                        })
                    ]
                })
            );
        }

        // Добавляем шапку текстом
        docChildren.push(
            new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [new TextRun({ text: "ПРАВИТЕЛЬСТВО МОСКВЫ", bold: true, size: 28 })],
            }),
            new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [new TextRun({ text: "ДЕПАРТАМЕНТ ОБРАЗОВАНИЯ И НАУКИ ГОРОДА МОСКВЫ", bold: true, size: 24 })],
            }),
            new Paragraph({ children: [new TextRun({ text: "", break: 1 })] }),
            new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [new TextRun({ text: "ГОСУДАРСТВЕННОЕ КАЗЕННОЕ УЧРЕЖДЕНИЕ ГОРОДА МОСКВЫ", bold: true, size: 24 })],
            }),
            new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [new TextRun({ text: "СЛУЖБА ФИНАНСОВОГО КОНТРОЛЯ", bold: true, size: 24 })],
            }),
            new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [new TextRun({ text: "ДЕПАРТАМЕНТА ОБРАЗОВАНИЯ И НАУКИ ГОРОДА МОСКВЫ", bold: true, size: 24 })],
            }),
            new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [new TextRun({ text: "(ГКУ СФК ДОНМ)", bold: true, size: 24 })],
            }),
            new Paragraph({ children: [new TextRun({ text: "", break: 1 })] }),
            new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [new TextRun({ text: "ул. Большая Спасская, д. 17, Москва, 129090", size: 22 })],
            }),
            new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [new TextRun({ text: "тел.: (499) 253-00-71, e-mail: sfk@edu.mos.ru, http://sfk.dogm.mos.ru/", size: 22 })],
            }),
            new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [new TextRun({ text: "ОГРН 1037700015319 ИНН 7704191153 КПП 770801001", size: 22 })],
            }),
            new Paragraph({ children: [new TextRun({ text: "", break: 1 })] })
        );

        // Добавляем основной текст (разбиваем на параграфы)
        const bodyParagraphs = bodyText.split('\n').map(line => {
            if (line.trim() === '') {
                return new Paragraph({ children: [new TextRun({ text: "", break: 1 })] });
            }
            // Определяем жирный стиль для заголовков
            let isBold = false;
            if (line.startsWith('Признак «') || 
                line.startsWith('В связи с вышеизложенным') || 
                /^\d+\./.test(line) ||
                line.includes('ГКУ СФК ДОНМ')) {
                isBold = true;
            }
            return new Paragraph({
                children: [new TextRun({ text: line, bold: isBold, size: 24 })],
                spacing: { after: 100 }
            });
        });
        
        docChildren.push(...bodyParagraphs);

        // Добавляем подпись
        docChildren.push(
            new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [new TextRun({ text: "Чудаев И.В.", bold: true, size: 24 })],
                spacing: { before: 400 }
            })
        );

        // Создаём документ
        const doc = new Document({
            styles: {
                default: {
                    document: {
                        run: { font: "Times New Roman", size: 24 }
                    }
                }
            },
            sections: [{
                properties: {
                    page: {
                        margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 } // поля 2 см
                    }
                },
                children: docChildren
            }]
        });

        // Скачиваем
        const blob = await Packer.toBlob(doc);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Письмо_ГКУ_СФК_ДОНМ_${currentDateTime.replace(/\./g, '-')}.docx`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        showSuccess(`Документ Word успешно создан`);

    } catch (err) {
        console.error('Ошибка создания Word:', err);
        showError('Не удалось создать документ Word: ' + err.message);
    }
}

export function downloadExcelReport() {
    if (!AppState.lastSessionId) {
        showError('Нет данных для отчёта');
        return;
    }
    fetch(`/api/report/${AppState.lastSessionId}/excel`, { method: 'POST' })
        .then(response => {
            if (!response.ok) throw new Error('Ошибка генерации Excel');
            return response.blob();
        })
        .then(blob => {
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `report_${AppState.lastSessionId}.xlsx`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            window.URL.revokeObjectURL(url);
            showSuccess('Excel-отчёт скачан');
        })
        .catch(error => showError(error.message));
}
// modules/reports.js

/**
 * Копирует письмо со ВСЕХ загруженных файлов
 */
// modules/reports.js

/**
 * Копирует письмо со ВСЕХ загруженных файлов
 * Структура: шапка + по каждому файлу свои проблемы + общее заключение
 */
// modules/reports.js

/**
 * Копирует письмо со ВСЕХ загруженных файлов
 * Использует ТЕ ЖЕ правила фильтрации, что и copyFilteredCodes
 * Структура: шапка + по каждому файлу свои проблемы + общее заключение
 */
window.copyAllFilesReport = async function() {
    // Пробуем получить данные из разных источников
    let allPositions = AppState.allMultiplePositions || AppState.detailedPositionsData || [];
    let filesInfo = AppState.multipleFilesInfo || [];
    
    // Если filesInfo пустая, но есть detailedPositionsData — восстанавливаем
    if (!filesInfo.length && allPositions.length) {
        const fileNames = [...new Set(allPositions.map(p => p.fileName).filter(Boolean))];
        filesInfo = fileNames.map(name => ({
            name: name,
            positions: allPositions.filter(p => p.fileName === name),
            positionsCount: allPositions.filter(p => p.fileName === name).length,
            amount: allPositions.filter(p => p.fileName === name).reduce((sum, p) => sum + (p.totalAmount || 0), 0),
            sessionId: null,
            stats: {}
        }));
        console.log('🔄 Восстановлены filesInfo из detailedPositionsData:', filesInfo.length);
    }
    
    if (!filesInfo.length || !allPositions.length) {
        showError('Нет данных для копирования');
        return;
    }

    try {
        const currentDateTime = new Date().toLocaleString('ru-RU', {
            timeZone: 'Europe/Moscow',
            day: '2-digit',
            month: '2-digit',
            year: 'numeric'
        });

        // ========== ФУНКЦИЯ ПОЛУЧЕНИЯ КОЭФФИЦИЕНТА ==========
        function getActualCoefficientIfExists(item) {
            let actual = item.actualCoefficient ?? item.actual_coefficient;
            if (actual !== null && actual !== undefined && actual !== 0 && actual !== 1) {
                return actual;
            }
            return null;
        }

        // ========== ФУНКЦИЯ ПРОВЕРКИ, ЯВЛЯЕТСЯ ЛИ ОПИСАНИЕ ЗАГОЛОВКОМ ==========
        function isHeadingDescription(description) {
            if (!description || description === '—') return false;
            
            const lowerDesc = description.toLowerCase();
            
            const headingPatterns = [
                /^глава\s+\d+/i, /^лава\s+\d+/i, /^сборник\s+\d+/i,
                /^раздел\s+\d+/i, /^часть\s+\d+/i, /^отдел\s+\d+/i,
                /^таблица\s+\d+/i, /^приложение\s+\d+/i,
                /^\.\s*глава\s+\d+/i, /^\.\s*лава\s+\d+/i, /^\.\s*сборник\s+\d+/i
            ];
            
            const startOfDesc = lowerDesc.substring(0, 60);
            for (const pattern of headingPatterns) {
                if (pattern.test(startOfDesc)) return true;
            }
            
            const shortHeadingKeywords = ['глава', 'лава', 'сборник', 'раздел', 'часть', 'отдел'];
            const words = lowerDesc.split(/\s+/).filter(w => w.length > 0);
            
            if (words.length <= 5) {
                for (const keyword of shortHeadingKeywords) {
                    if (lowerDesc.includes(keyword) && /\d/.test(lowerDesc)) {
                        return true;
                    }
                }
            }
            
            return false;
        }

        // ========== ПРОВЕРКА НАЛИЧИЯ КОДА 1.50 ==========
        const code150ExactList = [
            '1.50-3203-33-1/1',
            '1.50-3203-33-2/1',
            '1.50-3203-32-1/1',
            '1.50-3203-32-2/1',
            '1.50-3203-35-1/1',
            '1.50-3203-35-2/1'
        ];

        const hasCode150 = allPositions.some(item => {
            const code = item.extractedCode || item.code || '';
            return code150ExactList.includes(code);
        });

        // ========== МАССИВЫ ДЛЯ ПРОВЕРКИ КОДОВ 1.13 ==========
        const code113Prefixes = [
            '1.13-3103-1', '1.13-3103-2', '1.13-3103-3', '1.13-3103-4', '1.13-3103-5',
            '1.13-3103-6', '1.13-3103-7', '1.13-3103-8', '1.13-3103-9', '1.13-3103-10',
            '1.13-3103-11', '1.13-3103-12', '1.13-3103-13', '1.13-3103-14', '1.13-3103-15',
            '1.13-3103-16', '1.13-3103-17', '1.13-3103-18', '1.13-3103-19', '1.13-3103-20',
            '1.13-3103-21',
            '1.13-3101-1', '1.13-3101-2', '1.13-3101-3', '1.13-3101-4',
            '1.13-3101-5', '1.13-3101-6', '1.13-3101-7', '1.13-3101-8',
            '1.13-3503-1', '1.13-3503-3', '1.13-3603-2', '1.13-3603-22',
            '1.13-3501-1', '1.13-3501-2'
        ];

        const code113ExactList = [
            '1.13-3101-8-1/1',
            '1.13-3101-7-8/1',
            '1.13-3101-7-7/1',
            '1.13-3101-7-6/1',
            '1.13-3101-7-5/1',
            '1.13-3101-7-4/1',
            '1.13-3101-7-3/1',
            '1.13-3101-7-2/1',
            '1.13-3101-7-1/1',
            '1.13-3101-6-4/1',
            '1.13-3101-6-3/1',
            '1.13-3101-6-2/1',
            '1.13-3101-5-6/1',
            '1.13-3101-5-5/1',
            '1.13-3101-5-4/1',
            '1.13-3101-5-3/1',
            '1.13-3101-5-2/1',
            '1.13-3101-5-1/1',
            '1.13-3101-4-6/1',
            '1.13-3101-4-5/1',
            '1.13-3101-4-4/1',
            '1.13-3101-4-3/1',
            '1.13-3101-4-2/1',
            '1.13-3101-4-1/1',
            '1.13-3101-3-12/1',
            '1.13-3101-3-11/1',
            '1.13-3101-3-10/1',
            '1.13-3101-3-9/1',
            '1.13-3101-3-8/1',
            '1.13-3101-3-7/1',
            '1.13-3101-3-6/1',
            '1.13-3101-3-5/1',
            '1.13-3101-3-4/1',
            '1.13-3101-3-3/1',
            '1.13-3101-3-2/1',
            '1.13-3101-3-1/1',
            '1.13-3101-2-6/1',
            '1.13-3101-2-5/1',
            '1.13-3101-2-4/1',
            '1.13-3101-2-3/1',
            '1.13-3101-2-2/1',
            '1.13-3101-2-1/1',
            '1.13-3101-1-12/1',
            '1.13-3101-1-11/1',
            '1.13-3101-1-10/1',
            '1.13-3101-1-9/1',
            '1.13-3101-1-8/1',
            '1.13-3101-1-7/1',
            '1.13-3101-1-6/1',
            '1.13-3101-1-5/1',
            '1.13-3101-1-4/1',
            '1.13-3101-1-3/1',
            '1.13-3101-1-2/1',
            '1.13-3101-1-1/1'
        ];

        // ========== ОСНОВНАЯ ФУНКЦИЯ ПРОВЕРКИ (ТА ЖЕ, ЧТО В copyFilteredCodes) ==========
        function shouldIncludeCode(item) {
            const code = item.extractedCode || item.code || '';
            const actualCoeff = getActualCoefficientIfExists(item);
            
            // БЛОКИРОВКА КОЭФФИЦИЕНТОВ 0.1, 0.2, 0.3
            if (actualCoeff !== null) {
                const roundedCoeff = Math.round(actualCoeff * 10) / 10;
                if (roundedCoeff === 0.1 || roundedCoeff === 0.2 || roundedCoeff === 0.3) {
                    return false;
                }
            }
            
            // 1. КОД 1.49
            if (code === '1.49-9201-1-3/1' || code.startsWith('1.49-9201-1-3/1')) {
                return actualCoeff !== null && actualCoeff > 65;
            }
            
            // 2. КОЭФФИЦИЕНТ > 1 - ВСЕГДА ВЫВОДИМ
            if (actualCoeff !== null && actualCoeff > 1) {
                return true;
            }
            
            // 3. КОДЫ 1.13 (только из массивов)
            const isCode113 = code113ExactList.includes(code) || 
                              code113Prefixes.some(prefix => code.startsWith(prefix));
            
            if (isCode113) {
                return hasCode150;
            }
            
            // 4. ОСТАЛЬНЫЕ КОДЫ
            if (item.isText || item.is_text === 1) return true;
            if (item.status === 'Нельзя применять' || item.isRestoration) return true;
            if (item.status === 'Обратите внимание') return true;
            
            return false;
        }

        // ========== ФОРМИРОВАНИЕ ПИСЬМА ==========
        let text = `ГКУ СФК ДОНМ ${currentDateTime} проведен автоматизированный мониторинг применения сметных нормативов в сметах, прилагаемых к контрактам.

По итогам проведенного мониторинга по контракту от ________ № _______ на _________________ в сметной документации выявлены следующие недостатки с признаками «Нельзя применить», «Требует внимания», «Возможный риск»:

`;

        // ================================================================
        // ========== ПРОХОДИМ ПО КАЖДОМУ ФАЙЛУ ==========
        // ================================================================
        let totalNotAllowed = 0;
        let totalWarning = 0;
        let totalTextLines = 0;
        let allFilteredPositions = [];

        for (let fileIdx = 0; fileIdx < filesInfo.length; fileIdx++) {
            const fileData = filesInfo[fileIdx];
            const positions = fileData.positions || [];
            const fileName = fileData.name;
            
            // Фильтруем позиции для этого файла (ТЕ ЖЕ ПРАВИЛА)
            const filteredPositions = positions.filter(shouldIncludeCode);
            allFilteredPositions = allFilteredPositions.concat(filteredPositions);
            
            const notAllowed = filteredPositions.filter(item =>
                (item.status === 'Нельзя применять' || item.isRestoration) &&
                !(item.isText || item.is_text === 1)
            );
            
            const warning = filteredPositions.filter(item => {
                if (item.isText || item.is_text === 1) return false;
                if (item.status === 'Нельзя применять' || item.isRestoration) return false;
                if (item.status === 'Обратите внимание') return true;
                return false;
            });
            
            const textLines = filteredPositions.filter(item =>
                item.isText || item.is_text === 1
            );

            totalNotAllowed += notAllowed.length;
            totalWarning += warning.length;
            totalTextLines += textLines.length;

            // Если в файле нет проблем — пропускаем
            if (notAllowed.length === 0 && warning.length === 0 && textLines.length === 0) {
                continue;
            }

            // ========== ЗАГОЛОВОК ФАЙЛА ==========
            text += `
${'='.repeat(60)}
📄 СМЕТА: ${fileName}
${'='.repeat(60)}

`;

            // ========== БЛОК «Нельзя применять» ==========
            if (notAllowed.length > 0) {
                text += `Признак «Нельзя применить»
Неправомерное применение для объектов отрасли «Образование» стоимостных нормативов, разработанных для объектов, к которым установлены специальные эксплуатационные требования, связанные с их функциональным назначением и конструктивным решением, включая объекты культурного наследия.

`;
                for (let i = 0; i < notAllowed.length; i++) {
                    const item = notAllowed[i];
                    const code = item.extractedCode || item.code || '—';
                    const position = item.positionNumber || item.position_number || '—';
                    const actual = getActualCoefficientIfExists(item);
                    
                    let line = `${i+1}. Шифр: ${code} (позиция ${position})`;
                    if (actual !== null && actual > 1) {
                        line += ` - применённый коэффициент ${actual.toString().replace('.', ',')}`;
                    }
                    
                    let fullDescription = item.description || item.dbDescription || '';
                    if (fullDescription && fullDescription !== '—') {
                        let cleanDesc = fullDescription.replace(/^[⚠️✅ℹ️❌📝]\s*/, '').replace(/\s+/g, ' ').trim();
                        if (cleanDesc && !isHeadingDescription(cleanDesc)) {
                            line += `\n    ${cleanDesc}`;
                        }
                    }
                    text += line + '\n';
                }
                text += '\n';
            }

            // ========== БЛОК «Требует внимания» ==========
            if (warning.length > 0) {
                if (notAllowed.length > 0) text += '\n';
                text += `Признак «Требует внимания»
Проверить обоснованность применения к стоимостным нормативам повышающих (и/или понижающих) коэффициентов, с учетом условий производства работ:

`;
                for (let i = 0; i < warning.length; i++) {
                    const item = warning[i];
                    const code = item.extractedCode || item.code || '—';
                    const position = item.positionNumber || item.position_number || '—';
                    const actual = getActualCoefficientIfExists(item);
                    
                    let line = `${i+1}. Шифр: ${code} (позиция ${position})`;
                    if (actual !== null) {
                        line += ` - применённый коэффициент ${actual.toString().replace('.', ',')}`;
                    }
                    
                    let dbDescription = item.dbDescription || item.description || '';
                    let cleanDesc = dbDescription.replace(/^[⚠️✅ℹ️❌📝]\s*/, '').replace(/\s+/g, ' ').trim();
                    if (cleanDesc && cleanDesc !== '—' && cleanDesc !== '' && !isHeadingDescription(cleanDesc)) {
                        line += `\n    ${cleanDesc}`;
                    }
                    text += line + '\n';
                }
                text += '\n';
            }

            // ========== БЛОК «Возможный риск» ==========
            if (textLines.length > 0) {
                if (notAllowed.length > 0 || warning.length > 0) text += '\n';
                text += `Признак «Возможный риск»
    В сметной документации обнаружено ${textLines.length} позиций, сформированных «по цене поставщика».
    Заказчику необходимо дополнительно проверить в открытых источниках информацию об актуальной рыночной стоимости материальных ресурсов «по цене поставщика» (с учетом положений распоряжения Правительства Москвы от 16.05.2014 № 242-РП). В случае выявления завышения стоимости материального ресурса более чем на 25%, рекомендуется рассмотреть возможность снижения стоимости материального ресурса на основании п. 1 ч. 1 ст. 95 Закона о контрактной системе.
    
`;
            }

            // Итог по файлу
            text += `Итого по смете "${fileName}": ❌ ${notAllowed.length} | ⚠️ ${warning.length} | 📝 ${textLines.length}\n\n`;
        }

        // ================================================================
        // ========== ОБЩЕЕ ЗАКЛЮЧЕНИЕ (ТАКОЕ ЖЕ, КАК В copyFilteredCodes) ==========
        // ================================================================
        const hasNotAllowedOrWarning = totalNotAllowed > 0 || totalWarning > 0;
        const hasOnlyPriceSupplier = totalTextLines > 0 && !hasNotAllowedOrWarning;

        if (hasNotAllowedOrWarning) {
            text += `\nВ связи с вышеизложенным Учреждению необходимо:

`;
            let пункт = 1;

            if (totalNotAllowed > 0) {
                text += `${пункт}. По признаку «Нельзя применить» в течение трех рабочих дней с даты получения данного письма рассчитать с учетом полученных замечаний стоимость работ по позициям смет, указанным в данном письме, и направить предварительный расчет стоимости работ по таким позициям смет в ГКУ СФК ДОНМ по форме, прилагаемой к письму.

`;
                пункт++;
            }

            if (totalWarning > 0) {
                text += `${пункт}. По признаку «Требует внимания» обосновать/подтвердить применение/неприменение повышающих/понижающих коэффициентов, и в случае исправления расчётов стоимости работ направить предварительный расчет стоимости работ по таким позициям смет в ГКУ СФК ДОНМ по форме, прилагаемой к письму.

`;
                пункт++;
            }

            text += `${пункт}. Учесть выявленные недостатки при приемке и оплате работ по контракту.

`;
            пункт++;
            text += `${пункт}. Предоставить в ГКУ СФК ДОНМ в течение 3-х рабочих дней информацию о принятых мерах.
            
`;
            пункт++;
            text += `${пункт}. После осуществления приемки выполненных работ по контракту предоставить в течение 3-х рабочих дней в ГКУ СФК ДОНМ акты о приемке выполненных работ по форме КС-2 в формате EXCEL.\n`;
            text += `\nПриложение: Форма для заполнения в формате EXCEL.`;
            
        } else if (hasOnlyPriceSupplier) {
            text += `\nВ связи с вышеизложенным Учреждению необходимо предоставить в ГКУ СФК ДОНМ в течение 3-х рабочих дней информацию о принятых мерах.`;
        }

        // ========== КОПИРОВАНИЕ ==========
        if (navigator.clipboard && window.isSecureContext) {
            await navigator.clipboard.writeText(text);
        } else {
            const textarea = document.createElement('textarea');
            textarea.value = text;
            textarea.style.position = 'fixed';
            textarea.style.top = '-9999px';
            textarea.style.left = '-9999px';
            document.body.appendChild(textarea);
            textarea.select();
            document.execCommand('copy');
            document.body.removeChild(textarea);
        }

        showSuccess(`Письмо по ${filesInfo.length} сметам скопировано (❌ ${totalNotAllowed}, ⚠️ ${totalWarning}, 📝 ${totalTextLines})`);

    } catch (err) {
        console.error('Ошибка копирования:', err);
        showError('Не удалось скопировать текст');
    }
};