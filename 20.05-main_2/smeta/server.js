// server.js

const express = require('express');
const path = require('path');
const fs = require('fs');

const codesDb = require('../shareds/codes-db');
const usersDb = require('../shareds/users-db');
const logsDb = require('../shareds/logs-db');
const config = require('../shareds/config');
const validateEnv = require('../shareds/env-validator');
const avatarRoutes = require('./routes/avatar');
const { setGlobalMaps } = require('./lib/analysis-engine');

validateEnv();

const app = express();
const PORT = config.PORTS.SMETA;

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Static files
const publicDir = path.join(__dirname, 'public');
const uploadDir = path.join(__dirname, 'uploads');

if (!fs.existsSync(publicDir)) {
    fs.mkdirSync(publicDir, { recursive: true });
}
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}

app.use(express.static(publicDir));
app.use('/uploads', express.static(uploadDir));
app.use('/api', avatarRoutes); 
app.use('/avatars', express.static(path.join(__dirname, 'public/avatars')));
// ==================== ГЕНЕРАЦИЯ WORD ====================
const { Document, Packer, Paragraph, TextRun, AlignmentType, ImageRun } = require('docx');

// Эндпоинт для генерации Word письма
app.post('/api/export-to-word', async (req, res) => {
    try {
        const { 
            notAllowedCodes, 
            warningCodes, 
            textLinesCount, 
            currentDateTime,
            contractNumber,
            contractName 
        } = req.body;

        // Загрузка логотипа
        let logoImageBuffer = null;
        const logoPath = path.join(__dirname, 'public', 'images', 'letter.png');
        if (fs.existsSync(logoPath)) {
            logoImageBuffer = fs.readFileSync(logoPath);
            console.log('✅ Логотип загружен');
        } else {
            console.log('⚠️ Логотип не найден:', logoPath);
        }

        // Формируем текст письма
        let bodyText = `ГКУ СФК ДОНМ ${currentDateTime} проведен автоматизированный мониторинг применения сметных нормативов в сметах, прилагаемых к контрактам. По итогам проведенного мониторинга по контракту от ________ № ${contractNumber || '_______'} на ${contractName || '_________________'} в сметной документации выявлены следующие недостатки с признаками «Нельзя применить», «Требует внимания», «Возможный риск»:

`;

        // Блок «Нельзя применять»
        if (notAllowedCodes && notAllowedCodes.length > 0) {
            bodyText += `Признак «Нельзя применить»
Неправомерное применение для объектов отрасли «Образование» стоимостных нормативов, разработанных для объектов, к которым установлены специальные эксплуатационные требования, связанные с их функциональным назначением и конструктивным решением, включая объекты культурного наследия.

`;
            for (let i = 0; i < notAllowedCodes.length; i++) {
                const item = notAllowedCodes[i];
                const code = item.extractedCode || item.code || '—';
                const position = item.positionNumber || item.position_number || '—';
                const actual = item.actualCoefficient || item.actual_coefficient;
                
                let line = `${i+1}. Шифр: ${code} (позиция ${position})`;
                if (actual && actual !== 1 && actual !== 0) {
                    line += ` - применённый коэффициент ${actual.toString().replace('.', ',')}`;
                }
                
                let fullDescription = item.description || item.dbDescription || '';
                if (fullDescription && fullDescription !== '—') {
                    let cleanDesc = fullDescription.replace(/^[⚠️✅ℹ️❌📝]\s*/, '').replace(/\s+/g, ' ').trim();
                    if (cleanDesc) {
                        line += `\n    ${cleanDesc}`;
                    }
                }
                bodyText += line + '\n';
            }
        }

        // Блок «Требует внимания»
        if (warningCodes && warningCodes.length > 0) {
            if (notAllowedCodes && notAllowedCodes.length > 0) bodyText += '\n';
            bodyText += `Признак «Требует внимания»
Проверить обоснованность применения к стоимостным нормативам повышающих (и/или понижающих) коэффициентов, с учетом условий производства работ:

`;
            for (let i = 0; i < warningCodes.length; i++) {
                const item = warningCodes[i];
                const code = item.extractedCode || item.code || '—';
                const position = item.positionNumber || item.position_number || '—';
                const actual = item.actualCoefficient || item.actual_coefficient;
                
                let line = `${i+1}. Шифр: ${code} (позиция ${position})`;
                if (actual && actual !== 1 && actual !== 0) {
                    line += ` - применённый коэффициент ${actual.toString().replace('.', ',')}`;
                }
                
                let dbDescription = item.dbDescription || item.description || '';
                let cleanDesc = dbDescription.replace(/^[⚠️✅ℹ️❌📝]\s*/, '').replace(/\s+/g, ' ').trim();
                if (cleanDesc && cleanDesc !== '—' && cleanDesc !== '') {
                    line += `\n    ${cleanDesc}`;
                }
                bodyText += line + '\n';
            }
            bodyText += '\n';
        }

        // Блок «Возможный риск»
        if (textLinesCount > 0) {
            if ((notAllowedCodes && notAllowedCodes.length > 0) || (warningCodes && warningCodes.length > 0)) bodyText += '\n';
            bodyText += `Признак «Возможный риск»
    В сметной документации обнаружено ${textLinesCount} позиций, сформированных «по цене поставщика»
    Заказчику необходимо дополнительно проверить в открытых источниках информацию об актуальной рыночной стоимости материальных ресурсов «по цене поставщика» (с учетом положений распоряжения Правительства Москвы от 16.05.2014 № 242-РП). В случае выявления завышения стоимости материального ресурса более чем на 25%, рекомендуется рассмотреть возможность снижения стоимости материального ресурса на основании п. 1 ч. 1 ст. 95 Закона о контрактной системе.
    
    `;
        }

        // Заключение
        bodyText += `В связи с вышеизложенным Учреждению необходимо:

`;
        let пункт = 1;
        if (notAllowedCodes && notAllowedCodes.length > 0) {
            bodyText += `${пункт}. По признаку «Нельзя применить» в течение трех рабочих дней с даты получения данного письма рассчитать с учетом полученных замечаний стоимость работ по позициям сметы, указанным в данном письме, и направить предварительный расчет стоимости работ по таким позициям сметы в ГКУ СФК ДОНМ по форме, прилагаемой к письму.

`;
            пункт++;
        }
        if (warningCodes && warningCodes.length > 0) {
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

        // Собираем документ Word
        const docChildren = [];

        // Добавляем логотип
        if (logoImageBuffer) {
            docChildren.push(
                new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [
                        new ImageRun({
                            data: logoImageBuffer,
                            transformation: { width: 150, height: 150 },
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

        // Добавляем основной текст
        const textLines = bodyText.split('\n');
        for (const line of textLines) {
            if (line.trim() === '') {
                docChildren.push(new Paragraph({ children: [new TextRun({ text: "", break: 1 })] }));
            } else {
                let isBold = false;
                if (line.startsWith('Признак «') || 
                    line.startsWith('В связи с вышеизложенным') || 
                    /^\d+\./.test(line) ||
                    line.includes('ГКУ СФК ДОНМ')) {
                    isBold = true;
                }
                docChildren.push(new Paragraph({
                    children: [new TextRun({ text: line, bold: isBold, size: 24 })],
                    spacing: { after: 100 }
                }));
            }
        }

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
                        margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 }
                    }
                },
                children: docChildren
            }]
        });

        const buffer = await Packer.toBuffer(doc);
        
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
        res.setHeader('Content-Disposition', `attachment; filename=Письмо_ГКУ_СФК_ДОНМ_${Date.now()}.docx`);
        res.send(buffer);
        
    } catch (error) {
        console.error('Ошибка генерации Word:', error);
        res.status(500).json({ error: error.message });
    }
});
// Routes

