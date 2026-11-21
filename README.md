# 🚗 Попутчик — сервис совместных поездок (аналог BlaBlaCar)

Курсовой проект по ИТИВП. **Ветка `28` — Лабораторная работа №8: контейнеризация с Docker.**

Водители публикуют поездки, пассажиры ищут их и бронируют места, договариваются в чате в реальном времени, после поездки оставляют отзывы. Администратор видит статистику и кто сейчас онлайн. Всё приложение (база, сервер, сайт) поднимается **одной командой** `docker compose up --build`.

| Часть | Технологии |
|---|---|
| Сервер | Node.js 22, Express 5, Socket.IO 4, MongoDB + Mongoose 9, JWT (HttpOnly cookie) |
| Клиент | React 19, Vite, React Router, Axios, socket.io-client, lucide-react |
| Инфраструктура | **Docker, Docker Compose, nginx (reverse proxy), MongoDB 7, mongo-express** |

| Лаба | Ветка | Описание |
|---|---|---|
| 6 — MongoDB | `26` | [docs/lab6-mongodb.md](docs/lab6-mongodb.md) · [контрольные вопросы](docs/kontrolnye-voprosy-lab6.md) |
| 7 — WebSocket | `27` | [docs/lab7-websocket.md](docs/lab7-websocket.md) · [контрольные вопросы](docs/kontrolnye-voprosy-lab7.md) |
| **8 — Docker** | **`28`** | этот README · [контрольные вопросы](docs/kontrolnye-voprosy-lab8.md) |

---

