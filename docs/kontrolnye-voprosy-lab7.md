# Лабораторная работа №7 — ответы на контрольные вопросы

Примеры кода взяты из проекта: сервер — [`socket/index.js`](../socket/index.js), клиент — [`client/src/socket.js`](../client/src/socket.js), [`client/src/components/chat/ChatRoom.jsx`](../client/src/components/chat/ChatRoom.jsx).

---

### 1. В чём отличие WebSocket от HTTP? Почему WebSocket подходит для real-time, а HTTP — нет?

**HTTP** работает по схеме «запрос → ответ». Начать разговор может только клиент: сервер не способен сам сообщить «тебе пришло сообщение». Для реального времени приходится постоянно опрашивать сервер (polling, «есть новое?» каждые N секунд). Это даёт задержку, лишние запросы и заголовки при каждом обращении.

**WebSocket** начинается с обычного HTTP-запроса с заголовком `Upgrade: websocket` (handshake). Сервер отвечает `101 Switching Protocols`, и дальше одно TCP-соединение остаётся открытым. Обе стороны в любой момент шлют друг другу небольшие кадры (frames). Это даёт:
- **двустороннюю связь**: сервер сам «толкает» данные (уведомление водителю о новой брони);
- **маленькие накладные расходы**: нет заголовков HTTP на каждое сообщение;
- **низкую задержку**: не нужно ждать следующего опроса.

В проекте через WebSocket работают чат поездки, «печатает…», уведомления, счётчик онлайн и живое обновление свободных мест. Остальное (CRUD поездок, брони) осталось на REST: там модель «запрос → ответ» подходит лучше.

### 2. Какую библиотеку вы использовали и почему? В чём преимущество Socket.IO перед нативным WebSocket?

**Socket.IO 4** (`socket.io` на сервере, `socket.io-client` в React). Что она даёт сверх нативного `WebSocket`:

| Возможность | Нативный WebSocket | Socket.IO |
|---|---|---|
| Именованные события | только `onmessage`, сообщения разбираем сами | `socket.emit('chat:message', data)` / `socket.on('chat:message', ...)` |
| Комнаты, broadcast | писать самому | `socket.join(room)`, `io.to(room).emit()` |
| Автопереподключение | писать самому | встроено (с увеличивающейся задержкой) |
| Подтверждения (ack) | нет | колбэк последним аргументом |
| Запасной транспорт | нет | long polling, если WebSocket заблокирован прокси |
| Middleware и авторизация при подключении | нет | `io.use((socket, next) => ...)` |
| Восстановление после обрыва | нет | `connectionStateRecovery` |

Недостаток: клиент Socket.IO не совместим с «чистым» WebSocket-сервером и наоборот, потому что у Socket.IO свой протокол поверх WebSocket.

### 3. Что такое «комнаты» (rooms) в Socket.IO? Как создать комнату и отправить сообщение только в неё?

Комната — именованная группа сокетов на сервере. Создавать её отдельно не нужно: она появляется при первом `join` и исчезает, когда из неё вышел последний сокет. Клиент сам в комнату попасть не может, это делает сервер.

В проекте три вида комнат:
- `trip:<id>` — чат поездки (водитель и пассажиры);
- `user:<id>` — личная комната пользователя (все его вкладки);
- `admins` — все администраторы.

```js
// вход в чат поездки (после проверки доступа)
socket.join(`trip:${tripId}`);

// сообщение всем в комнате (включая отправителя)
io.to(`trip:${tripId}`).emit('chat:members', { tripId, members });

// всем в комнате, кроме отправителя
socket.to(`trip:${tripId}`).emit('chat:message', message);

// выход
socket.leave(`trip:${tripId}`);
```

### 4. Как отправить сообщение всем клиентам, кроме отправителя? Приведите пример.

Через `socket.broadcast.emit` (всем подключённым) или `socket.to(room).emit` (всем в комнате):

```js
// уведомление о подключении пользователя — всем, кроме него самого
socket.broadcast.emit('presence:join', { id: user.id, name: user.name, role: user.role });

// новое сообщение в чате — всем в комнате, кроме автора (он получит его через ack)
socket.to(`trip:${tripId}`).emit('chat:message', json);
```

