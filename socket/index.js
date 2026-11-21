/* =====================================================================
 * ЛАБА 7. Socket.IO — всё, что работает в реальном времени
 *
 * Комнаты (rooms):
 *   user:<userId>  — личная комната пользователя (все его вкладки/устройства).
 *                    Сюда летят уведомления и «приватные» события.
 *   trip:<tripId>  — чат поездки: водитель + пассажиры с активной бронью (+ админ).
 *   admins         — все администраторы: им приходит живой список онлайн-пользователей.
 *
 * События клиент → сервер:
 *   chat:join     (tripId, ack)            войти в чат поездки, получить историю
 *   chat:leave    (tripId)                 выйти из чата
 *   chat:history  ({tripId, before}, ack)  подгрузить более старые сообщения
 *   chat:message  ({tripId, text}, ack)    отправить сообщение (ack = подтверждение)
 *   chat:typing   ({tripId, isTyping})     «печатает…»
 *   chat:read     ({tripId})               отметить сообщения прочитанными
 *   presence:list (ack)                    список онлайн (только админ)
 *
 * События сервер → клиент:
 *   presence:count   {users, guests}         сколько людей онлайн (io.emit — всем)
 *   presence:join    {id, name, role}        пользователь подключился (всем, кроме него)
 *   presence:leave   {id, name, role}        пользователь отключился
 *   presence:list    [...]                   список онлайн (в комнату admins)
 *   chat:message     сообщение               новое сообщение в комнате (кроме отправителя)
 *   chat:system      {tripId, text, at}      «Анна вошла в чат» / «вышла из чата»
 *   chat:members     {tripId, members}       кто сейчас в чате
 *   chat:typing      {tripId, user, isTyping}
 *   chat:read        {tripId, userId}        собеседник прочитал сообщения
 *   chat:unread      {tripId, message}       новое сообщение в чате, который сейчас не открыт
 *   notification:new уведомление             (см. services/notify.js)
 *   trip:created / trip:updated / trip:deleted / trip:seats — живое обновление списка поездок
 * ===================================================================== */
const { Server } = require('socket.io');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Trip = require('../models/Trip');
const Booking = require('../models/Booking');
const Message = require('../models/Message');
const { isValidId } = require('../utils/http');

const MAX_MESSAGE_LENGTH = 500;
const HISTORY_PAGE = 30;
const RATE_LIMIT = { count: 5, windowMs: 5000 }; // не больше 5 сообщений за 5 секунд

let io = null;
const online = new Map(); // userId -> { id, name, role, sockets, since }
let guests = 0;
// Период ожидания перед «вышел из сети»: при перезагрузке страницы сокет на долю секунды
// отключается и сразу подключается снова — не нужно показывать всем «вышел / в сети».
const LEAVE_GRACE_MS = 3000;
const leaveTimers = new Map(); // userId -> таймер отложенного presence:leave

const rooms = {
  user: (id) => `user:${id}`,
  trip: (id) => `trip:${id}`,
  admins: 'admins',
};

/* ---------- вспомогательные функции ---------- */

// Безопасный вызов ack-колбэка (клиент может его не передать)
const reply = (ack, data) => typeof ack === 'function' && ack(data);

// Обёртка для обработчиков: ловит исключения, чтобы одна ошибка не роняла сервер
const safe = (handler) =>
  async (...args) => {
    try {
      await handler(...args);
    } catch (err) {
      console.error('❌ Socket.IO:', err.message);
      reply(args.find((a) => typeof a === 'function'), { ok: false, error: 'Ошибка сервера' });
    }
  };

// Простой rate limiter «скользящее окно» — свой для каждого сокета
const createLimiter = ({ count, windowMs }) => {
  let hits = [];
  return () => {
    const now = Date.now();
    hits = hits.filter((t) => now - t < windowMs);
    if (hits.length >= count) return false;
    hits.push(now);
    return true;
  };
};

const publicUser = (u) => ({ id: u.id, name: u.name, role: u.role });
const onlineList = () => [...online.values()].map((u) => ({ ...publicUser(u), since: u.since, tabs: u.sockets }));

function broadcastOnline() {
  io.emit('presence:count', { users: online.size, guests }); // io.emit — ВСЕМ подключённым
  io.to(rooms.admins).emit('presence:list', onlineList()); // только администраторам
}

