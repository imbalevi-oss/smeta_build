# SMETA — Система анализа сметной документации

**SMETA** — это комплексная система автоматизированного анализа сметных документов (Excel/XLSX) и формата КС-2, предназначенная для выявления ошибок в применении сметных нормативов (ГЭСН/ФЕР/ТЕР). Система проверяет на соответствие сметные расценки, коэффициенты и связи между кодами, обеспечивая соблюдение нормативных требований при подготовке сметной документации.

## Основные возможности

- Автоматический анализ Excel-смет и КС-2 форматов
- Выявление ошибок в применении сметных нормативов (ГЭСН/ФЕР/ТЕР)
- Проверка коэффициентов на соответствие эталонным значениям (0.01–100)
- Обнаружение реставрационных кодов (51-59) в обычных работах
- Выявление текстовых строк вместо расценок
- Проверка конфликтов между кодами
- История анализа и управление проектами
- Администрирование пользователей и кодов
- Экспорт результатов в Excel и Word

---

## Архитектура проекта

Проект состоит из **трех автономных сервисов**, объединённых общими модулями:

| Сервис | Порт | Назначение |
|--------|------|------------|
| `smeta/` | 2001 | Основное приложение для анализа смет и работы с пользователями |
| `smeta_a/` | 4998 | Админ-панель для управления кодами, пользователями и аналитикой |
| `estimator-pdf-loader/` | 4999 | Загрузка и парсинг PDF-нормативов |

