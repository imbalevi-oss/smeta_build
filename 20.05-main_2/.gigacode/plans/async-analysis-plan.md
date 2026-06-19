# План Асинхронного Анализа Смет

## 📋 Обзор проекта

Текущая система позволяет анализировать сметы (Excel файлы) и КС-2, но анализ выполняется синхронно — пользователь ждет ответа. Нужно сделать его асинхронным, чтобы пользователь мог загрузить файл и продолжить работу, а результат придет позже.

---

## 🎯 Цели

1. **Масштабируемость**: Обработка больших файлов (до 50 МБ) без блокировки сервера
2. **UX**: Пользователь загружает файл и получает уведомление по завершении
3. **Сохранение**: Все сессии анализа сохраняются в БД
4. **Масштабируемость**: Возможность горизонтального масштабирования при росте нагрузки

---

## 🏗️ Архитектура Решения

```
┌─────────────────┐
│   Frontend      │
│  (analyzer.js)  │
└────────┬────────┘
         │
         │ POST /api/analyze-async
         │ (multipart/form-data)
         ▼
┌─────────────────────────────────────────────┐
│              API Gateway / Server           │
│  ┌──────────────────────────────────────┐   │
│  │  /api/analyze-async (короткий ответ) │   │
│  │  - Валидация файла                   │   │
│  │  - Создание задачи в очереди         │   │
│  │  - Возврат jobId + статус "queued"    │   │
│  └──────────────────────────────────────┘   │
└─────────────────────────────────────────────┘
         │
         │
         ▼
┌─────────────────────────────────────────────┐
│           Job Queue (Redis/BullMQ)          │
│  - Очередь задач для обработки              │
│  - Контроль concurrent workers              │
│  - Retry механизмы                          │
└─────────────────────────────────────────────┘
         │
         │ Worker процесс
         ▼
┌─────────────────────────────────────────────┐
│         Analysis Worker Process             │
│  - Загрузка файла из storage               │
│  - Парсинг сметы                            │
│  - Анализ позиций                          │
│  - Сохранение результатов в БД             │
└─────────────────────────────────────────────┘
         │
         │ Завершение
         ▼
┌─────────────────────────────────────────────┐
│         Notification Service                │
│  - WebSocket уведомление пользователю      │
│  - или polling проверка статуса            │
└─────────────────────────────────────────────┘
```

---

## 📁 Изменения в файловой структуре

### Новые файлы:

```
20.05-main_2/
├── shareds/
│   ├── job-queue.js              # Очередь задач (BullMQ)
│   ├── analysis-worker.js        # Worker для анализа
│   └── cleanup-jobs.js           # Cron-очистка старых задач
├── smeta/
│   ├── routes/
│   │   └── analyze-async.js      # Новые асинхронные эндпоинты
│   └── lib/
│       └── async-analyzer.js     # Логика асинхронного анализа
```

### Изменяемые файлы:

```
20.05-main_2/
├── smeta/server.js               # Подключение очереди и воркера
├── smeta/public/analyzer.js      # UI для отслеживания задач
├── shareds/config.js             # Настройки очереди
└── shareds/db.js                 # Таблица jobs
```

---

## 🗄️ Схема Базы Данных (Таблица jobs)

```sql
CREATE TABLE jobs (
    id INT IDENTITY(1,1) PRIMARY KEY,
    job_id NVARCHAR(255) UNIQUE NOT NULL,
    user_id INT NOT NULL,
    filename NVARCHAR(500) NOT NULL,
    file_path NVARCHAR(1000) NOT NULL,
    file_size BIGINT NOT NULL,
    file_type NVARCHAR(50) NOT NULL, -- 'estimate' или 'ks2'
    status NVARCHAR(50) NOT NULL DEFAULT 'queued', -- queued, processing, completed, failed
    progress INT NOT NULL DEFAULT 0, -- 0-100
    result_data NVARCHAR(MAX), -- JSON с результатами
    error_message NVARCHAR(MAX),
    session_id NVARCHAR(255), -- ссылка на logs_db.sessions
    email_notification BIT NOT NULL DEFAULT 0, -- Opt-in email
    created_at DATETIME2 NOT NULL DEFAULT GETDATE(),
    started_at DATETIME2,
    completed_at DATETIME2,
    worker_id NVARCHAR(255),
    INDEX IX_jobs_user_id (user_id),
    INDEX IX_jobs_status (status),
    INDEX IX_jobs_created_at (created_at),
    INDEX IX_jobs_email (email_notification)
);
```

### Таблица `user_preferences` — новые настройки

```sql
CREATE TABLE user_preferences (
    id INT IDENTITY(1,1) PRIMARY KEY,
    user_id INT UNIQUE NOT NULL,
    email_notifications BIT NOT NULL DEFAULT 0,
    auto_cleanup_days INT NOT NULL DEFAULT 90,
    created_at DATETIME2 NOT NULL DEFAULT GETDATE(),
    updated_at DATETIME2 NOT NULL DEFAULT GETDATE(),
    FOREIGN KEY (user_id) REFERENCES users(id)
);
```