### 5. Как обработать разрыв соединения (disconnect) на сервере и клиенте?

**Сервер.** Есть два события:
- `disconnecting` — сокет ещё состоит в комнатах, поэтому можно сообщить чатам «Анна вышла»;
- `disconnect` — сокет уже удалён; здесь обновляем список онлайн.

```js
socket.on('disconnecting', () => {
  for (const room of socket.rooms) if (room.startsWith('trip:')) leaveChat(room.slice(5), true);
});
socket.on('disconnect', (reason) => {
  // уменьшаем счётчик вкладок; если вкладок не осталось — presence:leave всем
  broadcastOnline();
});
```

Если пользователь закрыл последнюю вкладку, `presence:leave` отправляется не сразу, а через 3 секунды и только если он не переподключился. При перезагрузке страницы сокет на мгновение отключается, и без этой паузы все видели бы мигание «вышел из сети» → «в сети».

**Клиент** ([`RealtimeContext.jsx`](../client/src/context/RealtimeContext.jsx)) ставит флаг «нет соединения» и показывает плашку «Соединение потеряно. Переподключаемся…». После `connect` открытый чат заново выполняет `chat:join`:

```js
useSocketEvent('disconnect', () => setConnected(false));
useSocketEvent('connect', () => setConnected(true));
// ChatRoom.jsx
useSocketEvent('connect', join); // после обрыва связи комнату нужно занять заново
```

### 6. Как реализовать событие «печатает» (typing) без отправки самих сообщений?

Клиент отправляет только флаг `isTyping`, текст не передаётся. Чтобы не слать событие на каждую клавишу, `true` отправляется один раз, а `false` — через 2,5 с после последнего нажатия, при отправке сообщения или уходе из поля.

```js
// клиент (ChatRoom.jsx)
const handleChange = (e) => {
  setText(e.target.value);
  if (!myTyping.current.active) {
    socket.emit('chat:typing', { tripId, isTyping: true });
    myTyping.current.active = true;
  }
  clearTimeout(myTyping.current.timer);
  myTyping.current.timer = setTimeout(stopTyping, 2500); // stopTyping шлёт isTyping: false
};

// сервер: переслать всем в комнате, кроме печатающего
socket.on('chat:typing', ({ tripId, isTyping }) => {
  socket.to(`trip:${tripId}`).emit('chat:typing', { tripId, user: publicUser(user), isTyping: !!isTyping });
});
```

У получателя индикатор сам исчезает через 4 с, даже если сигнал `false` потерялся.

### 7. Как в Socket.IO передать дополнительные данные (например, имя пользователя) при подключении?

Через объект `auth` (или `query`) при создании соединения. Сервер читает их в middleware из `socket.handshake`:

```js
// клиент
const socket = io('http://localhost:3000', { auth: { token: 'JWT...' } });

// сервер
io.use(async (socket, next) => {
  const token = socket.handshake.auth?.token || socket.request.cookies?.token;
  socket.data.user = await userFromToken(token); // { id, name, role }
  next();
});
```

Имя мы **не** передаём с клиента: его можно подделать. Передаётся токен, а имя и роль сервер берёт из MongoDB по `id` из токена. В браузере токен лежит в HttpOnly cookie, поэтому клиент подключается с `withCredentials: true`, а сервер разбирает cookie на этапе handshake (`io.engine.use(cookieParser())`).

### 8. Как сохранить историю сообщений в MongoDB с использованием Mongoose? Какие поля нужны для вашего проекта?

Модель [`models/Message.js`](../models/Message.js):

| Поле | Зачем |
|---|---|
| `trip` (ref Trip) | к какому чату (поездке) относится |
| `sender` (ref User) | автор (для «моё/чужое» и проверки прав) |
| `senderName`, `senderRole` | денормализация: показать имя без `populate` |
| `text` (trim, maxlength 500) | текст; валидация на уровне схемы |
| `readBy` [ref User] | кто прочитал (✓ / ✓✓ и счётчик непрочитанных) |
| `createdAt` (timestamps) | сортировка и пагинация истории |

