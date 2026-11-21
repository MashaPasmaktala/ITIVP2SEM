import { io } from 'socket.io-client';
import { API_URL } from './api';

// Лаба 7. Одно Socket.IO-соединение на всё приложение.
// В разработке сервер на другом порту → подключаемся к API_URL (http://localhost:3000).
// В Docker (лаба 8) API_URL = '/api', и сокет идёт на тот же адрес, что и сайт (через nginx).
const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || (API_URL.startsWith('http') ? API_URL : undefined);

export const socket = io(SOCKET_URL, {
  autoConnect: false, // подключаемся сами из RealtimeContext, когда известен пользователь
  withCredentials: true, // браузер отправит HttpOnly cookie с JWT → сервер узнает пользователя
  reconnectionDelay: 1000, // при обрыве: 1с, 2с, 4с… (не чаще чем раз в 5 с)
  reconnectionDelayMax: 5000,
});

// Отправка события с подтверждением (acknowledgement) в виде Promise.
// Если сервер не ответил за timeout мс — вернётся ошибка, а не «вечное ожидание».
export const emitWithAck = (event, payload, timeout = 5000) =>
  new Promise((resolve) => {
    socket.timeout(timeout).emit(event, payload, (err, response) => {
      resolve(err ? { ok: false, error: 'Сервер не ответил. Проверьте соединение.' } : response);
    });
  });
