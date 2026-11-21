# Лабораторная работа №8 — ответы на контрольные вопросы

Примеры взяты из проекта: [`Dockerfile`](../Dockerfile), [`client/Dockerfile`](../client/Dockerfile), [`docker-compose.yml`](../docker-compose.yml).

---

### 1. Чем отличается Docker-образ от Docker-контейнера?

**Образ** (image) — неизменяемый шаблон: слои файловой системы (ОС, Node.js, зависимости, код) и метаданные (команда запуска, порты, переменные). Образ собирается по `Dockerfile` (`docker build`) или скачивается из реестра.

**Контейнер** — запущенный экземпляр образа: изолированный процесс со своей файловой системой (слои образа плюс тонкий записываемый слой), сетью и переменными окружения. Из одного образа можно запустить сколько угодно контейнеров. Сравнение: образ — класс, контейнер — объект; или образ — установочный диск, контейнер — установленная и запущенная программа.

В проекте `blablacar-backend` — образ, а `docker compose up` создаёт из него контейнер с тем же именем.

### 2. Для чего используется инструкция `COPY --from=builder` в многоэтапной сборке?

Она копирует файлы **из предыдущего этапа сборки** в текущий. Первый этап (`FROM node:22-alpine AS builder`) содержит Node.js и `node_modules` (сотни мегабайт) и нужен только чтобы выполнить `npm run build`. Второй этап начинается с чистого `nginx:alpine` и забирает из первого лишь результат:

```dockerfile
COPY --from=builder /app/dist /usr/share/nginx/html
```

Всё остальное из этапа `builder` в итоговый образ не попадает. Результат: образ frontend весит ~75 МБ вместо ~500 МБ, внутри нет исходников и инструментов сборки (меньше уязвимостей).

### 3. Как в Docker Compose организовать связь между контейнерами по имени сервиса?

Compose создаёт для проекта сеть, а встроенный DNS Docker резолвит **имя сервиса** в IP контейнера. Достаточно, чтобы сервисы были в одной сети, и обращаться к ним по имени:

```yaml
backend:
  environment:
    MONGO_URI: mongodb://mongo:27017/blablacar   # mongo — имя сервиса, не localhost
  networks: [backend-net, frontend-net]
```

В nginx: `proxy_pass http://backend:3000`. `localhost` внутри контейнера указывает на сам контейнер, поэтому он здесь не подходит.

### 4. Что такое том (volume) и зачем он нужен для базы данных?

Том — хранилище, которым управляет Docker. Оно живёт **отдельно от жизненного цикла контейнера** и монтируется в контейнер по указанному пути. Файлы контейнера (записываемый слой) исчезают при его удалении, а том остаётся.

```yaml
mongo:
  volumes:
    - mongo-data:/data/db     # здесь MongoDB хранит файлы базы
volumes:
  mongo-data:
```

Для БД это критично: пересоздание контейнера (обновление образа, `docker compose down` / `up`) не должно стирать данные. В проекте есть второй том — `backend-logs:/app/logs` для журнала запросов.

### 5. Как посмотреть логи запущенных контейнеров?

```powershell
docker compose logs              # все сервисы
docker compose logs -f backend   # один сервис, в реальном времени (-f = follow)
docker compose logs --tail 50 frontend
docker logs blablacar-backend    # по имени контейнера
```

Docker сохраняет то, что процесс пишет в stdout и stderr. Файловые логи, такие как наш `access.log`, смотрят внутри контейнера: `docker compose exec backend tail logs/access.log`.

### 6. Как уменьшить размер Docker-образа? Назовите не менее 3 способов.