Индекс `{ trip: 1, createdAt: -1 }` — под запрос «последние N сообщений поездки».

```js
// сохранение
const message = await Message.create({ trip: tripId, sender: user.id, senderName: user.name, text, readBy: inRoom });
// история (последние 30, по возрастанию времени)
const history = (await Message.find({ trip: tripId }).sort({ createdAt: -1 }).limit(30)).reverse();
// «показать предыдущие»: всё, что раньше самого старого загруженного
Message.find({ trip: tripId, createdAt: { $lt: before } }).sort({ createdAt: -1 }).limit(30);
```

Уведомления сохраняются так же — в модели [`Notification`](../models/Notification.js): `user, type, title, text, link, read`.

### 9. Как отправить приватное сообщение конкретному пользователю по его socket.id?

Каждый сокет автоматически состоит в комнате с именем, равным его `socket.id`:

```js
io.to(targetSocketId).emit('private', { from: user.name, text });
```

Но у пользователя может быть несколько вкладок (несколько `socket.id`), и после переподключения id меняется. Поэтому в проекте каждый сокет при подключении входит в личную комнату `user:<userId>`, и личные события отправляются туда:

```js
socket.join(`user:${user.id}`);                                    // при connection
io.to(`user:${driverId}`).emit('notification:new', notification);  // services/notify.js
```

Так уведомление о новой брони придёт водителю во все его открытые вкладки.

### 10. Как в Socket.IO реализовать подтверждение получения сообщения (acknowledgement)?

Последним аргументом `emit` передаётся колбэк. Сервер вызывает его, когда обработал событие, и может вернуть данные. С `socket.timeout(ms)` колбэк получит ошибку, если сервер не ответил вовремя.

```js
// клиент (client/src/socket.js)
socket.timeout(5000).emit('chat:message', { tripId, text }, (err, res) => {
  if (err) return markFailed();        // сервер не ответил
  if (!res.ok) return toast(res.error); // например, rate limit
  replaceTemp(res.message);             // ✓ сообщение сохранено в MongoDB
});

// сервер
socket.on('chat:message', async ({ tripId, text }, ack) => {
  const message = await Message.create({ ... });
  socket.to(`trip:${tripId}`).emit('chat:message', message);
  ack({ ok: true, message });
});
```

В интерфейсе: 🕓 — отправляется (ждём ack), ✓ — сервер подтвердил, ✓✓ — собеседник прочитал (событие `chat:read`), «повторить» — ack с ошибкой или таймаут.

### 11. Как масштабировать Socket.IO-приложение на несколько серверов (например, с использованием Redis)? (теоретически)

Сложность: комнаты и список сокетов хранятся в памяти одного процесса. Если Анна подключена к серверу A, а Иван к серверу B, то `io.to('trip:1').emit()` на сервере A не дойдёт до Ивана. Решение из двух частей:

1. **Адаптер** `@socket.io/redis-adapter`: каждый `emit` в комнату публикуется в Redis Pub/Sub, остальные серверы получают его и рассылают своим клиентам.
   ```js
   const { createAdapter } = require('@socket.io/redis-adapter');
   const pub = createClient({ url: 'redis://redis:6379' }); const sub = pub.duplicate();
   await Promise.all([pub.connect(), sub.connect()]);
   io.adapter(createAdapter(pub, sub));
   ```
2. **Sticky sessions** на балансировщике (nginx `ip_hash`, cookie): long polling делает несколько HTTP-запросов, и все они должны попадать на один и тот же сервер. Если оставить только транспорт `websocket`, это требование снимается.

Ещё нужно вынести общее состояние из памяти: у нас счётчик онлайн хранится в `Map` внутри процесса — его надо держать в Redis.

### 12. Какие события генерируются автоматически при потере соединения и переподключении?

**На клиенте:**
- `disconnect` (с причиной: `transport close`, `ping timeout`, `io server disconnect`…);
- `connect_error` — неудачная попытка, в том числе отказ middleware авторизации;
- на `socket.io` (менеджере): `reconnect_attempt`, `reconnect_error`, `reconnect_failed`, `reconnect`;
- снова `connect` после успешного переподключения; при включённом `connectionStateRecovery` флаг `socket.recovered === true` означает, что комнаты и пропущенные события восстановлены.