**shareds/** — общие модули, импортируемые всеми сервисами:
- `codes-db.js` — работа с кодами ГЭСН/ФЕР/ТЕР
- `logs-db.js` — логирование и сессии анализа
- `users-db.js` — аутентификация и управление пользователями
- `estimate-parser.js` — парсинг Excel-смет
- `ks2-parser.js` — парсинг КС-2 формата
- `coefficient-analyzer.js` — анализ коэффициентов
- `config.js` — конфигурация приложений
- `db.js` — подключение к Microsoft SQL Server
- `env-validator.js` — валидация переменных окружения
- `token-manager.js` — управление JWT-токенами
- `logger.js` — централизованное логирование

---

## Дерево проекта

```
20.05-main_2/
├── .git/
├── .gigacode/
│   └── plans/
│       └── README_creation_plan.md
├── smeta/                  # Основной сервис анализа смет (порт 2001)
│   ├── public/            # Статические файлы (HTML, CSS, JS)
│   ├── routes/            # Маршруты API
│   │   ├── analyze.js     # Анализ смет и КС-2
│   │   ├── auth.js        # Аутентификация
│   │   ├── projects.js    # Управление проектами
│   │   └── export.js      # Экспорт результатов
│   ├── views/             # HTML-шаблоны (если используются)
│   ├── package.json
│   └── server.js          # Точка входа
│
├── smeta_a/               # Админ-панель (порт 4998)
│   ├── public/            # Статические файлы админки
│   ├── routes/            # Маршруты админки
│   │   ├── codes.js       # Управление кодами
│   │   ├── users.js       # Управление пользователями
│   │   └── analytics.js   # Аналитика и логи
│   ├── package.json
│   └── server.js          # Точка входа
│
├── estimator-pdf-loader/  # Загрузчик PDF-нормативов (порт 4999)
│   ├── uploads/           # Временное хранилище загруженных файлов
│   ├── routes/            # Маршруты загрузчика
│   │   └── pdf.js         # Обработка PDF файлов
│   ├── package.json
│   └── server.js          # Точка входа
│
├── shareds/               # Общие модули для всех сервисов
│   ├── codes-db.js        # Работа с базой кодов ГЭСН/ФЕР/ТЕР
│   ├── logs-db.js         # Логирование и сессии анализа
│   ├── users-db.js        # Аутентификация и управление пользователями
│   ├── estimate-parser.js # Парсинг Excel-смет
│   ├── ks2-parser.js      # Парсинг КС-2 формата
│   ├── coefficient-analyzer.js # Анализ коэффициентов
│   ├── config.js          # Конфигурация приложений
│   ├── db.js              # Подключение к Microsoft SQL Server
│   ├── env-validator.js   # Валидация переменных окружения
│   ├── token-manager.js   # Управление JWT-токенами
│   └── logger.js          # Централизованное логирование
│
├── README.md
├── package-lock.json
└── 20.05-main_2/          # Дублирование структуры (возможно ошибка)
```

---

## Структура базы данных (Microsoft SQL Server)

### Таблицы кодов и иерархии

| Таблица | Описание |
|---------|----------|
| `codes` | Основная таблица с кодами ГЭСН/ФЕР/ТЕР (id, code, name, status_id, unit, rate, equipment, labor, materials) |
| `hierarchical_codes` | Иерархическая структура кодов (parent_code, child_code) |
| `parent_codes` | Прямые родительские связи (parent_code, child_code, relation_type) |
| `code_details` | Детальная информация по кодам (description, notes, validity_period) |
| `code_coefficients` | Коэффициенты для кодов (coefficient_type, value, min_value, max_value) |

### Расширенные связи между кодами

| Таблица | Описание |
|---------|----------|
| `code_relation_groups` | Группы связей (group_name, description) |
| `code_relations` | Связи между кодами (group_id, code1, code2, relation_type: duplicate, must_be_together, conflict, check_coefficient, conditional) |
| `code_relation_targets` | Дополнительные цели связей (target_code, condition) |

### Сессии и результаты анализа

| Таблица | Описание |
|---------|----------|
| `sessions` | Сессии анализа (project_id, user_id, file_name, upload_time, status) |
| `code_details` | Детали анализа кодов в сессии (session_id, code, name, status, coefficient, comments) |
| `ks2_items` | Элементы КС-2 (session_id, item_number, code, name, volume, rate, total) |

### Пользователи и проекты

| Таблица | Описание |
|---------|----------|
| `users` | Пользователи (username, password_hash, email, role: user/admin, created_at) |
| `user_projects` | Связь пользователь-проект (user_id, project_id, access_level) |
| `projects` | Проекты (name, description, created_by, created_at) |

### Логирование и админка

| Таблица | Описание |
|---------|----------|
| `admin_actions` | Действия администратора (user_id, action, target, timestamp, details) |
| `api_logs` | Логи API-запросов (endpoint, method, user_id, timestamp, status, response_time) |

---

## Описание модулей shareds/

### codes-db.js
Управляет базой данных кодов ГЭСН/ФЕР/ТЕР. Основные функции:
- `getCodeInfo(code)` — получение информации по коду
- `getHierarchicalCodes(code)` — получение иерархии кодов
- `getParentCodes(code)` — получение родительских кодов
- `getCoefficients(code)` — получение коэффициентов кода
- `getRelations(code)` — получение связей кода
- `validateCode(code)` — проверка существования кода

### logs-db.js
Управляет сессиями анализа и проектами. Основные функции:
- `createSession(sessionData)` — создание новой сессии
- `getSession(sessionId)` — получение сессии по ID
- `getProjectSessions(projectId)` — получение всех сессий проекта
- `addCodeDetail(detail)` — добавление детали анализа
- `addKS2Item(item)` — добавление элемента КС-2
- `updateSessionStatus(sessionId, status)` — обновление статуса сессии

### users-db.js
Управляет аутентификацией и авторизацией. Основные функции:
- `hashPassword(password)` — хэширование пароля
- `verifyPassword(password, hash)` — проверка пароля
- `createUser(userData)` — создание пользователя
- `getUserByUsername(username)` — получение пользователя по имени
- `updateUserRole(username, role)` — обновление роли пользователя
- `createUserProject(userId, projectId)` — создание связи пользователь-проект

### estimate-parser.js
Парсит Excel-файлы смет. Основные функции:
- `parseEstimate(fileBuffer)` — парсинг Excel-файла
- `extractCodes(rows)` — извлечение кодов из строк
- `extractCoefficients(rows)` — извлечение коэффициентов
- `extractSums(rows)` — извлечение сумм
- `validateStructure(rows)` — проверка структуры файла

### ks2-parser.js
Парсит файлы формата КС-2. Основные функции:
- `parseKS2(fileBuffer)` — парсинг КС-2 файла
- `extractKS2Items(rows)` — извлечение элементов КС-2
- `validateKS2Structure(rows)` — проверка структуры КС-2

### coefficient-analyzer.js
Анализирует коэффициенты на соответствие эталонным значениям. Основные функции:
- `validateCoefficient(value)` — проверка диапазона (0.01–100)
- `isRestorationCode(code)` — проверка реставрационного кода (51–59)
- `analyzeCoefficients(code, coefficients)` — анализ коэффициентов кода
- `checkCoefficientRules(code, coefficient)` — проверка правил коэффициента

### config.js
Управляет конфигурацией приложений. Основные функции:
- `loadConfig()` — загрузка переменных окружения
- `validateEnv()` — валидация переменных окружения
- `getPort(service)` — получение порта сервиса
- `getMongoURI()` — получение URI базы данных

### db.js
Управляет подключением к Microsoft SQL Server. Основные функции:
- `connect()` — подключение к базе данных
- `close()` — закрытие подключения
- `query(query, params)` — выполнение SQL-запроса
- `transaction()` — выполнение транзакции

### env-validator.js
Валидирует переменные окружения. Основные функции:
- `validateEnv(env)` — проверка обязательных переменных
- `validateDatabaseConfig(env)` — проверка конфигурации БД
- `validateJwtConfig(env)` — проверка конфигурации JWT

### token-manager.js
Управляет JWT-токенами. Основные функции:
- `generateToken(payload)` — генерация токена
- `verifyToken(token)` — проверка токена
- `decodeToken(token)` — декодирование токена

### logger.js
Централизованное логирование. Основные функции:
- `log(message, level)` — логирование сообщения
- `error(message)` — логирование ошибки
- `info(message)` — логирование информации
- `warn(message)` — логирование предупреждения

---

## API Reference

### Основной сервис (порт 2001)

#### Аутентификация

**POST /api/auth/login**
```json
// Request
{
  "username": "user1",
  "password": "password123"
}

// Response (200 OK)
{
  "success": true,
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "id": 1,
    "username": "user1",
    "role": "user"
  }
}
```

**POST /api/auth/register**
```json
// Request
{
  "username": "newuser",
  "password": "password123",
  "email": "user@example.com"
}

// Response (201 Created)
{
  "success": true,
  "message": "User registered successfully"
}
```

#### Анализ смет

**POST /api/analyze/upload**
```json
// Request (multipart/form-data)
{
  "file": <Excel file>,
  "projectId": 1,
  "description": "Смета на строительство"
}

// Response (200 OK)
{
  "success": true,
  "sessionId": 123,
  "analysis": [
    {
      "code": "08-02-001-1",
      "name": "Земляные работы",
      "status": "Доступен",
      "coefficient": 1.15,
      "comments": []
    },
    {
      "code": "51-01-001-1",
      "name": "Реставрационные работы",
      "status": "Нельзя применять",
      "coefficient": 1.0,
      "comments": ["Реставрационные коды запрещены для обычных работ"]
    }
  ]
}
```

#### Анализ КС-2

**POST /api/analyze/ks2**
```json
// Request (multipart/form-data)
{
  "file": <KS2 file>,
  "projectId": 1
}

// Response (200 OK)
{
  "success": true,
  "sessionId": 124,
  "analysis": [
    {
      "itemNumber": 1,
      "code": "08-02-001-1",
      "name": "Земляные работы",
      "volume": 100,
      "rate": 5000,
      "total": 500000,
      "status": "Доступен"
    }
  ]
}
```

#### Экспорт результатов

**POST /api/export/excel**
```json
// Request
{
  "sessionId": 123,
  "format": "excel"
}

// Response (200 OK)
{
  "success": true,
  "fileUrl": "/exports/result_123.xlsx"
}
```

**POST /api/export/word**
```json
// Request
{
  "sessionId": 123,
  "format": "word"
}

// Response (200 OK)
{
  "success": true,
  "fileUrl": "/exports/result_123.docx"
}
```

#### Управление проектами

**GET /api/projects**
```json
// Response (200 OK)
{
  "success": true,
  "projects": [
    {
      "id": 1,
      "name": "Строительство здания",
      "description": "Смета на строительство административного здания",
      "createdAt": "2024-01-15T10:30:00Z"
    }
  ]
}
```

**POST /api/projects**
```json
// Request
{
  "name": "Новый проект",
  "description": "Описание проекта"
}

// Response (201 Created)
{
  "success": true,
  "projectId": 2
}
```

---

### Админ-панель (порт 4998)

#### Управление кодами

**GET /api/admin/codes**
```json
// Response (200 OK)
{
  "success": true,
  "codes": [
    {
      "id": 1,
      "code": "08-02-001-1",
      "name": "Земляные работы",
      "status": "Доступен",
      "unit": "м³",
      "rate": 5000,
      "equipment": 1000,
      "labor": 2000,
      "materials": 2000
    }
  ]
}
```

**POST /api/admin/codes**
```json
// Request
{
  "code": "08-02-001-1",
  "name": "Земляные работы",
  "status": "Доступен",
  "unit": "м³",
  "rate": 5000,
  "equipment": 1000,
  "labor": 2000,
  "materials": 2000
}

// Response (201 Created)
{
  "success": true,
  "message": "Code added successfully"
}
```

**PUT /api/admin/codes/:id**
```json
// Request
{
  "name": "Земляные работы (обновлённые)",
  "rate": 5500
}

// Response (200 OK)
{
  "success": true,
  "message": "Code updated successfully"
}
```

**DELETE /api/admin/codes/:id**
```json
// Response (200 OK)
{
  "success": true,
  "message": "Code deleted successfully"
}
```

#### Управление пользователями

**GET /api/admin/users**
```json
// Response (200 OK)
{
  "success": true,
  "users": [
    {
      "id": 1,
      "username": "admin",
      "email": "admin@example.com",
      "role": "admin",
      "createdAt": "2024-01-01T00:00:00Z"
    }
  ]
}
```

**PUT /api/admin/users/:id/role**
```json
// Request
{
  "role": "admin"
}

// Response (200 OK)
{
  "success": true,
  "message": "Role updated successfully"
}
```

#### Аналитика

**GET /api/admin/analytics/sessions**
```json
// Response (200 OK)
{
  "success": true,
  "sessions": [
    {
      "id": 123,
      "projectId": 1,
      "fileName": "smeta.xlsx",
      "uploadTime": "2024-01-15T10:30:00Z",
      "status": "completed"
    }
  ]
}
```

**GET /api/admin/analytics/logs**
```json
// Response (200 OK)
{
  "success": true,
  "logs": [
    {
      "id": 1,
      "endpoint": "/api/analyze/upload",
      "method": "POST",
      "userId": 1,
      "timestamp": "2024-01-15T10:30:00Z",
      "status": 200,
      "responseTime": 150
    }
  ]
}
```

---

### Загрузчик PDF (порт 4999)

#### Обработка PDF

**POST /api/pdf/upload**
```json
// Request (multipart/form-data)
{
  "file": <PDF file>
}

// Response (200 OK)
{
  "success": true,
  "pdfId": 456,
  "metadata": {
    "fileName": "norms.pdf",
    "pages": 10,
    "extractedCodes": 500
  }
}
```

**GET /api/pdf/:id**
```json
// Response (200 OK)
{
  "success": true,
  "pdf": {
    "id": 456,
    "fileName": "norms.pdf",
    "extractedData": [...]
  }
}
```

---

## Установка и настройка

### Требования

- Node.js v16+
- Microsoft SQL Server
- npm или yarn

### Настройка переменных окружения

Создайте файл `.env` в корне каждого сервиса и заполните его:

**smeta/.env**
```env
PORT=2001
DB_HOST=localhost
DB_PORT=1433
DB_USER=sa
DB_PASSWORD=your_password
DB_NAME=smeta_db
JWT_SECRET=your_jwt_secret
JWT_EXPIRES_IN=7d
UPLOAD_DIR=./uploads
LOG_LEVEL=info
```

**smeta_a/.env**
```env
PORT=4998
DB_HOST=localhost
DB_PORT=1433
DB_USER=sa
DB_PASSWORD=your_password
DB_NAME=smeta_db
JWT_SECRET=your_jwt_secret
JWT_EXPIRES_IN=7d
LOG_LEVEL=info
```

**estimator-pdf-loader/.env**
```env
PORT=4999
DB_HOST=localhost
DB_PORT=1433
DB_USER=sa
DB_PASSWORD=your_password
DB_NAME=smeta_db
UPLOAD_DIR=./uploads
LOG_LEVEL=info
```

### Установка зависимостей

```bash
# Установка зависимостей для каждого сервиса
cd smeta && npm install
cd ../smeta_a && npm install
cd ../estimator-pdf-loader && npm install
```

### Запуск приложений

```bash
# Запуск основного сервиса
cd smeta
npm start

# Запуск админ-панели
cd smeta_a
npm start

# Запуск загрузчика PDF
cd estimator-pdf-loader
npm start
```

### Инициализация базы данных

1. Создайте базу данных `smeta_db` в Microsoft SQL Server
2. Выполните SQL-скрипт инициализации (если предоставлен)
3. Проверьте подключение к БД

---

## Особенности работы

### Статусы кодов

| Статус | Описание |
|--------|----------|
| `Доступен` | Код можно применять без ограничений |
| `Нельзя применять` | Код запрещён к применению (например, реставрационные коды 51-59) |
| `Обратите внимание` | Код требует дополнительной проверки |
| `НЕ НАЙДЕН` | Код не найден в базе данных |
| `Текстовая строка` | В поле кода обнаружена текстовая строка вместо кода |

### Правила анализа

1. **Коэффициенты**: Допустимы значения от 0.01 до 100 (кроме 0 и 1)
2. **Реставрационные коды**: Коды 51-59 запрещены для обычных работ
3. **Служебный код**: Код 9999990001 пропускается при анализе
4. **Расширенные связи**:
   - `duplicate` — дублирование кода
   - `must_be_together` — коды должны применяться вместе
   - `conflict` — конфликт между кодами
   - `check_coefficient` — проверка коэффициента
   - `conditional` — условное применение

### Расширенные связи между кодами

| Тип связи | Описание |
|-----------|----------|
| `duplicate` | Код является дубликатом другого кода |
| `must_be_together` | Коды должны применяться вместе |
| `conflict` | Коды конфликтуют друг с другом |
| `check_coefficient` | Требуется проверка коэффициента |
| `conditional` | Условное применение кода |

---

## Troubleshooting

### Проблемы с подключением к БД

**Ошибка**: `Failed to connect to database`

**Решение**:
1. Проверьте параметры подключения в `.env`
2. Убедитесь, что SQL Server запущен
3. Проверьте сетевые настройки и брандмауэр

### Проблемы с портами

**Ошибка**: `Port already in use`

**Решение**:
1. Измените порт в `.env` файлах
2. Убедитесь, что другие приложения не используют порты 2001, 4998, 4999

### Проблемы с загрузкой файлов

**Ошибка**: `File upload failed`

**Решение**:
1. Проверьте размер загружаемого файла (лимит указывается в конфигурации)
2. Убедитесь, что директория uploads существует и доступна для записи

### Проблемы с JWT

**Ошибка**: `Invalid token`

**Решение**:
1. Проверьте `JWT_SECRET` в `.env`
2. Убедитесь, что токен не истёк
3. Попробуйте войти заново

---

## Технологии

- **Backend**: Node.js, Express.js
- **Database**: Microsoft SQL Server (mssql)
- **Authentication**: bcryptjs, jsonwebtoken
- **File Processing**: xlsx, docx, exceljs, pdf-parse
- **File Upload**: multer
- **Frontend**: Vanilla JS, HTML5, CSS3

---

## Контакты

Для вопросов и предложений по улучшению системы обращайтесь к разработчикам проекта.

---

*Создано для автоматизации и повышения качества анализа сметной документации.*