## Содержание
1. [Запуск в Docker — одна команда (лаба 8)](#1-запуск-в-docker--одна-команда-лаба-8)
2. [Запуск для разработки (npm run dev:all)](#2-запуск-для-разработки-npm-run-devall)
3. [Тестовые аккаунты](#3-тестовые-аккаунты)
4. [Лаба 8: что сделано](#4-лаба-8-что-сделано)
5. [Что показывать на защите лабы 8](#5-что-показывать-на-защите-лабы-8)
6. [Если Docker Hub недоступен (зеркала для РБ)](#6-если-docker-hub-недоступен-зеркала-для-рб)
7. [Полезные команды Docker](#7-полезные-команды-docker)
8. [Описание API (REST)](#8-описание-api-rest)
9. [Структура проекта](#9-структура-проекта)
10. [Частые проблемы](#10-частые-проблемы)
11. [Как залить в GitHub](#11-как-залить-в-github-ветка-28)

---

## 1. Запуск в Docker — одна команда (лаба 8)

Нужен только **Docker Desktop** (https://www.docker.com/products/docker-desktop/, при установке оставить WSL 2). Node.js для этого режима не нужен.

Открой папку проекта в VS Code → **Terminal → New Terminal** (PowerShell):

```powershell
git checkout 28                    # ветка лабы
Copy-Item .env.example .env        # настройки (один раз)
docker compose up --build          # собрать образы и запустить всё
```

Первая сборка занимает 2–5 минут (скачиваются образы node, nginx, mongo). Когда в логе появится `🚀 Server running`, открывай:

| Адрес | Что это |
|---|---|
| **http://localhost** | Сайт (nginx отдаёт React и проксирует API и WebSocket) |
| http://localhost:3000/health | Backend напрямую — `{"status":"ok","db":true}` |
| http://localhost/api/health | То же, но через nginx (reverse proxy) |
| http://localhost:8081 | mongo-express — просмотр базы (логин `admin`, пароль `pass`) |

При первом запуске база **сама заполняется** тестовыми данными (`SEED_IF_EMPTY=true`), так что можно сразу входить.

- Запустить в фоне: `docker compose up --build -d`, логи: `docker compose logs -f`.
- Остановить: `Ctrl+C` или `docker compose down`. Данные сохраняются в томе.
- Остановить **и удалить базу**: `docker compose down -v`.

> Порт 80 занят? В `.env` поставь `FRONTEND_PORT=8080` и открывай http://localhost:8080. Порт 27017 занят своим MongoDB? Поставь `MONGO_PORT=27018`.

---

## 2. Запуск для разработки (npm run dev:all)

Как в лабах 6–7: в Docker работает только база, а сервер и клиент запускаются через npm с горячей перезагрузкой. Нужен **Node.js 20+**.

```powershell
docker compose up -d mongo mongo-express   # только MongoDB и mongo-express
Copy-Item .env.example .env                # если ещё нет
npm run install:all                        # зависимости сервера и клиента
npm run seed                               # тестовые данные
npm run dev:all                            # сервер :3000 + клиент :5173
```

Сайт: **http://localhost:5173**. Перед этим останови контейнеры приложения, если они запущены: `docker compose stop backend frontend` (иначе порт 3000 занят).

---

## 3. Тестовые аккаунты

Пароль у всех: **`123456`**. На странице входа есть кнопки быстрого входа под каждым аккаунтом.

| Email | Роль | Что может |
|---|---|---|
| `admin@test.com` | Админ | Статистика, управление пользователями, редактирование/удаление любых поездок и отзывов |
| `ivan@test.com` | Водитель | Публикует свои поездки, видит пассажиров, управляет остановками и статусом |
| `maria@test.com` | Водитель | — « — |
| `petr@test.com` | Водитель | — « — |
| `anna@test.com` | Пассажир | Ищет и бронирует поездки, меняет/отменяет брони, оставляет отзывы |
| `oleg@test.com` | Пассажир | — « — |
| `kate@test.com` | Пассажир | — « — |

Любой новый пользователь может стать водителем: **Профиль → «Стать водителем»** (нужно указать машину).

---

## 4. Лаба 8: что сделано

### Файлы

| Файл | Что делает |
|---|---|
| [`Dockerfile`](Dockerfile) | Образ backend: `node:22-alpine`, `npm ci --omit=dev`, запуск не от root, `HEALTHCHECK` по `/health` |
| [`client/Dockerfile`](client/Dockerfile) | Образ frontend, **многоэтапная сборка**: этап `builder` собирает React (`npm run build`), во второй этап (`nginx:alpine`) копируется только `dist` через `COPY --from=builder` |
| [`client/nginx/default.conf`](client/nginx/default.conf) | nginx: раздача SPA, `/api/` → backend, `/socket.io/` → backend с `Upgrade` (WebSocket), gzip, кэш статики |
| [`docker-compose.yml`](docker-compose.yml) | 4 сервиса: `mongo`, `backend`, `frontend`, `mongo-express`; тома, сети, healthcheck, `depends_on: service_healthy` |
| [`.dockerignore`](.dockerignore), [`client/.dockerignore`](client/.dockerignore) | Не копировать в образ `node_modules`, `.env`, `.git`, документацию |
| [`utils/logger.js`](utils/logger.js) | Журнал запросов в `/app/logs/access.log` (том `backend-logs`) |
| `package-lock.json` (оба) | Теперь в репозитории — нужны для воспроизводимого `npm ci` |

### Схема контейнеров

```
                    Браузер
                       │  http://localhost  (порт 80)
                       ▼
 ┌──────────────── frontend-net ─────────────────┐
 │  frontend (nginx)                              │
 │   /            → React (dist)                  │
 │   /api/*       → http://backend:3000/*         │
 │   /socket.io/* → http://backend:3000 (WS)      │
 │                     │                          │
 │                     ▼                          │
 │              backend (Node.js) :3000  ◄────────┼── localhost:3000 (для проверки)
 └─────────────────────┬──────────────────────────┘
 ┌──────────────── backend-net ──────────────────┐
 │              backend ──► mongo:27017           │   том mongo-data → /data/db
 │       mongo-express ──► mongo                  │   том backend-logs → /app/logs
 └────────────────────────────────────────────────┘
   frontend НЕ подключён к backend-net → до базы ему не достучаться
```

Контейнеры находят друг друга **по имени сервиса**: Docker DNS превращает `mongo` и `backend` в IP-адреса. Поэтому в compose задано `MONGO_URI=mongodb://mongo:27017/blablacar`, а не `localhost`.

### Дополнительные требования (выполнено 8 из 8)

| Требование | Как сделано |
|---|---|
| **Переменные окружения из `.env`** | `JWT_SECRET`, порты и образы подставляются из `.env` (`${JWT_SECRET}`); без `JWT_SECRET` compose не запустится и подскажет, что делать |
| **Healthcheck для backend** | `GET /health` → `200`, если есть связь с MongoDB, иначе `503`; в `Dockerfile` — `HEALTHCHECK` через `wget` |
| **Healthcheck для БД + `service_healthy`** | `mongo` проверяется через `mongosh … ping`; backend стартует только после `mongo: service_healthy`, frontend — после `backend: service_healthy` |
| **Том для логов backend** | `backend-logs:/app/logs`, файл `access.log` переживает пересоздание контейнера |
| **mongo-express** | веб-интерфейс к базе на http://localhost:8081 |
| **Изоляция сетей** | `frontend-net` (nginx ↔ backend) и `backend-net` (backend ↔ mongo ↔ mongo-express) |
| **Reverse proxy (nginx)** | фронтенд и API на одном адресе, проксирование WebSocket для чата (лаба 7) |
| Сверх задания | автозаполнение пустой базы; корректная остановка по `SIGTERM`; запуск backend от пользователя `node`; порты Mongo и mongo-express открыты только для `127.0.0.1`; образы можно переопределить для зеркал |

### Изменения в коде
- `server.js`: `trust proxy` (за nginx), журнал запросов, автосид при `SEED_IF_EMPTY=true`, обработка `SIGTERM` и `SIGINT`.
- `seed/seed.js`: экспортирует `seedData()`, чтобы сервер мог заполнить пустую базу сам.
- Клиент собирается с `VITE_API_URL=/api`, а Socket.IO подключается к тому же адресу, что и сайт. Эта логика была заложена в `socket.js` ещё в лабе 7.

---

## 5. Что показывать на защите лабы 8

1. **Сборка и запуск:** `docker compose up --build`. Видно, как строятся оба образа: у frontend два этапа (`builder` и nginx).
2. **`docker ps`** — 4 контейнера, у `mongo`, `backend` и `frontend` статус `(healthy)`. Это скриншот для отчёта.
3. **http://localhost** — работающий сайт (скриншот). Войти как Иван и Анна в двух окнах: чат работает через nginx.
4. **http://localhost:3000/health** — backend доступен напрямую. **http://localhost/api/health** — через reverse proxy.
5. **Многоэтапная сборка:** `docker images` → `blablacar-frontend` весит ~75 МБ: внутри только nginx и статика, без Node.js и node_modules.
6. **Healthcheck:** `docker inspect --format "{{json .State.Health}}" blablacar-backend`.
7. **Том для данных:** `docker compose down` → `docker compose up -d` — поездки и сообщения на месте. А после `down -v` база создаётся заново.
8. **Логи:** `docker compose logs backend` и файл в томе: `docker compose exec backend tail logs/access.log`.
9. **Изоляция сетей:**
   ```powershell
   docker compose exec frontend wget -qO- http://backend:3000/health   # ✅ отвечает
   docker compose exec frontend wget -qO- http://mongo:27017            # ❌ bad address — базы не видно
   ```
10. **Вход в контейнер:** `docker compose exec backend sh` → `whoami` (выдаст `node`, не root) → `exit`.
11. **mongo-express:** http://localhost:8081 → база `blablacar` → коллекции `trips`, `messages`.

### Скриншоты для отчёта
1. Вывод `docker compose up --build` (сборка, оба этапа frontend).
2. `docker ps` с healthy-контейнерами.
3. Сайт на http://localhost.
4. `http://localhost/api/health` и `http://localhost:3000/health`.
5. `docker images` (размеры образов).
6. Проверка изоляции сетей (`wget` из frontend).
7. mongo-express на http://localhost:8081.

---

## 6. Если Docker Hub недоступен (зеркала для РБ)

**Способ 1 — зеркало для всего Docker (рекомендуется).** Docker Desktop → ⚙️ **Settings → Docker Engine**, добавить в JSON строку `registry-mirrors` и нажать **Apply & restart**:

```json
{
  "registry-mirrors": ["https://mirror.gcr.io", "https://dockerhub.timeweb.cloud"]
}
```

На Linux то же самое пишется в `/etc/docker/daemon.json`, затем `sudo systemctl restart docker`.

**Способ 2 — указать образы из зеркала в `.env`** (без настройки Docker):

```env
NODE_IMAGE=mirror.gcr.io/library/node:22-alpine
NGINX_IMAGE=mirror.gcr.io/library/nginx:1.27-alpine
MONGO_IMAGE=mirror.gcr.io/library/mongo:7
MONGO_EXPRESS_IMAGE=mirror.gcr.io/library/mongo-express:1.0.2
```

Dockerfile'ы принимают базовый образ через `ARG NODE_IMAGE` и `ARG NGINX_IMAGE`, а compose передаёт их из `.env`.

**Свой образ в GitLab Container Registry:**

```powershell
docker login registry.gitlab.com
docker tag blablacar-backend registry.gitlab.com/<логин>/<проект>/backend:1.0
docker push registry.gitlab.com/<логин>/<проект>/backend:1.0
```

---

## 7. Полезные команды Docker

| Команда | Что делает |
|---|---|
| `docker compose up --build` | Собрать образы и запустить всё |
| `docker compose up -d` | Запустить в фоне |
| `docker compose ps` / `docker ps` | Список контейнеров и их статус (healthy / unhealthy) |
| `docker compose logs -f backend` | Логи сервиса в реальном времени |
| `docker compose exec backend sh` | Зайти в оболочку контейнера |
| `docker compose exec backend npm run seed` | Пересоздать тестовые данные в Docker-базе |
| `docker compose restart backend` | Перезапустить сервис |
| `docker compose down` | Остановить и удалить контейнеры (тома остаются) |
| `docker compose down -v` | То же + удалить тома (база и логи) |
| `docker images` | Образы и их размер |
| `docker volume ls` / `docker network ls` | Тома и сети проекта (`itivp2sem_…`) |

---

## 8. Описание API (REST)

🔓 — всем, 👤 — авторизованным, 🚘 — водителю (своей поездкой) или админу, 🛠 — админу

### Авторизация `/auth`
| Метод | Путь | Доступ | Описание |
|---|---|---|---|
| POST | `/auth/register` | 🔓 | Регистрация `{ email, password, name }` |
| POST | `/auth/login` | 🔓 | Вход, ставит cookie `token` и возвращает `{ token, user }` |
| POST | `/auth/logout` | 🔓 | Выход (очистка cookie) |
| GET | `/auth/me` | 👤 | Текущий пользователь |

### Поездки `/trips`
| Метод | Путь | Доступ | Описание |
|---|---|---|---|
| GET | `/trips` | 🔓 | Поиск: `from, to, date, minPrice, maxPrice, seats, tag, sort, page, limit, all` |
| GET | `/trips/:id` | 🔓 | Поездка + рейтинг водителя (+ пассажиры для владельца, + моя бронь) |
| POST | `/trips` | 🚘 | Создать |
| PUT | `/trips/:id` | 🚘 | Изменить (только переданные поля) |
| DELETE | `/trips/:id` | 🚘 | Удалить (брони удаляются каскадно) |
| PATCH | `/trips/:id/status` | 🚘 | `{ status: completed / cancelled }` |
| POST | `/trips/:id/stops` | 🚘 | Добавить остановку (`$push`) |
| DELETE | `/trips/:id/stops/:stopId` | 🚘 | Удалить остановку (`$pull`) |
| POST | `/trips/:id/reviews` | 👤 | Отзыв (только пассажир этой поездки, один раз) |
| PATCH | `/trips/:id/reviews/:reviewId` | 👤 | Изменить свой отзыв (позиционный `$`) |
| DELETE | `/trips/:id/reviews/:reviewId` | 👤 | Удалить свой отзыв (админ — любой) |
| POST | `/trips/:id/book` | 👤 | Забронировать `{ seats: 1..4 }` |
| GET | `/trips/my-bookings` | 👤 | Мои брони |
| PATCH | `/trips/my-bookings/:id` | 👤 | Изменить количество мест |
| DELETE | `/trips/my-bookings/:id` | 👤 | Отменить бронь |
| GET | `/trips/driver/mine` | 🚘 | Мои поездки как водителя + пассажиры |

### Профиль и пользователи
| Метод | Путь | Доступ | Описание |
|---|---|---|---|
| GET | `/profile` | 👤 | Мой профиль |
| PUT | `/profile` | 👤 | Изменить `{ profile: {...}, car: {...} }` |
| PUT | `/profile/password` | 👤 | Сменить пароль `{ oldPassword, newPassword }` |
| POST | `/profile/become-driver` | 👤 | Стать водителем `{ car: { brand, model, ... } }` |
| GET | `/users/:id/public` | 🔓 | Публичный профиль водителя с рейтингом |

### Админ `/admin`
| Метод | Путь | Доступ | Описание |
|---|---|---|---|
| GET | `/admin/stats` | 🛠 | Статистика (aggregation) |
| GET | `/admin/users` | 🛠 | Пользователи `?role=&q=` |
| PATCH | `/admin/users/:id/role` | 🛠 | Сменить роль |
| PATCH | `/admin/users/:id/block` | 🛠 | Заблокировать / разблокировать |
| DELETE | `/admin/users/:id` | 🛠 | Удалить вместе с поездками и бронями |

### Лаба 7: уведомления и чаты
| Метод | Путь | Доступ | Описание |
|---|---|---|---|
| GET | `/notifications` | 👤 | Последние 30 уведомлений + `unread` |
| PATCH | `/notifications/read-all` | 👤 | Прочитать все |
| PATCH | `/notifications/:id/read` | 👤 | Прочитать одно |
| DELETE | `/notifications` | 👤 | Очистить |
| GET | `/chats` | 👤 | Мои чаты: последнее сообщение и непрочитанные (aggregation) |
| GET | `/chats/unread-count` | 👤 | Сколько непрочитанных сообщений |
| GET | `/chats/:tripId/messages?before=&limit=` | 👤 | История чата через REST (для Postman) |
| GET | `/health` | 🔓 | Healthcheck: `200` — сервер и БД живы, `503` — нет БД |

> В Docker все эти пути доступны и через nginx с префиксом `/api`: `http://localhost/api/trips`, `http://localhost/api/health`.

---

## 9. Структура проекта

```
├── Dockerfile              # ★ ЛАБА 8: образ backend
├── .dockerignore           # ★ что не копировать в образ
├── docker-compose.yml      # ★ mongo + backend + frontend + mongo-express, тома, сети, healthcheck
├── server.js               # Express + Socket.IO; /health, автосид, корректная остановка
├── db.js                   # подключение к MongoDB
├── socket/index.js         # лаба 7: события Socket.IO
├── services/notify.js      # уведомления (MongoDB + сокет)
├── models/                 # User, Trip, Booking, Message, Notification
├── routes/                 # auth, trips, profile, users, admin, chats, notifications
├── middleware/auth.js
├── utils/                  # http.js, ★ logger.js (журнал в logs/)
├── seed/seed.js            # тестовые данные (npm run seed или автосид в Docker)
├── scripts/socket-test.js  # автотест Socket.IO (npm run test:socket)
├── docs/                   # описания лаб 6–7, контрольные вопросы, коллекция Postman
└── client/
    ├── Dockerfile          # ★ многоэтапная сборка: node → nginx
    ├── .dockerignore
    ├── nginx/default.conf  # ★ SPA + reverse proxy /api и /socket.io
    └── src/                # React-приложение (см. docs/lab7-websocket.md)
```

---

## 10. Частые проблемы

| Проблема | Решение |
|---|---|
| `docker: command not found` / `error during connect` | Запусти Docker Desktop и дождись, пока кит в трее перестанет мигать |
| Docker Desktop просит WSL | В PowerShell **от администратора**: `wsl --install`, перезагрузить ПК |
| `❌ Ошибка подключения к MongoDB` (режим разработки) | Проверь `docker ps` — должен быть контейнер `blablacar-mongo`. Если нет: `docker compose up -d mongo mongo-express` |
| `❌ Не задан JWT_SECRET` | Не создан `.env`: `Copy-Item .env.example .env` |
| `port 27017 is already allocated` / `address already in use` | Уже установлен свой MongoDB. В `.env` поставь `MONGO_PORT=27018` (для полного Docker-режима этого достаточно) или останови службу MongoDB |
| `EADDRINUSE :3000` / `:5173` | Порт занят старым процессом — закрой другие терминалы или перезапусти VS Code |
| `npm run ...` ругается на Execution Policy | В PowerShell: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` |
| Ошибка при `npm install` у `bcrypt` | Удали `node_modules` и выполни `npm install` ещё раз; проверь, что Node.js 20+ (`node -v`) |
| На сайте «Ошибка загрузки — сервер запущен?» | Сервер не запущен или упал — смотри терминал с `[server]` |
| После `seed` «неверный пароль» | Пароль у всех тестовых аккаунтов `123456` |
| В шапке «офлайн», чат «Нет соединения» | Сервер не запущен или упал — смотри терминал `[server]`. Клиент переподключится сам |
| Во втором окне вошёл тот же пользователь | Cookie общие для всех обычных окон браузера — второе окно открой **инкогнито** или в другом браузере |
| Нет всплывашки «… в сети» | Её видят только **другие** пользователи, и только если это первая вкладка вошедшего |
| `Cannot find module 'socket.io'` | Не установлены новые пакеты: `npm run install:all` |
| `ports are not available … :80` | Порт 80 занят (IIS, Skype, другой веб-сервер). В `.env`: `FRONTEND_PORT=8080`, открывать http://localhost:8080 |
| `EADDRINUSE :3000` при `npm run dev` | Запущен контейнер `blablacar-backend`. Остановить: `docker compose stop backend frontend` |
| `failed to resolve source metadata … docker.io` / `TLS handshake timeout` | Docker Hub недоступен — настрой зеркало (раздел 6) |
| Изменил код, а в Docker старая версия | Пересобрать образы: `docker compose up --build` |
| Нужно начать с чистой базой | `docker compose down -v` (удалит тома) → `docker compose up --build` — база заполнится заново |
| Контейнер `backend` в статусе `unhealthy` | `docker compose logs backend` — обычно нет `JWT_SECRET` в `.env` или нет связи с mongo |

---

## 11. Как залить в GitHub (ветка 28)

```powershell
git push -u origin 28
```
На GitHub появится ветка `28`, ссылку на неё прикладывать к отчёту.
