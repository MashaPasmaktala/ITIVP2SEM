import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { MessagesSquare, Search } from 'lucide-react';
import { getChats } from '../api';
import { useAuth } from '../context/AuthContext';
import { useSocketEvent } from '../hooks/useSocketEvent';
import { errText, timeAgo, formatDate, STATUS_LABELS } from '../utils';
import { Avatar, EmptyState, Spinner } from '../components/ui';
import ChatRoom from '../components/chat/ChatRoom';

// Лаба 7. Страница «Сообщения»: слева список чатов поездок, справа — открытый чат.
export default function Chats() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const activeId = params.get('trip');

  const [chats, setChats] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');

  const load = useCallback(
    () =>
      getChats()
        .then((res) => {
          setChats(res.data);
          setError('');
        })
        .catch((err) => setError(errText(err, 'Не удалось загрузить чаты'))),
    []
  );

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  // Новое сообщение в другом чате — поднимаем его наверх и увеличиваем счётчик
  useSocketEvent('chat:unread', ({ tripId, message }) => {
    if (!chats.some((c) => c.trip.id === tripId)) return load(); // новый чат — перечитываем список
    setChats((list) => {
      const chat = list.find((c) => c.trip.id === tripId);
      const updated = { ...chat, lastMessage: message, unread: tripId === activeId ? 0 : chat.unread + 1 };
      return [updated, ...list.filter((c) => c !== chat)];
    });
  });

  // Сообщение в открытом чате (своё или чужое) — обновляем превью
  const handleActivity = (message) => {
    setChats((list) => {
      const chat = list.find((c) => c.trip.id === String(message.trip));
      if (!chat) return list;
      return [{ ...chat, lastMessage: message, unread: 0 }, ...list.filter((c) => c !== chat)];
    });
  };

  const open = (tripId) => {
    setParams({ trip: tripId });
    setChats((list) => list.map((c) => (c.trip.id === tripId ? { ...c, unread: 0 } : c)));
  };

  const q = query.trim().toLowerCase();
  const visible = chats.filter((c) => !q || `${c.trip.from} ${c.trip.to}`.toLowerCase().includes(q));

  return (
    <div className={`chats-page ${activeId ? 'has-active' : ''}`}>
      <aside className="chat-list-pane">
        <div className="pane-head">
          <h1>Сообщения</h1>
          <label className="search-field">
            <Search size={16} />
            <input placeholder="Поиск по маршруту" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
        </div>

        {loading ? (
          <div className="chat-loading"><Spinner /></div>
        ) : error ? (
          <p className="error-text">{error}</p>
        ) : visible.length === 0 ? (
          <EmptyState
            icon={MessagesSquare}
            title="Чатов пока нет"
            text="Чат появляется, когда вы бронируете поездку или публикуете свою."
            action={<Link to="/" className="btn btn-primary">Найти поездку</Link>}
          />
        ) : (
          <ul className="chat-list">
            {visible.map(({ trip, lastMessage, unread }) => {
              const iAmDriver = trip.driver?.id === user.id;
              const title = `${trip.from} → ${trip.to}`;
              return (
                <li key={trip.id}>
                  <button className={`chat-item ${trip.id === activeId ? 'active' : ''}`} onClick={() => open(trip.id)}>
                    <Avatar name={`${trip.from} ${trip.to}`} />
                    <div className="chat-item-main">
                      <div className="chat-item-top">
                        <strong>{title}</strong>
                        <time>{lastMessage ? timeAgo(lastMessage.createdAt) : ''}</time>
                      </div>
                      <div className="chat-item-bottom">
                        <span className="chat-preview">
                          {lastMessage ? (
                            <>
                              <b>{String(lastMessage.sender) === user.id ? 'Вы' : lastMessage.senderName}:</b> {lastMessage.text}
                            </>
                          ) : (
                            <span className="muted">
                              {trip.status !== 'scheduled' ? STATUS_LABELS[trip.status] : formatDate(trip.departureAt)}
                              {iAmDriver && ' · вы водитель'}
                            </span>
                          )}
                        </span>
                        {unread > 0 && trip.id !== activeId && <span className="count-badge inline">{unread}</span>}
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </aside>

      <section className="chat-pane">
        {activeId ? (
          <ChatRoom key={activeId} tripId={activeId} onBack={() => setParams({})} onActivity={handleActivity} />
        ) : (
          <EmptyState icon={MessagesSquare} title="Выберите чат" text="Здесь можно договориться с водителем и попутчиками о месте встречи." />
        )}
      </section>
    </div>
  );
}