**На сервере:** `disconnecting` → `disconnect` (с причиной) у старого сокета и `connection` у нового.

Обрыв сервер замечает через heartbeat: `pingInterval: 10000`, `pingTimeout: 5000` в [`socket/index.js`](../socket/index.js). Если клиент не ответил на ping, соединение считается разорванным.

### 13. Как ограничить размер сообщения или количество сообщений в секунду (rate limiting) в Socket.IO?

**Размер:**
- на уровне транспорта: `new Server(httpServer, { maxHttpBufferSize: 16 * 1024 })` — пакет больше 16 КБ закрывает соединение;
- на уровне приложения: проверка длины текста (500 символов) в обработчике и `maxlength` в схеме Mongoose.

**Частота:** счётчик «скользящее окно» на каждый сокет — не больше 5 сообщений за 5 секунд. Лишние сообщения отклоняются через ack с ошибкой:

```js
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
const allowMessage = createLimiter({ count: 5, windowMs: 5000 });
if (!allowMessage()) return ack({ ok: false, error: 'Слишком часто! Не больше 5 сообщений за 5 секунд' });
```

Событие `chat:typing` ограничено отдельно (10 за 5 с). В продакшене можно взять `rate-limiter-flexible` с хранением в Redis.

### 14. Как защитить Socket.IO-сервер от несанкционированного подключения (например, проверка токена)?

1. **Middleware на handshake** (`io.use`) проверяет JWT. Явно переданный неверный токен отклоняется: `next(new Error('Недействительный токен'))`, клиент получает `connect_error`.
2. **CORS**: `cors: { origin: CLIENT_URLS, credentials: true }` — подключаться можно только со своего сайта.
3. **Проверка прав на каждое действие**, а не только при подключении. `chat:join` пускает в комнату только водителя, пассажира с активной бронью или админа; `chat:message` проверяет, что сокет действительно в комнате.
4. **Отзыв доступа в реальном времени.** При блокировке пользователя администратор вызывает `io.in('user:<id>').disconnectSockets(true)`. При отмене брони — `socketsLeave('trip:<id>')`, и пассажир сразу теряет доступ к чату.
5. **Данные пользователя берутся с сервера** (`socket.data.user` из БД), а не из того, что прислал клиент.

### 15. Как реализовать паузу в отправке сообщений при медленном соединении (backpressure) в Socket.IO?

Backpressure — притормозить отправителя, если получатель не успевает. Варианты:
- **Ждать ack перед следующей отправкой** (очередь с ограничением «не больше N неподтверждённых»). У нас каждое сообщение ждёт ack с таймаутом 5 с (`socket.timeout(5000).emit(...)`), и интерфейс видит, что ещё не доставлено.
- **`socket.volatile.emit()`** для неважных событий (например, «печатает…»): если соединение занято, событие просто отбрасывается и не копится в буфере.
- **Проверка буфера:** на клиенте `socket.sendBuffer.length` (события, накопленные без соединения), на сервере — `socket.conn.transport.writable`; пока транспорт не готов, отправка откладывается.
- **Объединение (batching) и троттлинг:** например, изменения мест собирать и отправлять раз в 500 мс, а не на каждое изменение.
- **Rate limit на сервере** (вопрос 13) защищает от клиента, который шлёт слишком много.

### 16. В чём разница между socket.emit, io.emit и socket.broadcast.emit?

| Вызов | Кому уходит | Пример из проекта |
|---|---|---|
| `socket.emit(ev, data)` | только этому клиенту | ответ одному сокету (у нас обычно через ack) |
| `io.emit(ev, data)` | **всем** подключённым, включая отправителя | `presence:count` — сколько людей онлайн; `trip:seats` — новое число мест |
| `socket.broadcast.emit(ev, data)` | всем, **кроме** этого сокета | `presence:join` — «Анна в сети» |
| `io.to(room).emit(...)` | всем в комнате | `chat:members` — кто сейчас в чате |
| `socket.to(room).emit(...)` | всем в комнате, кроме себя | `chat:message`, `chat:typing` |
