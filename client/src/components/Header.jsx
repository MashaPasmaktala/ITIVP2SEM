import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Car,
  Search,
  Ticket,
  MessageCircle,
  Route,
  LayoutDashboard,
  UserRound,
  Bell,
  LogOut,
  Sun,
  Moon,
  Monitor,
  CheckCheck,
  Trash2,
  BellOff,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';
import { ROLE_LABELS, timeAgo } from '../utils';
import { Avatar } from './ui';

// Закрыть выпадающее меню по клику вне его
function useClickOutside(onClose) {
  const ref = useRef(null);
  const close = useEffectEvent(onClose);
  useEffect(() => {
    const handler = (e) => ref.current && !ref.current.contains(e.target) && close();
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);
  return ref;
}

// Тема: светлая / тёмная / как в системе (хранится в localStorage)
const THEMES = [
  ['light', 'Светлая', Sun],
  ['dark', 'Тёмная', Moon],
  ['system', 'Системная', Monitor],
];
const readTheme = () => {
  try {
    return localStorage.getItem('theme') || 'system';
  } catch {
    return 'system';
  }
};
function useTheme() {
  const [theme, setTheme] = useState(readTheme);
  useEffect(() => {
    if (theme === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('theme', theme);
    } catch {
      /* приватный режим — просто не запоминаем */
    }
  }, [theme]);
  return [theme, setTheme];
}

// Навигация зависит от роли
const navItems = (user, chatUnread) =>
  [
    { to: '/', label: 'Поиск', icon: Search, end: true, show: true },
    { to: '/my-bookings', label: 'Брони', icon: Ticket, show: user?.role === 'user' || user?.role === 'driver' },
    { to: '/chats', label: 'Сообщения', icon: MessageCircle, show: !!user, badge: chatUnread },
    { to: '/driver', label: 'Мои поездки', icon: Route, show: user?.role === 'driver' },
    { to: '/admin', label: 'Админка', icon: LayoutDashboard, show: user?.role === 'admin' },
  ].filter((i) => i.show);

// Индикатор Socket.IO: зелёная точка + сколько людей онлайн
function OnlinePill() {
  const { connected, online } = useRealtime();
  return (
    <span
      className={`online-pill ${connected ? 'is-on' : 'is-off'}`}
      title={connected ? `Пользователей онлайн: ${online.users}, гостей: ${online.guests}` : 'Нет соединения с сервером'}
    >
      <span className="presence-dot pulse" />
      {connected ? `${online.users + online.guests} онлайн` : 'офлайн'}
    </span>
  );
}

function NotificationBell() {
  const { notifications, unread, markAllRead, markRead, clearAll } = useRealtime();
  const [open, setOpen] = useState(false);
  const ref = useClickOutside(() => setOpen(false));

  return (
    <div className="dropdown" ref={ref}>
      <button className="icon-btn" onClick={() => setOpen(!open)} aria-label="Уведомления">
        <Bell size={20} />
        {unread > 0 && <span className="count-badge">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div className="dropdown-menu notif-menu">
          <div className="dropdown-head">
            <strong>Уведомления</strong>
            <div className="row gap-4">
              {unread > 0 && (
                <button className="icon-btn icon-btn-sm" onClick={markAllRead} title="Прочитать все">
                  <CheckCheck size={16} />
                </button>
              )}
              {notifications.length > 0 && (
                <button className="icon-btn icon-btn-sm" onClick={clearAll} title="Очистить">
                  <Trash2 size={16} />
                </button>
              )}
            </div>
          </div>
          {notifications.length === 0 ? (
            <div className="dropdown-empty">
              <BellOff size={22} />
              <span>Уведомлений пока нет</span>
            </div>
          ) : (
            <ul className="notif-list">
              {notifications.map((n) => (
                <li key={n.id} className={n.read ? '' : 'unread'}>
                  <Link
                    to={n.link || '#'}
                    onClick={() => {
                      markRead(n.id);
                      setOpen(false);
                    }}
                  >
                    <span className="notif-dot" />
                    <div>
                      <strong>{n.title}</strong>
                      {n.text && <p>{n.text}</p>}
                      <time>{timeAgo(n.createdAt)}</time>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function UserMenu({ theme, setTheme }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useClickOutside(() => setOpen(false));

  const handleLogout = async () => {
    setOpen(false);
    await logout(); // POST /auth/logout — сервер очищает cookie
    navigate('/');
  };

  return (
    <div className="dropdown" ref={ref}>
      <button className="avatar-btn" onClick={() => setOpen(!open)} aria-label="Меню пользователя">
        <Avatar name={user.name} size="sm" />
      </button>
      {open && (
        <div className="dropdown-menu user-menu">
          <div className="user-menu-head">
            <Avatar name={user.name} />
            <div>
              <strong>{user.name}</strong>
              <span className="muted small">{user.email}</span>
              <span className={`badge badge-role-${user.role}`}>{ROLE_LABELS[user.role]}</span>
            </div>
          </div>
          <Link to="/profile" className="menu-item" onClick={() => setOpen(false)}>
            <UserRound size={16} /> Профиль
          </Link>
          <div className="menu-label">Тема</div>
          <div className="segmented segmented-sm">
            {THEMES.map(([key, label, Icon]) => (
              <button key={key} className={theme === key ? 'active' : ''} onClick={() => setTheme(key)} title={label}>
                <Icon size={14} /> {label}
              </button>
            ))}
          </div>
          <button className="menu-item danger" onClick={handleLogout}>
            <LogOut size={16} /> Выйти
          </button>
        </div>
      )}
    </div>
  );
}

export default function Header() {
  const { user } = useAuth();
  const { chatUnread } = useRealtime();
  const [theme, setTheme] = useTheme(); // применяем сохранённую тему сразу (и для гостей)
  const items = navItems(user, chatUnread);

  return (
    <>
      <header className="header">
        <div className="container header-inner">
          <Link to="/" className="brand">
            <span className="brand-mark">
              <Car size={18} strokeWidth={2.4} />
            </span>
            Попутчик
          </Link>

          <nav className="nav">
            {items.map(({ to, label, icon: Icon, end, badge }) => (
              <NavLink key={to} to={to} end={end} className="nav-link">
                <Icon size={17} />
                {label}
                {badge > 0 && <span className="count-badge inline">{badge}</span>}
              </NavLink>
            ))}
          </nav>

          <div className="header-actions">
            <OnlinePill />
            {user ? (
              <>
                <NotificationBell />
                <UserMenu theme={theme} setTheme={setTheme} />
              </>
            ) : (
              <>
                <Link to="/login" className="btn btn-ghost">Войти</Link>
                <Link to="/register" className="btn btn-primary hide-sm">Регистрация</Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Нижняя панель навигации на телефоне — как в мобильных приложениях */}
      <nav className="tabbar">
        {items.map(({ to, label, icon: Icon, end, badge }) => (
          <NavLink key={to} to={to} end={end} className="tabbar-link">
            <span className="tabbar-icon">
              <Icon size={22} />
              {badge > 0 && <span className="count-badge">{badge}</span>}
            </span>
            {label}
          </NavLink>
        ))}
        <NavLink to={user ? '/profile' : '/login'} className="tabbar-link">
          <span className="tabbar-icon">
            <UserRound size={22} />
          </span>
          {user ? 'Профиль' : 'Войти'}
        </NavLink>
      </nav>
    </>
  );
}