---

## 🚀 План реализации

### Этап 1: Подготовка инфраструктуры

1. **Установка зависимостей**
   ```bash
   npm install bullmq ioredis node-cron
   ```

2. **Настройка Redis** (или использовать in-memory для dev)
   - Конфигурация в `config.js`
   - Подключение `ioredis`

3. **Создание таблицы `jobs`** в БД
   - SQL скрипт миграции
   - Валидация схемы

### Этап 2: Реализация очереди задач

1. **`shareds/job-queue.js`**
   - Создание очереди `AnalysisQueue`
   - Обработка ошибок
   - Retry политика (3 попытки)
   - Ограничение concurrent workers (3 задачи на пользователя)

2. **`shareds/analysis-worker.js`**
   - Worker процесс для анализа
   - Импорт логики из `analysis-engine.js`
   - Сохранение результатов в БД
   - Обновление статуса задачи

3. **`shareds/cleanup-jobs.js`**
   - Cron-задача для очистки старых задач (>90 дней)
   - Запуск каждую ночь в 3:00

### Этап 3: API эндпоинты

1. **`smeta/routes/analyze-async.js`**
   - `POST /api/analyze-estimate-async` — загрузка сметы
   - `POST /api/analyze-ks2-async` — загрузка КС-2
   - `GET /api/job-status/:jobId` — проверка статуса
   - `GET /api/job-results/:jobId` — получение результатов
   - `DELETE /api/job/:jobId` — удаление задачи
   - `GET /api/user-jobs` — список задач пользователя

2. **Интеграция с существующими эндпоинтами**
   - Добавить флаг `async=true` к старым эндпоинтам
   - Поддержка обоих режимов (sync/async)

### Этап 4: Frontend UI

1. **`smeta/public/analyzer.js`**
   - Отображение прогресса загрузки
   - Индикатор "Задача в очереди"
   - Уведомление о завершении
   - Кнопка "Посмотреть результаты"
   - Модальное окно статуса

2. **Модальное окно статуса**
   ```
   ┌─────────────────────────────────────┐
   │  📊 Анализ сметы                  │
   ├─────────────────────────────────────┤
   │  Файл: Смета_школа.xlsx            │
   │  Статус: В очереди → Обработка    │
   │                                     │
   │  ██████████████░░░░░░░░░░░░░░    │
   │           45%                      │
   │                                     │
   │  Осталось: ~2 мин                  │
   │  [Отменить] [Отчет]               │
   └─────────────────────────────────────┘
   ```

### Этап 5: Уведомления

1. **WebSocket для real-time**
   - Подключение `socket.io`
   - Уведомление при изменении статуса
   - Автоматическое обновление UI

2. **Polling fallback**
   - Если WebSocket недоступен
   - Проверка статуса каждые 2 секунды

---

## 📊 Пример рабочего процесса

```mermaid
sequenceDiagram
    participant User as Пользователь
    participant Frontend as analyzer.js
    participant API as analyze-async.js
    participant Queue as job-queue.js
    participant Worker as analysis-worker.js
    participant DB as Database

    User->>Frontend: Загружает файл сметы
    Frontend->>API: POST /api/analyze-estimate-async
    API->>API: Валидация файла
    API->>Queue: Создает задачу (job_id)
    API->>DB: Сохраняет job в таблицу
    API-->>Frontend: { status: "queued", job_id: "..." }
    
    Frontend->>Frontend: Показывает "В очереди"
    Frontend->>Frontend: Запускает polling статуса
    
    Queue->>Worker: Достает задачу из очереди
    Worker->>Worker: Загружает файл
    Worker->>Worker: Анализирует позиции
    Worker->>DB: Сохраняет результаты
    Worker->>Queue: Отмечает задачу как completed
    
    Queue-->>Frontend: WebSocket: "completed"
    Frontend->>API: GET /api/job-results/:jobId
    API->>DB: Получает результаты
    API-->>Frontend: { success: true, results: {...} }
    Frontend->>User: Показывает уведомление + результаты
```

---

## 🔧 Настройки конфигурации

### `config.js` — обновленная:

```javascript
ASYNC_ANALYSIS: {
  enabled: true,
  maxFileSize: 50 * 1024 * 1024, // 50 MB
  retentionDays: 90, // 90 дней хранения
  maxConcurrentJobsPerUser: 3, // max 3 одновременно
  queue: {
    connection: {
      host: process.env.REDIS_HOST || 'localhost',
      port: process.env.REDIS_PORT || 6379,
      password: process.env.REDIS_PASSWORD || ''
    },
    workers: 4, // количество воркеров
    retry: {
      maxAttempts: 3,
      delay: 1000
    }
  },
  notification: {
    pollingInterval: 2000, // мс
    websocketEnabled: true
  }
}
```

---

## 🛡️ Обработка ошибок

1. **Валидация файла**
   - Проверка расширения (.xlsx, .xls)
   - Проверка размера (до 50 МБ)
   - Проверка формата Excel

