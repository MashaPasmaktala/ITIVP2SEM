const fs = require('fs');
const path = require('path');

// Лаба 8: журнал запросов. Пишется в logs/access.log (в Docker эта папка — отдельный том),
// чтобы логи переживали пересоздание контейнера. Посмотреть: docker compose exec backend tail logs/access.log
const LOG_DIR = process.env.LOG_DIR || path.join(__dirname, '..', 'logs');

let stream = null;
try {
  fs.mkdirSync(LOG_DIR, { recursive: true });
  stream = fs.createWriteStream(path.join(LOG_DIR, 'access.log'), { flags: 'a' });
} catch (err) {
  console.warn('⚠️  Не удалось открыть файл логов:', err.message);
}

const safeDecode = (url) => {
  try {
    return decodeURI(url);
  } catch {
    return url;
  }
};

// 2026-11-22T10:15:03.120Z 127.0.0.1 GET /trips?from=Минск 200 12ms
function requestLogger(req, res, next) {
  const start = Date.now();
  res.on('finish', () => {
    if (!stream || req.originalUrl === '/health') return; // healthcheck не засоряет лог
    const line = `${new Date().toISOString()} ${req.ip} ${req.method} ${safeDecode(req.originalUrl)} ${res.statusCode} ${Date.now() - start}ms\n`;
    stream.write(line);
  });
  next();
}

module.exports = { requestLogger, LOG_DIR };