app.use('/api', require('./routes/auth'));
app.use('/api', require('./routes/analyze'));
app.use('/api', require('./routes/projects'));
app.use('/api', require('./routes/reports'));
// server.js - убедитесь, что эта строка есть
app.use('/api', require('./routes/compare'));
// Корневой маршрут
app.get('/', (req, res) => {
    res.sendFile(path.join(publicDir, 'analyzer.html'));
});

// Health check
app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Глобальный кэш кодов
let lastCacheUpdate = null;
let cacheUpdateInProgress = false;

async function refreshGlobalCache() {
    if (cacheUpdateInProgress) {
        
        return;
    }
    
    cacheUpdateInProgress = true;
    
    const start = Date.now();
    
    try {
        const globalCodesMap = await codesDb.getAllCodesMap();
        const globalHierarchicalMap = await codesDb.getAllHierarchicalMap();
        const globalRelationsMap = await codesDb.getAllRelationsMap();
        const globalParentMap = await codesDb.getAllParentCodesMap();
        
        setGlobalMaps(globalCodesMap, globalHierarchicalMap, globalRelationsMap);
        codesDb.setGlobalMaps(globalCodesMap, globalHierarchicalMap, globalRelationsMap, globalParentMap);
        
        lastCacheUpdate = new Date();
    
    } catch (err) {
       
    } finally {
        cacheUpdateInProgress = false;
    }
}

// Запуск сервера
async function startServer() {
    try {
        
        await codesDb.initDatabase();
        await usersDb.initUsersDatabase();
        await logsDb.initLogsDatabase();
      
        
        await refreshGlobalCache();
        setInterval(refreshGlobalCache, 30 * 60 * 1000);
        
        app.listen(PORT, '0.0.0.0', () => {
    
        });
        
    } catch (err) {
     
        process.exit(1);
    }
}

process.on('SIGINT', () => {
    
    process.exit(0);
});

startServer();