// Кто из участников сейчас находится в комнате чата
async function roomMembers(tripId, excludeSocketId) {
  const sockets = await io.in(rooms.trip(tripId)).fetchSockets();
  const map = new Map();
  sockets
    .filter((s) => s.id !== excludeSocketId && s.data.user)
    .forEach((s) => map.set(s.data.user.id, publicUser(s.data.user)));
  return [...map.values()];
}

async function emitMembers(tripId, excludeSocketId) {
  const members = await roomMembers(tripId, excludeSocketId);
  io.to(rooms.trip(tripId)).emit('chat:members', { tripId, members });
  return members;
}

// Проверка доступа к чату поездки
async function chatAccess(user, tripId) {
  if (!user) return { error: 'Войдите, чтобы пользоваться чатом' };
  if (!isValidId(tripId)) return { error: 'Некорректный id поездки' };
  const trip = await Trip.findById(tripId).select('from to departureAt status driver');
  if (!trip) return { error: 'Поездка не найдена' };
  const isDriver = trip.driver && String(trip.driver) === user.id;
  if (user.role !== 'admin' && !isDriver) {
    const hasBooking = await Booking.exists({ trip: trip._id, user: user.id, status: 'active' });
    if (!hasBooking) return { error: 'Чат доступен только водителю и пассажирам с бронью' };
  }
  return { trip };
}

// Участники поездки: водитель + пассажиры с активной бронью
async function tripParticipants(tripId) {
  const trip = await Trip.findById(tripId).select('driver');
  const passengers = await Booking.distinct('user', { trip: tripId, status: 'active' });
  return [trip?.driver, ...passengers].filter(Boolean).map(String);
}

/* ---------- аутентификация при подключении (handshake) ---------- */
async function userFromToken(token) {
  const { id } = jwt.verify(token, process.env.JWT_SECRET);
  const user = await User.findById(id).select('email role isBlocked profile');
  if (!user || user.isBlocked) return null;
  return { id: user.id, role: user.role, name: user.displayName, email: user.email };
}

async function authMiddleware(socket, next) {
  // 1) токен явно передан в io(url, { auth: { token } }) — например, из Node-скрипта или Postman
  const explicitToken = socket.handshake.auth?.token;
  // 2) или HttpOnly cookie — браузер отправляет её сам (withCredentials: true)
  const cookieToken = socket.request.cookies?.token;

  if (explicitToken) {
    try {
      socket.data.user = await userFromToken(explicitToken);
      if (!socket.data.user) return next(new Error('Пользователь не найден или заблокирован'));
      return next();
    } catch {
      return next(new Error('Недействительный токен')); // клиент получит событие connect_error
    }
  }

  socket.data.user = null; // гость: видит живые места и счётчик онлайн, но не чат
  if (cookieToken) {
    try {
      socket.data.user = await userFromToken(cookieToken);
    } catch {
      // просроченная cookie — подключаем как гостя
    }
  }
  next();
}

