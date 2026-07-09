#!/usr/bin/env node
/**
 * Сидер тестовых данных для проверки триггеров и коэффициентов.
 * Идемпотентный: повторный запуск не создаёт дубликаты.
 */

const path = require('path');
const fs = require('fs');
const dotenv = require('dotenv');

// Пытаемся загрузить env из корня, затем из smeta_a (если запускаем из root)
const envCandidates = [
  path.resolve(__dirname, '../.env'),
  path.resolve(__dirname, '../smeta_a/.env'),
  path.resolve(__dirname, '../smeta/.env')
];
for (const envPath of envCandidates) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath });
    break;
  }
}

const codesDb = require('../shareds/codes-db');
const logsDb = require('../shareds/logs-db');
const { evaluateCoefficientAnalysis } = require('../shareds/coefficient-analyzer');

const TEST_EXACT_CODES = [
  {
    code: '10.10-1001-01-1/1',
    description: 'ТЕСТ: Базовый код с коэффициентами 1.10/1.20',
    status: 'Доступен',
    coefficients: [
      { coefficient_value: 1.1, coefficient_type: 'increasing', coefficient_name: 'Коэф 1.10', description: 'Эталон 1.10', check_coefficient: true, priority: 10 },
      { coefficient_value: 1.2, coefficient_type: 'increasing', coefficient_name: 'Коэф 1.20', description: 'Эталон 1.20', check_coefficient: true, priority: 20 }
    ]
  },
  {
    code: '10.10-1001-01-1/2',
    description: 'ТЕСТ: Код без эталонов (правило > 1)',
    status: 'Доступен',
    coefficients: []
  },
  {
    code: '10.10-1001-01-1/3',
    description: 'ТЕСТ: Код с одним коэффициентом 0.90',
    status: 'Доступен',
    coefficients: [
      { coefficient_value: 0.9, coefficient_type: 'decreasing', coefficient_name: 'Коэф 0.90', description: 'Эталон 0.90', check_coefficient: true, priority: 10 }
    ]
  },
  {
    code: '10.10-1001-02-1/1',
    description: 'ТЕСТ: Целевой код для триггеров',
    status: 'Доступен',
    coefficients: []
  },
  {
    code: '10.10-1001-02-1/2',
    description: 'ТЕСТ: Второй целевой код для триггеров',
    status: 'Доступен',
    coefficients: []
  }
];

const TEST_TRIGGERS = [
  {
    triggerCode: '10.10-1001-90-1/1',
    mode: 'block',
    description: 'ТЕСТ block: запрещает связанный код',
    targets: [{ code: '10.10-1001-02-1/1', description: 'Запрет в паре с триггером' }]
  },
  {
    triggerCode: '10.10-1001-90-1/2',
    mode: 'require',
    description: 'ТЕСТ require: требует связанный код',
    targets: [{ code: '10.10-1001-02-1/2', description: 'Должен присутствовать вместе с триггером' }]
  },
  {
    triggerCode: '10.10-1001-90-1/3',
    mode: 'warn',
    description: 'ТЕСТ warn: предупреждение на триггере',
    targets: []
  },
  {
    triggerCode: '10.10-1001-90-1/4',
    mode: 'warn_target',
    description: 'ТЕСТ warn_target: предупреждение на целевом',
    targets: [{ code: '10.10-1001-02-1/1', description: 'Предупреждение на целевом коде' }]
  },
  {
    triggerCode: '10.10-1001-90-1/5',
    mode: 'warn_missing',
    description: 'ТЕСТ warn_missing: предупреждение при отсутствии связанного',
    targets: [{ code: '10.10-1001-02-1/2', description: 'Если кода нет — предупредить' }]
  }
];

async function ensureExactCode(item) {
  let row = await codesDb.findExactCodeByValue(item.code);
  if (!row) {
    const id = await codesDb.addExactCode({
      Code: item.code,
      Description: item.description,
      Status: item.status,
      HasCoefficient: item.coefficients.length > 0,
      CoefficientType: item.coefficients[0]?.coefficient_type || 'none',
      CoefficientValue: item.coefficients[0]?.coefficient_value || null,
      CheckCoefficient: item.coefficients.length > 0
    });
    if (!id) {
      row = await codesDb.findExactCodeByValue(item.code);
    } else {
      row = { id };
    }
    console.log(`+ exact: ${item.code}`);
  } else {
    console.log(`= exact exists: ${item.code}`);
  }

  const codeId = row?.id || (await codesDb.findExactCodeByValue(item.code))?.id;
  if (!codeId) {
    throw new Error(`Не удалось определить ID для кода ${item.code}`);
  }

  await logsDb.saveCodeCoefficients(codeId, 'exact', item.coefficients);
  console.log(`  coefficients saved: ${item.coefficients.length}`);

  return codeId;
}

