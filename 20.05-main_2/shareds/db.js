const sql = require('mssql');
require('dotenv').config();

const config = {
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    server: process.env.DB_SERVER,
    database: process.env.DB_DATABASE,
    options: {
        encrypt: false,
        trustServerCertificate: true
    },
    pool: {
        max: 10,
        min: 0,
        idleTimeoutMillis: 30000
    },
    connectionTimeout: 1200000,
    requestTimeout: 3000000  // 60 секунд на запрос
};

let pool = null;

async function getPool() {
    if (!pool) {
        try {
            pool = await sql.connect(config);
            const moscowTime = new Date().toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' });
           
        } catch (err) {
            
            throw err;
        }
    }
    return pool;
}

async function query(sqlString, params = [], options = {}) {
    const pool = await getPool();
    const request = pool.request();
    
    request.timeout = options.timeout || 60000;
    
    params.forEach((param, index) => {
        request.input(`p${index}`, param);
    });
    
    const result = await request.query(sqlString);
    return result.recordset;
}

async function execute(sqlString, params = [], options = {}) {
    const pool = await getPool();
    const request = pool.request();
    
    request.timeout = options.timeout || 60000;
    
    params.forEach((param, index) => {
        request.input(`p${index}`, param);
    });
    
    const result = await request.query(sqlString);
    return result;
}
async function insertAndGetId(sqlString, params = []) {
    const pool = await getPool();
    const request = pool.request();
    
    params.forEach((param, index) => {
        request.input(`p${index}`, param);
    });
    
    const result = await request.query(sqlString);
    
    if (result.recordset && result.recordset[0] && result.recordset[0].id) {
        return result.recordset[0].id;
    }
    
    return null;
}
async function getOne(sqlString, params = [], options = {}) {
    const rows = await query(sqlString, params, options);
    
    return rows[0] || null;
}
async function getLastInsertId() {
    const result = await getOne('SELECT SCOPE_IDENTITY() as id');
    return result ? result.id : null;
}
async function run(sqlString, params = [], options = {}) {
    const pool = await getPool();
    const request = pool.request();
    
    request.timeout = options.timeout || 60000;
    
    // Используем ? вместо именованных параметров
    // mssql поддерживает позиционные параметры через ?
    if (params && params.length > 0) {
        params.forEach((param, index) => {
            request.input(`p${index}`, param);
        });
        // Заменяем ? на @p0, @p1 и т.д.
        let modifiedSql = sqlString;
        let paramIndex = 0;
        modifiedSql = modifiedSql.replace(/\?/g, () => `@p${paramIndex++}`);
        
        try {
            const result = await request.query(modifiedSql);
            
            return {
                changes: result.rowsAffected ? result.rowsAffected[0] : 0,
                recordset: result.recordset
            };
        } catch (err) {
           
            throw err;
        }
    } else {
        try {
            const result = await request.query(sqlString);
            return {
                changes: result.rowsAffected ? result.rowsAffected[0] : 0,
                recordset: result.recordset
            };
        } catch (err) {
           
            throw err;
        }
    }
}

async function getLastInsertId() {
    const row = await getOne('SELECT SCOPE_IDENTITY() as id');
    return row ? row.id : null;
}

async function tableExists(tableName) {
    const result = await getOne(`
        SELECT COUNT(*) as cnt
        FROM INFORMATION_SCHEMA.TABLES
        WHERE TABLE_NAME = @p0
    `, [tableName]);
    return result.cnt > 0;
}

async function columnExists(tableName, columnName) {
    const result = await getOne(`
        SELECT COUNT(*) as cnt
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_NAME = @p0 AND COLUMN_NAME = @p1
    `, [tableName, columnName]);
    return result.cnt > 0;
}

async function createTableIfNotExists(tableName, createSql) {
    if (!await tableExists(tableName)) {
        await run(createSql);
      
    }
}

async function addColumnIfNotExists(tableName, columnName, columnDef) {
    if (!await columnExists(tableName, columnName)) {
        const alterSql = `ALTER TABLE [${tableName}] ADD ${columnName} ${columnDef}`;
        await run(alterSql);
       
    }
}

// ==================== ФУНКЦИИ ДЛЯ РАБОТЫ С МОСКОВСКИМ ВРЕМЕНЕМ ====================
function getMoscowISOString() {
    const date = new Date();
    const moscowTime = new Date(date.toLocaleString('en-US', { timeZone: 'Europe/Moscow' }));
    return moscowTime.toISOString();
}
// shareds/db.js - ДОБАВИТЬ В КОНЕЦ ФАЙЛА

// ==================== ТРИГГЕРНЫЕ ТАБЛИЦЫ ====================

// shareds/db.js - ДОБАВИТЬ В КОНЕЦ ФАЙЛА

// ==================== ТРИГГЕРНЫЕ ТАБЛИЦЫ ====================

async function createTriggerTables() {
    // Таблица триггерных кодов
    await createTableIfNotExists('trigger_codes', `
        CREATE TABLE trigger_codes (
            id INT IDENTITY(1,1) PRIMARY KEY,
            trigger_code NVARCHAR(255) NOT NULL,
            trigger_code_normalized NVARCHAR(255) NOT NULL,
            mode NVARCHAR(20) NOT NULL DEFAULT 'block',
            description NVARCHAR(MAX),
            is_active INT DEFAULT 1,
            created_by NVARCHAR(100),
            created_at DATETIME2 DEFAULT DATEADD(hour, 3, GETUTCDATE()),
            updated_at DATETIME2,
            CONSTRAINT UQ_trigger_codes_trigger UNIQUE (trigger_code_normalized)
        )
    `);

    // Таблица целевых кодов
    await createTableIfNotExists('trigger_code_targets', `
        CREATE TABLE trigger_code_targets (
            id INT IDENTITY(1,1) PRIMARY KEY,
            trigger_id INT NOT NULL,
            target_code NVARCHAR(255) NOT NULL,
            target_code_normalized NVARCHAR(255) NOT NULL,
            target_type NVARCHAR(20) NOT NULL DEFAULT 'blocked',
            description NVARCHAR(MAX),
            created_at DATETIME2 DEFAULT DATEADD(hour, 3, GETUTCDATE()),
            FOREIGN KEY (trigger_id) REFERENCES trigger_codes(id) ON DELETE CASCADE,
            CONSTRAINT UQ_trigger_targets UNIQUE (trigger_id, target_code_normalized)
        )
    `);

    // Индексы
    try { await run(`CREATE INDEX idx_trigger_codes_trigger ON trigger_codes (trigger_code_normalized)`); } catch(e) {}
    try { await run(`CREATE INDEX idx_trigger_codes_mode ON trigger_codes (mode)`); } catch(e) {}
    try { await run(`CREATE INDEX idx_trigger_codes_active ON trigger_codes (is_active)`); } catch(e) {}
    try { await run(`CREATE INDEX idx_trigger_targets_trigger ON trigger_code_targets (trigger_id)`); } catch(e) {}
    try { await run(`CREATE INDEX idx_trigger_targets_target ON trigger_code_targets (target_code_normalized)`); } catch(e) {}
}

// ДОБАВИТЬ В ЭКСПОРТ

// Экспорт новой функции

module.exports = {
    getPool,
    query,
    execute,
    getOne,
    run,
    getLastInsertId,
    tableExists,
    createTriggerTables,
    columnExists,
    createTableIfNotExists,
    addColumnIfNotExists,
    getMoscowISOString,
};