/* ---------- обработчики событий одного подключения ---------- */
function onConnection(socket) {
  const user = socket.data.user;
  const allowMessage = createLimiter(RATE_LIMIT);
  const typingAllowed = createLimiter({ count: 10, windowMs: 5000 });

  // --- connection: подключение ---
  if (user) {
    socket.join(rooms.user(user.id)); // личная комната
    if (user.role === 'admin') socket.join(rooms.admins);

    const returned = leaveTimers.has(user.id); // вернулся в течение периода ожидания
    clearTimeout(leaveTimers.get(user.id));
    leaveTimers.delete(user.id);

    const entry = online.get(user.id) || { ...user, sockets: 0, since: new Date() };
    entry.sockets += 1;
    online.set(user.id, entry);
    // уведомляем остальных, только если это первая вкладка и не быстрое переподключение
    if (entry.sockets === 1 && !returned) socket.broadcast.emit('presence:join', publicUser(user));
  } else {
    guests += 1;
  }
  console.log(`🟢 connect    ${socket.id} ${user ? `${user.name} (${user.role})` : 'гость'} — онлайн: ${online.size} + гостей ${guests}`);
  broadcastOnline();

  // --- список онлайн для админки ---
  socket.on('presence:list', (...args) => {
    const ack = args.find((a) => typeof a === 'function'); // можно вызвать и с данными, и без
    if (user?.role !== 'admin') return reply(ack, { ok: false, error: 'Только для администратора' });
    reply(ack, { ok: true, users: onlineList() });
  });

  // --- вход в чат поездки (комнату) ---
  socket.on(
    'chat:join',
    safe(async (tripId, ack) => {
      const { trip, error } = await chatAccess(user, tripId);
      if (error) return reply(ack, { ok: false, error });

      const room = rooms.trip(tripId);
      const wasHere = (await roomMembers(tripId)).some((m) => m.id === user.id);
      socket.join(room);

      // История — последние сообщения из MongoDB (сортируем по убыванию и переворачиваем)
      const history = (await Message.find({ trip: tripId }).sort({ createdAt: -1 }).limit(HISTORY_PAGE)).reverse();

      // Всё, что пришло до входа, считаем прочитанным
      await Message.updateMany({ trip: tripId, readBy: { $ne: user.id } }, { $addToSet: { readBy: user.id } });
      socket.to(room).emit('chat:read', { tripId, userId: user.id });

      const members = await emitMembers(tripId);
      if (!wasHere) {
        socket.to(room).emit('chat:system', { tripId, text: `${user.name} присоединился(-ась) к чату`, at: new Date() });
      }

      reply(ack, {
        ok: true,
        trip: { id: trip.id, from: trip.from, to: trip.to, departureAt: trip.departureAt, status: trip.status },
        history,
        hasMore: history.length === HISTORY_PAGE,
        members,
      });
    })
  );

  // --- подгрузка старых сообщений (пагинация по дате) ---
  socket.on(
    'chat:history',
    safe(async ({ tripId, before } = {}, ack) => {
      if (!socket.rooms.has(rooms.trip(tripId))) return reply(ack, { ok: false, error: 'Сначала откройте чат' });
      const older = (
        await Message.find({ trip: tripId, createdAt: { $lt: new Date(before) } })
          .sort({ createdAt: -1 })
          .limit(HISTORY_PAGE)
      ).reverse();
      reply(ack, { ok: true, history: older, hasMore: older.length === HISTORY_PAGE });
    })
  );

  // --- выход из чата ---
  const leaveChat = async (tripId, excludeSelf) => {
    const room = rooms.trip(tripId);
    if (!socket.rooms.has(room)) return;
    socket.leave(room);
    const members = await emitMembers(tripId, excludeSelf ? socket.id : undefined);
    if (user && !members.some((m) => m.id === user.id)) {
      io.to(room).emit('chat:system', { tripId, text: `${user.name} вышел(-ла) из чата`, at: new Date() });
      io.to(room).emit('chat:typing', { tripId, user: publicUser(user), isTyping: false });
    }
  };
  socket.on('chat:leave', safe((tripId) => leaveChat(tripId)));

  // --- отправка сообщения с подтверждением (acknowledgement) ---
  socket.on(
    'chat:message',
    safe(async ({ tripId, text } = {}, ack) => {
      if (!user) return reply(ack, { ok: false, error: 'Нужно войти' });
      const room = rooms.trip(tripId);
      if (!socket.rooms.has(room)) return reply(ack, { ok: false, error: 'Сначала откройте чат поездки' });
      if (!allowMessage()) return reply(ack, { ok: false, error: 'Слишком часто! Не больше 5 сообщений за 5 секунд' });

      const clean = String(text ?? '').trim();
      if (!clean) return reply(ack, { ok: false, error: 'Пустое сообщение' });
      if (clean.length > MAX_MESSAGE_LENGTH) {
        return reply(ack, { ok: false, error: `Не длиннее ${MAX_MESSAGE_LENGTH} символов` });
      }

      // Кто сейчас в комнате — у тех сообщение сразу «прочитано»
      const inRoom = (await roomMembers(tripId)).map((m) => m.id);

      // 1) сохраняем в MongoDB
      const message = await Message.create({
        trip: tripId,
        sender: user.id,
        senderName: user.name,
        senderRole: user.role,
        text: clean,
        readBy: inRoom,
      });
      const json = message.toJSON();

      // 2) рассылаем всем в комнате, КРОМЕ отправителя (он получит сообщение через ack)
      socket.to(room).emit('chat:message', json);
      reply(ack, { ok: true, message: json });

      // 3) участникам, у которых чат не открыт, — сигнал «новое сообщение» в личную комнату
      const participants = await tripParticipants(tripId);
      participants
        .filter((id) => !inRoom.includes(id))
        .forEach((id) => io.to(rooms.user(id)).emit('chat:unread', { tripId, message: json }));
    })
  );

  // --- «печатает…»: само сообщение не отправляется, только флаг ---
  socket.on('chat:typing', ({ tripId, isTyping } = {}) => {
    const room = rooms.trip(tripId);
    if (!user || !socket.rooms.has(room)) return;
    if (isTyping && !typingAllowed()) return; // защита от флуда событиями
    socket.to(room).emit('chat:typing', { tripId, user: publicUser(user), isTyping: !!isTyping });
  });

  // --- прочитал сообщения ---
  socket.on(
    'chat:read',
    safe(async ({ tripId } = {}) => {
      if (!user || !socket.rooms.has(rooms.trip(tripId))) return;
      await Message.updateMany({ trip: tripId, readBy: { $ne: user.id } }, { $addToSet: { readBy: user.id } });
      socket.to(rooms.trip(tripId)).emit('chat:read', { tripId, userId: user.id });
    })
  );

  // --- disconnecting: сокет ещё в комнатах — сообщаем чатам, что пользователь ушёл ---
  socket.on('disconnecting', () => {
    for (const room of socket.rooms) {
      if (room.startsWith('trip:')) leaveChat(room.slice(5), true).catch(() => {});
    }
  });

  // --- disconnect: обновляем список онлайн ---
  socket.on('disconnect', (reason) => {
    if (user) {
      const entry = online.get(user.id);
      if (entry) {
        entry.sockets -= 1;
        if (entry.sockets <= 0) {
          // закрыл последнюю вкладку — ждём LEAVE_GRACE_MS: вдруг это просто перезагрузка страницы
          leaveTimers.set(
            user.id,
            setTimeout(() => {
              leaveTimers.delete(user.id);
              if (online.get(user.id)?.sockets > 0) return;
              online.delete(user.id);
              io.emit('presence:leave', publicUser(user));
              broadcastOnline();
            }, LEAVE_GRACE_MS)
          );
        }
      }
    } else {
      guests = Math.max(0, guests - 1);
    }
    console.log(`🔴 disconnect ${socket.id} ${user ? user.name : 'гость'} (${reason})`);
    broadcastOnline();
  });
}

