// Автотест лабы 7: проверяет Socket.IO-сервер «как два живых пользователя».
// Запуск (сервер должен работать, база — заполнена):  npm run seed  →  npm run test:socket
// ВНИМАНИЕ: тест пишет сообщения и создаёт/отменяет бронь. После него можно снова сделать npm run seed.
require('dotenv').config();
const { io } = require('socket.io-client');
const URL = process.env.API_URL || `http://localhost:${process.env.PORT || 3000}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✅' : '❌'} ${msg}`); if (!cond) fails++; };

async function login(email) {
  const r = await fetch(URL + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: '123456' }) });
  return (await r.json()).token;
}
const connect = (opts) => new Promise((res, rej) => {
  const s = io(URL, { transports: ['websocket'], ...opts });
  s.events = [];
  s.onAny((ev, data) => s.events.push([ev, data]));
  s.on('connect', () => res(s));
  s.on('connect_error', (e) => rej(e));
});
const emitAck = (s, ev, ...args) => new Promise((res) => s.timeout(3000).emit(ev, ...args, (err, data) => res(err ? { ok: false, error: 'timeout' } : data)));

(async () => {
  // invalid token rejected
  try { await connect({ auth: { token: 'bad' } }); ok(false, 'bad token rejected'); } catch (e) { ok(e.message === 'Недействительный токен', 'плохой токен → connect_error: ' + e.message); }

  const [tAnna, tIvan, tKate, tAdmin] = await Promise.all(['anna@test.com', 'ivan@test.com', 'kate@test.com', 'admin@test.com'].map(login));
  const trips = await (await fetch(URL + '/trips?from=Минск&to=Брест')).json();
  const t1 = trips.items[0].id;

  const guest = await connect({});
  const admin = await connect({ auth: { token: tAdmin } });
  const ivan = await connect({ auth: { token: tIvan } });
  await sleep(200);
  ok(guest.events.some(([e, d]) => e === 'presence:count' && d.users >= 2), 'гость получает presence:count');
  ok(admin.events.some(([e, d]) => e === 'presence:join' && d.name === 'Иван'), 'админ получил presence:join Иван');
  const list = await emitAck(admin, 'presence:list');
  ok(list.ok && list.users.some((u) => u.name === 'Иван'), 'presence:list для админа');
  const listGuest = await emitAck(guest, 'presence:list');
  ok(!listGuest.ok, 'presence:list запрещён гостю');

  const anna = await connect({ auth: { token: tAnna } });
  const kate = await connect({ auth: { token: tKate } });

  // join
  const j1 = await emitAck(ivan, 'chat:join', t1);
  ok(j1.ok && j1.history.length === 4, `Иван вошёл в чат, история: ${j1.history?.length}`);
  ok(new Date(j1.history[0].createdAt) < new Date(j1.history[3].createdAt) && Date.now() - new Date(j1.history[0].createdAt) > 60 * 60 * 1000, 'история отсортирована, даты из сида сохранились');
  const jk = await emitAck(kate, 'chat:join', t1);
  ok(!jk.ok, 'Катя без брони не может войти: ' + jk.error);
  const jg = await emitAck(guest, 'chat:join', t1);
  ok(!jg.ok, 'гость не может войти в чат');
  ivan.events = [];
  const j2 = await emitAck(anna, 'chat:join', t1);
  ok(j2.ok && j2.members.length === 2, 'Анна вошла, участников онлайн: ' + j2.members?.length);
  await sleep(150);
  ok(ivan.events.some(([e, d]) => e === 'chat:system' && d.text.includes('Анна')), 'Иван видит «Анна присоединилась»');
  ok(ivan.events.some(([e, d]) => e === 'chat:read' && d.tripId === t1), 'Иван получил chat:read');

  // typing
  anna.emit('chat:typing', { tripId: t1, isTyping: true });
  await sleep(150);
  ok(ivan.events.some(([e, d]) => e === 'chat:typing' && d.isTyping && d.user.name === 'Анна'), 'typing доходит до Ивана');

  // message with ack
  ivan.events = []; anna.events = [];
  const m = await emitAck(anna, 'chat:message', { tripId: t1, text: '  Привет из теста!  ' });
  ok(m.ok && m.message.text === 'Привет из теста!', 'ack с сохранённым сообщением');
  await sleep(150);
  ok(ivan.events.some(([e, d]) => e === 'chat:message' && d.text === 'Привет из теста!'), 'Иван получил сообщение');
  ok(!anna.events.some(([e]) => e === 'chat:message'), 'отправитель НЕ получает дубль (socket.to)');
  ok(m.message.readBy.length === 2, 'у участников в комнате сообщение сразу прочитано');

  // validation
  ok(!(await emitAck(anna, 'chat:message', { tripId: t1, text: '   ' })).ok, 'пустое сообщение отклонено');
  ok(!(await emitAck(anna, 'chat:message', { tripId: t1, text: 'x'.repeat(501) })).ok, '501 символ отклонён');
  ok(!(await emitAck(kate, 'chat:message', { tripId: t1, text: 'hack' })).ok, 'не в комнате — нельзя писать');

  // rate limit
  const res = [];
  for (let i = 0; i < 6; i++) res.push(await emitAck(ivan, 'chat:message', { tripId: t1, text: 'спам ' + i }));
  ok(res.slice(0, 5).every((r) => r.ok) && !res[5].ok, 'rate limit: 6-е сообщение отклонено: ' + res[5].error);

  // history pagination
  const hist = await emitAck(anna, 'chat:history', { tripId: t1, before: new Date().toISOString() });
  ok(hist.ok && hist.history.length >= 10, 'chat:history: ' + hist.history?.length);

  // leave → system
  ivan.events = [];
  anna.emit('chat:leave', t1);
  await sleep(200);
  ok(ivan.events.some(([e, d]) => e === 'chat:system' && d.text.includes('вышел')), 'Иван видит «Анна вышла»');

  // unread for not-in-room participant
  anna.events = [];
  await sleep(5100);
  await emitAck(ivan, 'chat:message', { tripId: t1, text: 'Анна, вы тут?' });
  await sleep(200);
  ok(anna.events.some(([e, d]) => e === 'chat:unread' && d.tripId === t1), 'Анна (не в чате) получила chat:unread');

  // REST notifications/book → realtime
  const t2 = trips.items.find((t) => t.id !== t1) || trips.items[0];
  const allTrips = await (await fetch(URL + '/trips?limit=20')).json();
  const ivanTrip = allTrips.items.find((t) => t.driver?.email === 'ivan@test.com' && t.seats >= 1 && t.id !== t1);
  ivan.events = []; guest.events = [];
  const bk = await fetch(URL + `/trips/${ivanTrip.id}/book`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tKate }, body: JSON.stringify({ seats: 1 }) });
  const bkJson = await bk.json();
  ok(bk.status === 201, 'Катя бронирует поездку Ивана');
  await sleep(200);
  ok(guest.events.some(([e, d]) => e === 'trip:seats' && d.id === ivanTrip.id && d.seats === ivanTrip.seats - 1), 'гость получил trip:seats');
  const n = ivan.events.find(([e]) => e === 'notification:new');
  ok(n && n[1].text.includes('Катя забронировал(а) 1 место'), 'Иван получил уведомление: ' + n?.[1].text);

  // kate now can join, then cancel → kicked
  ok((await emitAck(kate, 'chat:join', ivanTrip.id)).ok, 'после брони Катя может войти в чат');
  ivan.events = [];
  await fetch(URL + `/trips/my-bookings/${bkJson.booking.id || bkJson.booking._id}`, { method: 'DELETE', headers: { Authorization: 'Bearer ' + tKate } });
  await sleep(200);
  ok(ivan.events.some(([e, d]) => e === 'notification:new' && d.type === 'booking-cancel'), 'Иван получил уведомление об отмене');
  ok(!(await emitAck(kate, 'chat:message', { tripId: ivanTrip.id, text: 'я ещё тут?' })).ok, 'после отмены Катю выкинуло из комнаты');

  // REST endpoints
  const notif = await (await fetch(URL + '/notifications', { headers: { Authorization: 'Bearer ' + tIvan } })).json();
  ok(notif.items.length >= 3 && notif.unread >= 3, `GET /notifications: ${notif.items.length}, непрочит. ${notif.unread}`);
  const chats = await (await fetch(URL + '/chats', { headers: { Authorization: 'Bearer ' + tAnna } })).json();
  ok(chats.length >= 2 && chats[0].lastMessage, `GET /chats (Анна): ${chats.length}, первый: ${chats[0].trip.from}→${chats[0].trip.to}, непрочит. ${chats[0].unread}`);
  const uc = await (await fetch(URL + '/chats/unread-count', { headers: { Authorization: 'Bearer ' + tAnna } })).json();
  ok(uc.unread >= 1, 'unread-count: ' + uc.unread);
  const msgs = await (await fetch(URL + `/chats/${t1}/messages?limit=5`, { headers: { Authorization: 'Bearer ' + tAnna } })).json();
  ok(msgs.length === 5, 'GET /chats/:id/messages');
  const forb = await fetch(URL + `/chats/${t1}/messages`, { headers: { Authorization: 'Bearer ' + tKate } });
  ok(forb.status === 403, 'чужой чат через REST → 403');

  // block → disconnect
  let annaDisc = false; anna.on('disconnect', () => (annaDisc = true));
  const annaId = chats[0] && (await (await fetch(URL + '/auth/me', { headers: { Authorization: 'Bearer ' + tAnna } })).json()).id;
  await fetch(URL + `/admin/users/${annaId}/block`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tAdmin }, body: JSON.stringify({ isBlocked: true }) });
  await sleep(300);
  ok(annaDisc, 'заблокированную Анну отключило от Socket.IO');
  await fetch(URL + `/admin/users/${annaId}/block`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tAdmin }, body: JSON.stringify({ isBlocked: false }) });

  // disconnect → presence:leave
  admin.events = [];
  ivan.disconnect();
  await sleep(3500); // сервер ждёт 3 с (период ожидания), прежде чем объявить «вышел из сети»
  ok(admin.events.some(([e, d]) => e === 'presence:leave' && d.name === 'Иван'), 'presence:leave Иван');

  [guest, admin, kate, anna].forEach((s) => s.disconnect());
  console.log(fails ? `\n${fails} FAIL` : '\nALL OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
