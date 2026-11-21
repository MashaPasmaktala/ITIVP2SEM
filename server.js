require('dotenv').config();
const http = require('http');
const express = require('express');
const path = require('path');
const cookieParser = require('cookie-parser');
const cors = require('cors');
const mongoose = require('mongoose');
const connectDB = require('./db');
const { initSocket } = require('./socket'); // лаба 7: Socket.IO
const { requestLogger } = require('./utils/logger'); // лаба 8: логи в папку logs (том Docker)

// Middleware
const authenticate = require('./middleware/auth');

// Роутеры
const authRouter = require('./routes/auth');
const tripsRouter = require('./routes/trips');
const profileRouter = require('./routes/profile');
const usersRouter = require('./routes/users');
const adminRouter = require('./routes/admin');
const notificationsRouter = require('./routes/notifications');
const chatsRouter = require('./routes/chats');

const app = express();
const PORT = process.env.PORT || 3000;
// Можно указать несколько адресов через запятую: http://localhost:5173,http://127.0.0.1:5173
const CLIENT_URLS = (process.env.CLIENT_URL || 'http://localhost:5173,http://127.0.0.1:5173')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

if (!process.env.JWT_SECRET) {
  console.error('❌ Не задан JWT_SECRET в .env (скопируйте .env.example в .env)');
  process.exit(1);
}

app.set('trust proxy', 1); // за nginx (лаба 8): реальный IP клиента — из X-Forwarded-For
app.use(requestLogger);

// --- CORS И ПАРСЕРЫ ---
app.use(cors({ origin: CLIENT_URLS, credentials: true })); // credentials — чтобы ходили cookie
app.use(express.json());
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

// --- АУТЕНТИФИКАЦИЯ (кладёт req.user, если есть токен) ---
app.use(authenticate);

// --- РОУТЫ ---
app.use('/auth', authRouter);
app.use('/trips', tripsRouter);
app.use('/profile', profileRouter);
app.use('/users', usersRouter);
app.use('/admin', adminRouter);
app.use('/notifications', notificationsRouter);
app.use('/chats', chatsRouter);

// Проверка состояния сервера и БД
app.get('/', (req, res) => {
  res.json({
    status: 'Server is running',
    db: mongoose.connection.readyState === 1 ? 'MongoDB connected' : 'MongoDB disconnected',
  });
});

// Healthcheck: 200 — всё хорошо, 503 — нет связи с БД
app.get('/health', (req, res) => {
  const dbOk = mongoose.connection.readyState === 1;
  res.status(dbOk ? 200 : 503).json({ status: dbOk ? 'ok' : 'error', db: dbOk, uptime: Math.round(process.uptime()) });
});

// --- 404 ---
app.use((req, res) => {
  res.status(404).json({ error: `Маршрут ${req.method} ${req.originalUrl} не найден` });
});

// --- ОБРАБОТКА ОШИБОК ---
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  // Ошибки валидации схемы Mongoose
  if (err instanceof mongoose.Error.ValidationError) {
    const messages = Object.values(err.errors).map((e) => e.message);
    return res.status(400).json({ error: messages.join('; ') });
  }
  // Неверный формат ObjectId и т.п.
  if (err instanceof mongoose.Error.CastError) {
    return res.status(400).json({ error: `Некорректное значение поля ${err.path}` });
  }
  // Нарушение уникального индекса (например, email уже занят)
  if (err.code === 11000) {
    return res.status(409).json({ error: 'Запись с такими данными уже существует' });
  }
  // Битый JSON в теле запроса
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Некорректный JSON в теле запроса' });
  }
  if (err.status) {
    return res.status(err.status).json({ error: err.message });
  }
  console.error('❌ Ошибка сервера:', err);
  res.status(500).json({ error: 'Внутренняя ошибка сервера' });
});

// --- ЗАПУСК: сначала подключаемся к БД, потом слушаем порт ---
// Express-приложение «оборачиваем» в обычный HTTP-сервер, чтобы на тот же порт
// повесить Socket.IO (WebSocket-соединения начинаются с HTTP-запроса Upgrade).
const server = http.createServer(app);
initSocket(server, { corsOrigin: CLIENT_URLS });

// Лаба 8: при первом запуске в Docker база пустая — заполняем тестовыми данными
async function seedIfEmpty() {
  if (process.env.SEED_IF_EMPTY !== 'true') return;
  const User = require('./models/User');
  if ((await User.estimatedDocumentCount()) > 0) return;
  console.log('🌱 База пустая — заполняю тестовыми данными (SEED_IF_EMPTY=true)');
  await require('./seed/seed').seedData();
}

// Корректное завершение: docker stop шлёт SIGTERM — закрываем соединения и выходим
const shutdown = (signal) => {
  console.log(`👋 ${signal}: останавливаю сервер...`);
  server.close(() => mongoose.disconnect().then(() => process.exit(0)));
  setTimeout(() => process.exit(0), 5000).unref();
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

connectDB()
  .then(seedIfEmpty)
  .then(() => {
    server.listen(PORT, () => {
      console.log(`🚀 Server running on http://localhost:${PORT}`);
      console.log(`⚡ Socket.IO слушает тот же порт (ws://localhost:${PORT}/socket.io)`);
    });
  })
  .catch((err) => {
    console.error('❌ Ошибка подключения к MongoDB:', err.message);
    console.error('   Проверьте, что MongoDB запущена (docker compose up -d) и MONGO_URI в .env верный');
    process.exit(1);
  });