/* ---------- инициализация ---------- */
function initSocket(httpServer, { corsOrigin }) {
  io = new Server(httpServer, {
    cors: { origin: corsOrigin, credentials: true }, // credentials — чтобы браузер прислал cookie с JWT
    maxHttpBufferSize: 16 * 1024, // ограничение размера одного пакета (16 КБ)
    pingInterval: 10000, // как часто сервер проверяет, что клиент жив
    pingTimeout: 5000,
    // после короткого обрыва связи клиент восстановит комнаты и пропущенные события
    connectionStateRecovery: { maxDisconnectionDuration: 2 * 60 * 1000, skipMiddlewares: false },
  });

  io.engine.use(cookieParser()); // разбираем cookie на этапе handshake → socket.request.cookies
  io.use(authMiddleware);
  io.on('connection', onConnection);
  return io;
}

/* ---------- API для REST-роутов ---------- */
const getIO = () => io;

// Отправить событие в личную комнату пользователя (все его вкладки)
const emitToUser = (userId, event, data) => io?.to(rooms.user(String(userId))).emit(event, data);

// Отправить событие всем подключённым
const broadcast = (event, data) => io?.emit(event, data);

// Убрать пользователя из чата поездки (например, после отмены брони)
const kickFromChat = (userId, tripId) => io?.in(rooms.user(String(userId))).socketsLeave(rooms.trip(String(tripId)));

// Отключить все сокеты пользователя (например, при блокировке)
const disconnectUser = (userId) => io?.in(rooms.user(String(userId))).disconnectSockets(true);

module.exports = { initSocket, getIO, emitToUser, broadcast, kickFromChat, disconnectUser, rooms };
