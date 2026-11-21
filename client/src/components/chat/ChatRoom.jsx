import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Send, Check, CheckCheck, Clock, CircleAlert, ChevronLeft, MessageCircle, RefreshCw } from 'lucide-react';
import { socket, emitWithAck } from '../../socket';
import { useAuth } from '../../context/AuthContext';
import { useUI } from '../../context/UIContext';
import { useRealtime } from '../../context/RealtimeContext';
import { useSocketEvent } from '../../hooks/useSocketEvent';
import { formatTime, dayLabel, formatDate, ROLE_LABELS } from '../../utils';
import { Avatar, Spinner, EmptyState } from '../ui';

const MAX_LENGTH = 500;
const TYPING_IDLE_MS = 2500; // через сколько после последней клавиши считаем, что перестал печатать

/* =====================================================================
 * ЛАБА 7. Чат поездки = комната Socket.IO `trip:<id>`
 *   chat:join     → вход в комнату, ответ (ack) содержит историю из MongoDB
 *   chat:message  → отправка с подтверждением (ack): ✓ отправлено, ✓✓ прочитано
 *   chat:typing   → «печатает…»
 *   chat:system   → «Анна присоединилась к чату» / «вышла из чата»
 *   chat:members  → кто сейчас в чате (онлайн)
 * ===================================================================== */