async function ensureTrigger(item) {
  const triggers = await codesDb.getAllTriggers();
  const exists = triggers.find(t => String(t.trigger_code).trim().toLowerCase() === item.triggerCode.toLowerCase());

  if (exists) {
    await codesDb.updateTrigger(exists.id, {
      mode: item.mode,
      description: item.description,
      isActive: true,
      createdBy: 'seed-script'
    });

    // Полностью синхронизируем цели: удаляем старые и добавляем новые.
    const fresh = await codesDb.getTriggerById(exists.id);
    for (const target of fresh.targets || []) {
      await codesDb.removeTriggerTarget(target.id);
    }
    for (const target of item.targets) {
      await codesDb.addTriggerTarget(exists.id, target);
    }
    console.log(`= trigger updated: ${item.triggerCode} (${item.mode})`);
    return exists.id;
  }

  // В текущей реализации createTrigger иногда возвращает null id при некоторых драйверах MSSQL,
  // поэтому создаем триггер без targets и затем добавляем targets отдельными вызовами.
  await codesDb.createTrigger({
    triggerCode: item.triggerCode,
    mode: item.mode,
    description: item.description,
    targets: [],
    isActive: true,
    createdBy: 'seed-script'
  });
  const created = await codesDb.getAllTriggers();
  const justCreated = created.find(t => String(t.trigger_code).trim().toLowerCase() === item.triggerCode.toLowerCase());
  if (!justCreated?.id) {
    throw new Error(`Триггер создан, но не найден для добавления целей: ${item.triggerCode}`);
  }
  for (const target of item.targets) {
    await codesDb.addTriggerTarget(justCreated.id, target);
  }
  const id = justCreated.id;
  console.log(`+ trigger created: ${item.triggerCode} (${item.mode})`);
  return id;
}

function printCoefficientCheckExamples() {
  console.log('\n=== Проверка коэффициентов (пример расчёта) ===');
  const examples = [
    {
      name: 'Нет эталонов, фактический 1.15',
      input: { actualCoefficient: 1.15, expectedCoefficients: [], found: true },
    },
    {
      name: 'Эталоны 1.10/1.20, фактический 1.30',
      input: {
        actualCoefficient: 1.3,
        expectedCoefficients: [{ value: 1.1 }, { value: 1.2 }],
        found: true
      },
    },
    {
      name: 'Эталоны 1.10/1.20, фактический 1.15',
      input: {
        actualCoefficient: 1.15,
        expectedCoefficients: [{ value: 1.1 }, { value: 1.2 }],
        found: true
      },
    }
  ];

  for (const example of examples) {
    const result = evaluateCoefficientAnalysis(example.input);
    console.log(`- ${example.name} -> ${result.status}`);
    console.log(`  ${result.description}`);
  }
}

async function main() {
  await codesDb.initDatabase();
  await logsDb.initLogsDatabase();

  console.log('=== Сидирование тестовых кодов ===');
  for (const item of TEST_EXACT_CODES) {
    await ensureExactCode(item);
  }

  console.log('\n=== Сидирование триггеров (все режимы) ===');
  for (const item of TEST_TRIGGERS) {
    await ensureTrigger(item);
  }

  await codesDb.loadTriggersCache();

  const finalTriggers = await codesDb.getAllTriggers();
  const seededTriggers = finalTriggers.filter(t => String(t.trigger_code).startsWith('10.10-1001-90-1/'));
  console.log(`\nГотово: тестовых триггеров в БД = ${seededTriggers.length}`);
  printCoefficientCheckExamples();
  console.log('\n✅ Тестовые данные готовы.');
}

main().catch((err) => {
  console.error('\n❌ Ошибка сидирования:', err.message);
  process.exit(1);
});

