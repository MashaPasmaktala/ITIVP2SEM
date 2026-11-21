# =====================================================================
# ЛАБА 8. Образ backend (Node.js + Express + Socket.IO)
# Сборка вручную:  docker build -t blablacar-backend .
# Обычно собирается через docker compose up --build
# =====================================================================

# Базовый образ можно переопределить, если Docker Hub недоступен (см. README):
#   docker build --build-arg NODE_IMAGE=mirror.gcr.io/library/node:22-alpine .
ARG NODE_IMAGE=node:22-alpine
FROM ${NODE_IMAGE}

# Рабочая папка внутри контейнера
WORKDIR /app

# Сначала копируем только package*.json и ставим зависимости.
# Docker кэширует этот слой: пока зависимости не менялись, npm ci повторно не выполняется.
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Потом — исходный код (что НЕ копировать, указано в .dockerignore)
COPY . .

# Папка для логов (на неё в docker-compose смонтирован том) и запуск не от root
RUN mkdir -p /app/logs && chown -R node:node /app/logs
USER node

ENV NODE_ENV=production \
    PORT=3000 \
    LOG_DIR=/app/logs

EXPOSE 3000

# Docker сам проверяет, жив ли сервер: /health отвечает 200, только если есть связь с MongoDB
HEALTHCHECK --interval=10s --timeout=3s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/health || exit 1

CMD ["node", "server.js"]
