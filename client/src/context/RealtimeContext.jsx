import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { socket } from '../socket';
import { useSocketEvent } from '../hooks/useSocketEvent';
import { useAuth } from './AuthContext';
import { useUI } from './UIContext';
import { getNotifications, readAllNotifications, readNotification, clearNotifications, getChatUnread } from '../api';

// Лаба 7. Состояние «реального времени» для всего приложения:
// подключение Socket.IO, счётчик онлайн, уведомления, непрочитанные сообщения.
const RealtimeContext = createContext(null);

export function RealtimeProvider({ children }) {
  const { user, refreshUser } = useAuth();
  const { toast } = useUI();

  const [connected, setConnected] = useState(false);
  const [everConnected, setEverConnected] = useState(false);
  const [online, setOnline] = useState({ users: 0, guests: 0 });
  const [notifications, setNotifications] = useState([]);
  const [unread, setUnread] = useState(0);
  const [chatUnread, setChatUnread] = useState(0);
  const activeChat = useRef(null); // id поездки, чат которой сейчас открыт

  // 1. Подключение. При смене пользователя (вход/выход) переподключаемся,
  //    чтобы сервер заново прочитал cookie с токеном на этапе handshake.
  useEffect(() => {
    socket.connect();
    return () => socket.disconnect();
  }, [user?.id, user?.role]);

  // 2. Загрузка уведомлений и непрочитанных сообщений после входа
  const refreshChatUnread = useCallback(() => {
    if (!user) return Promise.resolve();
    return getChatUnread()
      .then((res) => setChatUnread(res.data.unread))
      .catch(() => {});
  }, [user]);

  useEffect(() => {
    if (!user) return;
    getNotifications()
      .then((res) => {
        setNotifications(res.data.items);
        setUnread(res.data.unread);
      })
      .catch(() => {});
    refreshChatUnread();
  }, [user, refreshChatUnread]);

  // 3. Глобальные события сокета
  useSocketEvent('connect', () => {
    setConnected(true);
    setEverConnected(true);
  });
  useSocketEvent('disconnect', () => setConnected(false));
  useSocketEvent('presence:count', setOnline);

  // уведомления о подключении/отключении пользователей
  useSocketEvent('presence:join', (u) => {
    if (user && u.id !== user.id) toast(`${u.name} в сети`, { type: 'info', presence: 'on', duration: 2500 });
  });
  useSocketEvent('presence:leave', (u) => {
    if (user && u.id !== user.id) toast(`${u.name} вышел(-ла) из сети`, { type: 'info', presence: 'off', duration: 2500 });
  });

  // личное уведомление (бронь, отмена, отзыв...) — приходит в комнату user:<id>
  useSocketEvent('notification:new', (n) => {
    setNotifications((list) => [n, ...list].slice(0, 30));
    setUnread((c) => c + 1);
    toast(n.title, { type: 'notify', description: n.text, link: n.link, duration: 6000 });
  });

  // новое сообщение в чате, который сейчас не открыт
  useSocketEvent('chat:unread', ({ tripId, message }) => {
    if (activeChat.current === tripId) return;
    setChatUnread((c) => c + 1);
    toast(message.senderName, { type: 'notify', description: message.text, link: `/chats?trip=${tripId}`, duration: 5000 });
  });

  // администратор сменил роль / заблокировал — перечитываем пользователя
  useSocketEvent('auth:changed', ({ blocked }) => {
    if (blocked) toast('Аккаунт заблокирован администратором', { type: 'error', duration: 8000 });
    refreshUser();
  });

  // 4. Действия с уведомлениями
  const markAllRead = useCallback(async () => {
    setUnread(0);
    setNotifications((list) => list.map((n) => ({ ...n, read: true })));
    await readAllNotifications().catch(() => {});
  }, []);

  const markRead = useCallback(async (id) => {
    setNotifications((list) => list.map((n) => (n.id === id && !n.read ? { ...n, read: true } : n)));
    setUnread((c) => Math.max(0, c - 1));
    await readNotification(id).catch(() => {});
  }, []);

  const clearAll = useCallback(async () => {
    setNotifications([]);
    setUnread(0);
    await clearNotifications().catch(() => {});
  }, []);

  const setActiveChat = useCallback((tripId) => {
    activeChat.current = tripId;
  }, []);

  const value = useMemo(
    () => ({
      socket,
      connected,
      everConnected,
      online,
      notifications: user ? notifications : [],
      unread: user ? unread : 0,
      chatUnread: user ? chatUnread : 0,
      markAllRead,
      markRead,
      clearAll,
      refreshChatUnread,
      setActiveChat,
    }),
    [connected, everConnected, online, user, notifications, unread, chatUnread, markAllRead, markRead, clearAll, refreshChatUnread, setActiveChat]
  );

  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export const useRealtime = () => useContext(RealtimeContext);