export default function ChatRoom({ tripId, onBack, onActivity, compact = false }) {
  const { user } = useAuth();
  const { toast } = useUI();
  const { connected, setActiveChat, refreshChatUnread } = useRealtime();

  const [state, setState] = useState({ status: 'loading', error: '' });
  const [trip, setTrip] = useState(null);
  const [items, setItems] = useState([]); // сообщения + системные строки
  const [hasMore, setHasMore] = useState(false);
  const [members, setMembers] = useState([]);
  const [typing, setTyping] = useState({}); // { userId: name }
  const [text, setText] = useState('');

  const listRef = useRef(null);
  const stickToBottom = useRef(true);
  const typingTimers = useRef({});
  const myTyping = useRef({ active: false, timer: null });
  const tempSeq = useRef(0); // счётчик для временных id неотправленных сообщений

  const tid = String(tripId);

  // --- вход в комнату (и повторный вход после переподключения) ---
  const join = useCallback(
    () =>
      emitWithAck('chat:join', tid).then((res) => {
        if (!res.ok) {
          setState({ status: 'error', error: res.error });
          return;
        }
        setTrip(res.trip);
        setItems(res.history);
        setHasMore(res.hasMore);
        setMembers(res.members);
        setState({ status: 'ready', error: '' });
        stickToBottom.current = true;
        refreshChatUnread();
      }),
    [tid, refreshChatUnread]
  );

  useEffect(() => {
    setActiveChat(tid);
    if (socket.connected) join();
    const timers = typingTimers.current;
    return () => {
      setActiveChat(null);
      socket.emit('chat:leave', tid);
      Object.values(timers).forEach(clearTimeout);
    };
  }, [tid, join, setActiveChat]);

  useSocketEvent('connect', join); // после обрыва связи комнату нужно занять заново

  // убрать пользователя из «печатает…»
  function clearTyping(userId) {
    clearTimeout(typingTimers.current[userId]);
    setTyping((prev) => {
      if (!(userId in prev)) return prev;
      const next = { ...prev };
      delete next[userId];
      return next;
    });
  }

  // --- входящие события комнаты ---
  useSocketEvent('chat:message', (msg) => {
    if (String(msg.trip) !== tid) return;
    setItems((list) => [...list, msg]);
    clearTyping(String(msg.sender));
    socket.emit('chat:read', { tripId: tid }); // чат открыт — сразу «прочитал»
    onActivity?.(msg);
  });

  useSocketEvent('chat:system', (sys) => {
    if (sys.tripId !== tid) return;
    setItems((list) => [...list, { id: `sys-${++tempSeq.current}`, system: true, text: sys.text, createdAt: sys.at }]);
  });

  useSocketEvent('chat:members', (data) => {
    if (data.tripId === tid) setMembers(data.members);
  });

  useSocketEvent('chat:read', ({ tripId: t, userId }) => {
    if (t !== tid) return;
    setItems((list) =>
      list.map((m) => (m.readBy && !m.readBy.includes(userId) ? { ...m, readBy: [...m.readBy, userId] } : m))
    );
  });

  useSocketEvent('chat:typing', ({ tripId: t, user: u, isTyping }) => {
    if (t !== tid) return;
    if (!isTyping) return clearTyping(u.id);
    setTyping((prev) => ({ ...prev, [u.id]: u.name }));
    clearTimeout(typingTimers.current[u.id]);
    // если сигнал «перестал печатать» потерялся — убираем сами через 4 секунды
    typingTimers.current[u.id] = setTimeout(() => clearTyping(u.id), 4000);
  });

  // --- автопрокрутка вниз, если пользователь и так был внизу ---
  useLayoutEffect(() => {
    const el = listRef.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [items, typing]);

  const handleScroll = () => {
    const el = listRef.current;
    stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  // --- подгрузка старых сообщений ---
  const loadOlder = async () => {
    const first = items.find((m) => !m.system && !m.pending);
    if (!first) return;
    const el = listRef.current;
    const prevHeight = el.scrollHeight;
    const res = await emitWithAck('chat:history', { tripId: tid, before: first.createdAt });
    if (!res.ok) return toast(res.error, { type: 'error' });
    stickToBottom.current = false;
    setItems((list) => [...res.history, ...list]);
    setHasMore(res.hasMore);
    requestAnimationFrame(() => (el.scrollTop = el.scrollHeight - prevHeight)); // остаёмся на месте
  };

  // --- «печатает…»: отправляем true один раз и false после паузы ---
  const stopTyping = () => {
    clearTimeout(myTyping.current.timer);
    if (myTyping.current.active) socket.emit('chat:typing', { tripId: tid, isTyping: false });
    myTyping.current.active = false;
  };

  const handleChange = (e) => {
    setText(e.target.value);
    if (!myTyping.current.active) {
      socket.emit('chat:typing', { tripId: tid, isTyping: true });
      myTyping.current.active = true;
    }
    clearTimeout(myTyping.current.timer);
    myTyping.current.timer = setTimeout(stopTyping, TYPING_IDLE_MS);
  };

  // --- отправка: сразу показываем (оптимистично), подтверждение приходит в ack ---
  const send = async (value, retryId) => {
    const clean = value.trim();
    if (!clean) return;
    const tempId = retryId || `tmp-${++tempSeq.current}`;
    const temp = {
      id: tempId,
      pending: true,
      text: clean,
      sender: user.id,
      senderName: user.name,
      senderRole: user.role,
      readBy: [user.id],
      createdAt: new Date().toISOString(),
    };
    stickToBottom.current = true;
    setItems((list) => (retryId ? list.map((m) => (m.id === retryId ? temp : m)) : [...list, temp]));

    const res = await emitWithAck('chat:message', { tripId: tid, text: clean });
    if (res.ok) {
      setItems((list) => list.map((m) => (m.id === tempId ? res.message : m)));
      onActivity?.(res.message);
    } else {
      setItems((list) => list.map((m) => (m.id === tempId ? { ...m, pending: false, failed: true } : m)));
      toast('Сообщение не отправлено', { type: 'error', description: res.error });
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!text.trim() || text.length > MAX_LENGTH) return;
    stopTyping();
    send(text);
    setText('');
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) handleSubmit(e); // Enter — отправить, Shift+Enter — новая строка
  };

  /* ---------- отрисовка ---------- */
  if (state.status === 'error') {
    return (
      <div className={`chat ${compact ? 'chat-compact' : ''}`}>
        <EmptyState icon={MessageCircle} title="Чат недоступен" text={state.error} action={<button className="btn btn-secondary" onClick={join}><RefreshCw size={16} /> Повторить</button>} />
      </div>
    );
  }

  const others = members.filter((m) => m.id !== user.id);
  const typingNames = Object.values(typing);

  return (
    <div className={`chat ${compact ? 'chat-compact' : ''}`}>
      {/* Шапка чата */}
      <div className="chat-head">
        {onBack && (
          <button className="icon-btn" onClick={onBack} aria-label="Назад к списку">
            <ChevronLeft size={20} />
          </button>
        )}
        <div className="chat-head-info">
          {trip ? (
            <>
              <Link to={`/trips/${trip.id}`} className="chat-title">{trip.from} → {trip.to}</Link>
              <span className="muted small">
                {typingNames.length > 0 ? (
                  <span className="typing-text">{typingNames.join(', ')} печатает…</span>
                ) : others.length > 0 ? (
                  <>
                    <span className="presence-dot on" /> В чате: {others.map((m) => m.name).join(', ')}
                  </>
                ) : (
                  formatDate(trip.departureAt)
                )}
              </span>
            </>
          ) : (
            <span className="sk sk-line w-45" />
          )}
        </div>
        <div className="avatar-stack">
          {others.slice(0, 3).map((m) => (
            <Avatar key={m.id} name={m.name} size="sm" online />
          ))}
        </div>
      </div>

      {/* Лента сообщений */}
      <div className="chat-body" ref={listRef} onScroll={handleScroll}>
        {state.status === 'loading' ? (
          <div className="chat-loading"><Spinner /></div>
        ) : (
          <>
            {hasMore && (
              <button className="chat-more" onClick={loadOlder}>Показать предыдущие сообщения</button>
            )}
            {items.length === 0 && (
              <div className="chat-empty">
                <MessageCircle size={28} />
                <p>Сообщений пока нет. Договоритесь о месте встречи!</p>
              </div>
            )}
            {items.map((m, i) => {
              const prev = items[i - 1];
              const newDay = !prev || new Date(prev.createdAt).toDateString() !== new Date(m.createdAt).toDateString();
              const dayDivider = newDay && <div className="chat-day"><span>{dayLabel(m.createdAt)}</span></div>;

              if (m.system) {
                return (
                  <Fragment key={m.id}>
                    {dayDivider}
                    <div className="chat-system">{m.text}</div>
                  </Fragment>
                );
              }

              const mine = String(m.sender) === user.id;
              // группируем подряд идущие сообщения одного автора (как в Telegram)
              const firstInGroup = newDay || !prev || prev.system || String(prev.sender) !== String(m.sender);
              const read = m.readBy?.some((id) => String(id) !== user.id);

              return (
                <Fragment key={m.id}>
                  {dayDivider}
                  <div className={`msg ${mine ? 'msg-mine' : ''} ${firstInGroup ? 'msg-first' : ''}`}>
                    {!mine && (firstInGroup ? <Avatar name={m.senderName} size="sm" /> : <span className="msg-avatar-gap" />)}
                    <div className={`bubble ${m.failed ? 'bubble-failed' : ''}`}>
                      {!mine && firstInGroup && (
                        <span className="bubble-author">
                          {m.senderName}
                          {m.senderRole !== 'user' && <span className="bubble-role">{ROLE_LABELS[m.senderRole]}</span>}
                        </span>
                      )}
                      <span className="bubble-text">{m.text}</span>
                      <span className="bubble-meta">
                        {formatTime(m.createdAt)}
                        {mine &&
                          (m.pending ? (
                            <Clock size={12} />
                          ) : m.failed ? (
                            <button className="bubble-retry" onClick={() => send(m.text, m.id)} title="Отправить ещё раз">
                              <CircleAlert size={12} /> повторить
                            </button>
                          ) : read ? (
                            <CheckCheck size={14} className="read" />
                          ) : (
                            <Check size={14} />
                          ))}
                      </span>
                    </div>
                  </div>
                </Fragment>
              );
            })}
            {typingNames.length > 0 && (
              <div className="msg">
                <span className="msg-avatar-gap" />
                <div className="bubble typing-bubble" aria-label="печатает">
                  <span /><span /><span />
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Поле ввода */}
      <form className="chat-composer" onSubmit={handleSubmit}>
        <textarea
          rows={1}
          value={text}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onBlur={stopTyping}
          placeholder={connected ? 'Сообщение…' : 'Нет соединения…'}
          disabled={state.status !== 'ready'}
          maxLength={MAX_LENGTH + 50}
        />
        {text.length > MAX_LENGTH - 100 && (
          <span className={`char-count ${text.length > MAX_LENGTH ? 'over' : ''}`}>{MAX_LENGTH - text.length}</span>
        )}
        <button
          type="submit"
          className="send-btn"
          disabled={!text.trim() || text.length > MAX_LENGTH || state.status !== 'ready'}
          aria-label="Отправить"
        >
          <Send size={18} />
        </button>
      </form>
    </div>
  );
}
