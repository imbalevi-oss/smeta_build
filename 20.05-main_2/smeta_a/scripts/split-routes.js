/**
 * One-time script: split monolithic server.js into route modules.
 * Run: node scripts/split-routes.js
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SERVER_PATH = path.join(ROOT, 'server.js');
const ROUTES_DIR = path.join(ROOT, 'routes');

const SECTIONS = [
  { file: 'auth.js', marker: 'API АУТЕНТИФИКАЦИИ' },
  { file: 'codes-exact.js', marker: 'API ТОЧНЫХ КОДОВ' },
  { file: 'codes-parent.js', marker: 'API РОДИТЕЛЬСКИХ КОДОВ' },
  { file: 'codes-hierarchical.js', marker: 'API ИЕРАРХИЧЕСКИХ КОДОВ' },
  { file: 'codes-relations.js', marker: 'API СВЯЗЕЙ КОДОВ' },
  { file: 'codes-statistics.js', marker: 'API СТАТИСТИКИ' },
  { file: 'validation.js', marker: 'API ВАЛИДАЦИИ' },
  { file: 'users.js', marker: 'API ПОЛЬЗОВАТЕЛЕЙ' },
  { file: 'logs.js', marker: 'API ЛОГОВ' },
  { file: 'logs-extra.js', marker: 'EXECUTIVE DASHBOARD API', skipExecutiveBlock: true },
  { file: 'analytics.js', marker: 'ЕДИНЫЙ АНАЛИТИЧЕСКИЙ API' },
  { file: 'analytics-sessions.js', marker: 'СЕССИИ ПОЛЬЗОВАТЕЛЯ ДЛЯ АНАЛИТИКИ' },
  { file: 'coefficients.js', marker: 'API КОЭФФИЦИЕНТОВ КОДОВ' },
  { file: 'top-errors.js', marker: 'ТОП ПРОБЛЕМНЫХ КОДОВ' },
  { file: 'match-types.js', marker: 'ТИПЫ СОВПАДЕНИЙ В ДИНАМИКЕ' },
  { file: 'manager-dashboard.js', marker: 'ДАШБОРД РУКОВОДИТЕЛЯ' },
  { file: 'exports.js', marker: 'ЭКСПОРТ ДЕТАЛЕЙ СЕССИИ В CSV' },
  { file: 'admin-projects.js', marker: 'API ПРОЕКТОВ (АДМИН)' },
  { file: 'health.js', marker: 'HEALTH CHECK' },
  { file: 'excel-report.js', marker: 'ОТЧЁТ ПО ИСПОЛЬЗОВАНИЮ (EXCEL)' },
  { file: 'extended-relations.js', marker: 'РАСШИРЕННЫЕ СВЯЗИ API' },
];

const EXECUTIVE_ROUTE_PATTERNS = [
  /^app\.(get|post|put|delete)\('\/api\/executive\//,
];

function isExecutiveRoute(line) {
  return EXECUTIVE_ROUTE_PATTERNS.some((re) => re.test(line.trim()));
}

function buildRouteFile(filename, body) {
  const needsExcel = /\bExcelJS\b/.test(body);
  const needsDb = /\bdb\./.test(body);
  const needsFix = /\bfixMojibake\b/.test(body);

  const imports = [
    "const express = require('express');",
    "const router = express.Router();",
    "const codesDb = require('../../shareds/codes-db');",
    "const logsDb = require('../../shareds/logs-db');",
    "const usersDb = require('../../shareds/users-db');",
    "const logger = require('../../shareds/logger');",
    "const { sendDuplicateError, sendError } = require('../utils/response');",
  ];
  if (needsExcel) imports.push("const ExcelJS = require('exceljs');");
  if (needsDb) imports.push("const db = require('../../shareds/db');");
  if (needsFix) imports.push("const fixMojibake = require('../utils/fixMojibake');");

  const converted = body.replace(/\bapp\.(get|post|put|delete|patch)\(/g, 'router.$1(');

  return `${imports.join('\n')}\n\n${converted}\n\nmodule.exports = router;\n`;
}

function extractSections(lines) {
  const markerIndices = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/\/\/ =+ (.+?) =+/);
    if (m) markerIndices.push({ line: i, title: m[1].trim() });
  }

  const results = new Map();

  for (const section of SECTIONS) {
    const start = markerIndices.find((m) => m.title.includes(section.marker));
    if (!start) {
      console.warn('Section not found:', section.marker);
      continue;
    }
    const startIdx = markerIndices.indexOf(start);
    const end = markerIndices[startIdx + 1];
    const endLine = end ? end.line : lines.findIndex((l, i) => i > start.line && l.includes('// ==================== СТАТИКА'));

    let chunk = lines.slice(start.line + 1, endLine).join('\n');

    if (section.skipExecutiveBlock) {
      // Remove executive dashboard routes; keep logs routes that follow
      const chunkLines = chunk.split('\n');
      const filtered = [];
      let skipDepth = 0;
      for (const line of chunkLines) {
        if (isExecutiveRoute(line)) {
          skipDepth = 1;
          continue;
        }
        if (skipDepth > 0) {
          if (line.trim() === '});' && skipDepth === 1) {
            skipDepth = 0;
          }
          continue;
        }
        // Skip JSDoc blocks for executive
        if (line.includes('/api/executive/')) continue;
        filtered.push(line);
      }
      chunk = filtered.join('\n');
    }

    if (chunk.trim()) {
      results.set(section.file, chunk.trim());
    }
  }

  return results;
}

function main() {
  const content = fs.readFileSync(SERVER_PATH, 'utf8');
  const lines = content.split('\n');

  if (!fs.existsSync(ROUTES_DIR)) fs.mkdirSync(ROUTES_DIR, { recursive: true });

  const sections = extractSections(lines);

  for (const [file, body] of sections) {
    const outPath = path.join(ROUTES_DIR, file);
    fs.writeFileSync(outPath, buildRouteFile(file, body), 'utf8');
    console.log('Wrote', file);
  }

  // routes/index.js - mount all routers
  const routeFiles = [...sections.keys()].filter((f) => f !== 'triggers.js');
  const indexContent = `// Auto-generated route registry
${routeFiles.map((f) => `const ${toVarName(f)} = require('./${f.replace('.js', '')}');`).join('\n')}
const triggersRouter = require('./triggers');
const executiveDashboardRouter = require('../server/routes/executive-dashboard');

function mountRoutes(app) {
${routeFiles.map((f) => `  app.use(${toVarName(f)});`).join('\n')}
  app.use('/api/executive', executiveDashboardRouter);
  app.use('/api', triggersRouter);
}

module.exports = { mountRoutes };
`;

  fs.writeFileSync(path.join(ROUTES_DIR, 'index.js'), indexContent, 'utf8');
  console.log('Wrote routes/index.js');
}

function toVarName(filename) {
  return filename.replace('.js', '').replace(/-([a-z])/g, (_, c) => c.toUpperCase()) + 'Router';
}

main();