1. **Лёгкий базовый образ**: `node:22-alpine` (~160 МБ) вместо `node:22` (~1 ГБ); `nginx:alpine`.
2. **Многоэтапная сборка**: инструменты сборки остаются в этапе `builder` (вопрос 2).
3. **Только production-зависимости**: `npm ci --omit=dev` (без nodemon, eslint и т.п.).
4. **`.dockerignore`**: не копировать `node_modules`, `.git`, документацию, `.env`.
5. **Чистить кэш в том же слое**: `RUN npm ci --omit=dev && npm cache clean --force`.
6. **Объединять команды `RUN`** и удалять временные файлы в том же слое, где они созданы.

### 7. Какая инструкция Dockerfile задаёт команду по умолчанию при запуске контейнера?

`CMD`. В проекте:

```dockerfile
CMD ["node", "server.js"]                 # backend
CMD ["nginx", "-g", "daemon off;"]        # frontend
```

Её можно переопределить при запуске: `docker run blablacar-backend node seed/seed.js`. Exec-форма (JSON-массив) предпочтительнее: процесс получает PID 1 и сигналы `SIGTERM`. Поэтому у нас работает корректная остановка сервера.

### 8. В чём разница между CMD и ENTRYPOINT?

- **`ENTRYPOINT`** задаёт исполняемый файл — «чем является контейнер». Аргументы `docker run образ …` **добавляются** к нему. Заменить его можно только флагом `--entrypoint`.
- **`CMD`** задаёт команду (или аргументы) по умолчанию, которые **полностью заменяются**, если в `docker run` указана своя команда.

Вместе: `ENTRYPOINT ["node"]` + `CMD ["server.js"]`. Тогда `docker run img` запустит `node server.js`, а `docker run img seed/seed.js` — `node seed/seed.js`. Частый приём: `ENTRYPOINT` — скрипт подготовки (миграции, ожидание БД), который в конце делает `exec "$@"` и запускает `CMD`.

### 9. Как в Docker Compose задать зависимость запуска контейнеров (чтобы база данных стартовала раньше backend)?

Через `depends_on`. Простая форма ждёт только **старта** контейнера, а не готовности базы. Поэтому в проекте используется условие по healthcheck:

```yaml
mongo:
  healthcheck:
    test: ["CMD", "mongosh", "--quiet", "--eval", "db.adminCommand('ping').ok"]
backend:
  depends_on:
    mongo:
      condition: service_healthy   # backend запустится, когда mongo ответит на ping
frontend:
  depends_on:
    backend:
      condition: service_healthy
```

Порядок запуска: mongo (healthy) → backend и mongo-express → backend (healthy) → frontend.

### 10. Как выполнить команду внутри запущенного контейнера (например, зайти в оболочку)?

```powershell
docker compose exec backend sh              # оболочка (в alpine — sh, не bash)
docker exec -it blablacar-backend sh        # то же через docker
docker compose exec backend npm run seed    # разовая команда
docker compose exec mongo mongosh blablacar # консоль MongoDB
```

`-it` — интерактивный режим с терминалом (в `docker compose exec` включён по умолчанию). Выйти — `exit`.

### 11. Как пробросить порт с хоста в контейнер в Docker Compose?

Секция `ports` в формате `"порт_хоста:порт_контейнера"`:

```yaml
frontend:
  ports:
    - "${FRONTEND_PORT:-80}:80"          # http://localhost → nginx в контейнере
backend:
  ports:
    - "3000:3000"
mongo:
  ports:
    - "127.0.0.1:27017:27017"            # только с этого компьютера, не из сети
```

`EXPOSE` в Dockerfile лишь документирует порт и сам ничего не пробрасывает. Контейнеры одной сети общаются по внутренним портам и без `ports`.

### 12. Как в Docker Compose использовать файл .env для переменных окружения?

1. **Подстановка в `docker-compose.yml`.** Compose автоматически читает `.env` из папки проекта, а `${ИМЯ}` заменяется значением:
   ```yaml
   JWT_SECRET: ${JWT_SECRET:?Создайте .env из .env.example}   # обязательна, иначе ошибка
   ports: ["${FRONTEND_PORT:-80}:80"]                          # значение по умолчанию 80
   image: ${MONGO_IMAGE:-mongo:7}
   ```