2. **Обработка сбоев**
   - Retry 3 раза с экспоненциальной задержкой
   - Логирование ошибок
   - Уведомление пользователя при финальном провале

3. **Очистка**
   - Автоудаление файлов после завершения
   - Cron-задача для очистки старых задач (>90 дней)

---

## 📈 Масштабирование

### Горизонтальное масштабирование:

```
┌─────────────┐
│  Server 1   │────┐
└─────────────┘    │
                   ├→ Redis Queue → Workers
┌─────────────┐    │
│  Server 2   │────┘
└─────────────┘

┌─────────────┐
│  Server 3   │────┐
└─────────────┘    │
                   ├→ Redis Queue → Workers
┌─────────────┐    │
│  Server 4   │────┘
└─────────────┘
```

### При росте нагрузки:

1. Увеличить количество воркеров
2. Добавить серверов с API
3. Использовать Redis Cluster для очереди

---

## 📋 Checklist реализации

- [ ] Установить `bullmq`, `ioredis`, `node-cron`
- [ ] Настроить Redis connection
- [ ] Создать таблицу `jobs` в БД
- [ ] Реализовать `shareds/job-queue.js`
- [ ] Реализовать `shareds/analysis-worker.js`
- [ ] Реализовать `shareds/cleanup-jobs.js`
- [ ] Создать `smeta/routes/analyze-async.js`
- [ ] Интегрировать с `server.js`
- [ ] Обновить `smeta/public/analyzer.js` (UI)
- [ ] Добавить WebSocket уведомления
- [ ] Протестировать с большими файлами (10-50 МБ)
- [ ] Настроить production deployment

---

## 🎯 Метрики успеха

1. **Время отклика API**: < 100 мс (не ждем анализа)
2. **Обработка больших файлов**: 50 МБ за < 5 минут
3. **Производительность**: 100+ одновременных запросов
4. **UX**: Пользователь видит прогресс и уведомление
5. **Надежность**: 99.9% успешной обработки (с retry)
6. **Ограничение**: max 3 одновременные задачи на пользователя

---

## 🚨 Риски и митигации

| Риск | Вероятность | Влияние | Митигация |
|------|-------------|---------|-----------|
| Redis недоступен | Средняя | Высокая | Fallback на in-memory очередь |
| Воркер упал | Низкая | Средняя | Auto-restart, логирование |
| Большие файлы | Средняя | Средняя | Ограничение размера, таймауты |
| Потеря сессии | Низкая | Высокая | Сохранение в БД, checksum |

---

## 📚 Дополнительные фичи (future)

1. **Приоритеты задач** — быстрый анализ для VIP пользователей
2. **Кэширование** — не анализировать повторно одинаковые файлы
3. **Batch анализ** — анализ нескольких файлов одной задачей
4. **API для внешних систем** — интеграция с 1С, ГИС ЖКХ
5. **Аналитика** — статистика по типам ошибок, топ-10 проблем

---

## ⚙️ Обновленные требования (после уточнения)

| Вопрос | Выбор пользователя | Реализация |
|--------|-------------------|------------|
| PDF файлы | Нет, только Excel | Упрощенная архитектура |
| Хранение результатов | 90 дней | Cron-задача для очистки старых jobs |
| Email уведомления | Опционально | Настройка в профиле пользователя |
| Ограничение задач | Max 3 одновременно | Валидация в `job-queue.js` |

---

## 🧹 Автоматическая очистка старых задач

### SQL скрипт для очистки (90 дней):

```sql
-- Удалить завершенные задачи старше 90 дней
DELETE FROM jobs 
WHERE status = 'completed' 
  AND completed_at < DATEADD(DAY, -90, GETDATE());

-- Удалить неудачные задачи старше 30 дней
DELETE FROM jobs 
WHERE status = 'failed' 
  AND created_at < DATEADD(DAY, -30, GETDATE());
```

### Cron-задача (Node.js):

```javascript
// shareds/cleanup-jobs.js
const cron = require('node-cron');
const { execute } = require('./db');

cron.schedule('0 3 * * *', async () => {
  console.log('[Cleanup] Запуск очистки старых задач...');
  
  // Очистка завершенных задач (>90 дней)
  await execute(`
    DELETE FROM jobs 
    WHERE status = 'completed' 
      AND completed_at < DATEADD(DAY, -90, GETDATE())
  `);
  
  // Очистка неудачных задач (>30 дней)
  await execute(`
    DELETE FROM jobs 
    WHERE status = 'failed' 
      AND created_at < DATEADD(DAY, -30, GETDATE())
  `);
  
  console.log('[Cleanup] Очистка завершена');
});
```

---

## 📞 История уточнений

1. ✅ Нужна ли поддержка анализа PDF файлов? → **Нет, только Excel**
2. ✅ Как долго хранить результаты? → **90 дней**
3. ✅ Нужны ли email уведомления? → **Опционально (в профиле)**
4. ✅ Нужно ли ограничение на количество одновременных задач? → **Да, max 3**

---

## 🎯 Готов к реализации!

План создан и уточнен. Можно перейти к implementation mode.
