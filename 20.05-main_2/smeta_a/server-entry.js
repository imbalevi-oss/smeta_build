const codesDb = require('../shareds/codes-db');
const logsDb = require('../shareds/logs-db');
const usersDb = require('../shareds/users-db');
const { createApp } = require('./app');

const PORT = process.env.PORT || 4998;
const app = createApp();

(async () => {
  try {
    await codesDb.initDatabase();
    await usersDb.initUsersDatabase();
    await logsDb.initLogsDatabase();

    await codesDb.loadTriggersCache();
    console.log('✅ Триггеры загружены в кэш');

    app.listen(PORT, () => {
      console.log('\n' + '='.repeat(60));
      console.log(`🚀 АДМИН-ПАНЕЛЬ запущена на http://localhost:${PORT}`);
      console.log('='.repeat(60));
      console.log('✨ Поддержка иерархических кодов и коэффициентов');
      console.log('🛡️  Включена защита от дубликатов');
      console.log('🔔 Триггерные коды загружены');
      console.log('='.repeat(60) + '\n');
    });
  } catch (err) {
    console.error('❌ Ошибка инициализации:', err);
    process.exit(1);
  }
})();