2. **Передача файла целиком в контейнер**: `env_file: .env`.

Сам `.env` в git не коммитится (он в `.gitignore` и `.dockerignore`), в репозитории лежит шаблон `.env.example`.

### 13. Что такое healthcheck в Docker и зачем он нужен?

Healthcheck — команда, которую Docker периодически запускает внутри контейнера, чтобы понять, **работает ли приложение**, а не просто запущен ли процесс. Статусы: `starting` → `healthy` / `unhealthy`.

```dockerfile
HEALTHCHECK --interval=10s --timeout=3s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/health || exit 1
```

Наш `/health` отвечает `503`, если потеряна связь с MongoDB. Зачем это нужно:
- `depends_on: condition: service_healthy` — запуск зависимых сервисов только после готовности;
- статус виден в `docker ps`;
- оркестраторы (Docker Swarm, Kubernetes) перезапускают нездоровые контейнеры и не шлют на них трафик.

### 14. Как опубликовать собственный образ в альтернативный реестр (например, GitLab Container Registry)?

```powershell
docker login registry.gitlab.com                                   # логин + access token
docker tag blablacar-backend registry.gitlab.com/<user>/<project>/backend:1.0
docker push registry.gitlab.com/<user>/<project>/backend:1.0
# на другом компьютере:
docker pull registry.gitlab.com/<user>/<project>/backend:1.0
```

Имя образа должно начинаться с адреса реестра. Так же работают GitHub (`ghcr.io`), Yandex Container Registry и self-hosted Harbor. Для ограничений Docker Hub в РБ в проекте предусмотрены зеркала: `registry-mirrors` в настройках Docker и переменные `NODE_IMAGE` / `MONGO_IMAGE` в `.env` (README, раздел 6).

### 15. Что произойдёт, если не смонтировать volume для базы данных? Что будет при перезапуске контейнера?

Данные запишутся в записываемый слой контейнера.
- **Перезапуск** (`docker compose restart`, `stop` / `start`) — данные **сохранятся**: контейнер тот же, слой на месте.
- **Удаление контейнера** (`docker compose down` → `up`, `docker rm`) — новый контейнер стартует с **чистой базой**, данные для приложения потеряны.

Кроме того, запись в слой контейнера медленнее (copy-on-write), а данные нельзя удобно забэкапить или подключить к другому контейнеру. Официальный образ `mongo` объявляет `VOLUME /data/db`, поэтому без явного тома Docker создаст анонимный том со случайным именем. После `docker compose down` → `up` новый контейнер получит **новый пустой** анонимный том. Старый останется «висеть» без имени, и его легко удалить через `docker volume prune`.

### 16. Как в Docker Compose масштабировать сервис (например, backend) до нескольких экземпляров? Какие ограничения?

```powershell
docker compose up -d --scale backend=3
```
или в файле: `deploy: { replicas: 3 }`. Docker DNS отдаёт по имени `backend` IP всех реплик, и nginx распределяет запросы между ними.

Ограничения:
- **Нельзя фиксировать `container_name` и публиковать один и тот же порт хоста** (`3000:3000`): три контейнера не могут занять один порт. Нужно убрать `ports` у backend (ходить только через nginx) или задать диапазон `"3000-3002:3000"`.
- **Состояние в памяти не общее.** У нас Socket.IO хранит комнаты и список онлайн в памяти процесса. Нужны `@socket.io/redis-adapter` и **sticky sessions** в nginx (`ip_hash`), иначе long polling ломается, а сообщения не доходят до клиентов на другой реплике.
- Сессии и кэш тоже нужно выносить во внешнее хранилище (Redis). JWT в cookie здесь подходит хорошо, потому что сервер не хранит сессий.
- Базу данных так не масштабируют: для MongoDB нужен replica set или шардирование.
- Compose — инструмент для одной машины; для настоящего масштабирования используют Docker Swarm или Kubernetes.
