# =====================================================================
# ЛАБА 8. Образ frontend — многоэтапная сборка (multi-stage build)
#   Этап 1 (builder): Node.js собирает React-приложение → папка dist
#   Этап 2: nginx раздаёт статику и проксирует /api и /socket.io на backend
# В итоговый образ попадает только nginx + dist (~50 МБ вместо ~500 МБ с node_modules)
# =====================================================================
ARG NODE_IMAGE=node:22-alpine
ARG NGINX_IMAGE=nginx:1.27-alpine

# ---------- Этап 1: сборка ----------
FROM ${NODE_IMAGE} AS builder
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
# Адрес API для production-сборки: тот же домен, префикс /api (его проксирует nginx)
ARG VITE_API_URL=/api
ENV VITE_API_URL=${VITE_API_URL}
RUN npm run build

# ---------- Этап 2: nginx ----------
FROM ${NGINX_IMAGE}

# Конфиг nginx: SPA + reverse proxy на backend
COPY nginx/default.conf /etc/nginx/conf.d/default.conf
# Из первого этапа берём ТОЛЬКО собранные файлы
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=10s --timeout=3s --retries=3 \
  CMD wget -qO- http://127.0.0.1/nginx-health || exit 1

CMD ["nginx", "-g", "daemon off;"]
