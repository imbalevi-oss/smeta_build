const express = require('express');
const path = require('path');
const cors = require('cors');

const apiLoggerMiddleware = require('./middleware/apiLogger');
const { mountRoutes } = require('./routes');

function createApp() {
  const app = express();

  app.use(cors());
  app.use(express.json());
  app.use(express.static(__dirname));

  app.use(apiLoggerMiddleware);

  mountRoutes(app);

  app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
  });

  app.use((req, res) => {
    res.status(404).json({ error: 'API endpoint не найден' });
  });

  app.use((err, req, res, next) => {
    console.error('Unhandled error:', err);
    res.status(500).json({ error: 'Внутренняя ошибка сервера' });
  });

  return app;
}

module.exports = { createApp };
