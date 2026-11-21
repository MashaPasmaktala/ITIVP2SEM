import { LoaderCircle } from 'lucide-react';

// Небольшие переиспользуемые элементы интерфейса

// Аватар с инициалами. Цвет стабильный: зависит от имени.
const AVATAR_COLORS = 8;
const hash = (s) => [...String(s || '?')].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7);

export function Avatar({ name, size = 'md', online }) {
  const letters = String(name || '?')
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return (
    <span className={`avatar avatar-${size} avatar-c${Math.abs(hash(name)) % AVATAR_COLORS}`} aria-hidden="true">
      {letters}
      {online !== undefined && <span className={`avatar-status ${online ? 'on' : 'off'}`} />}
    </span>
  );
}

export function Spinner({ size = 18 }) {
  return <LoaderCircle size={size} className="spin" aria-label="Загрузка" />;
}

export function PageLoader() {
  return (
    <div className="page-loader">
      <Spinner size={28} />
    </div>
  );
}

// Скелетон карточки — серые «заглушки», пока данные грузятся
export function CardSkeleton({ count = 3 }) {
  return (
    <ul className="trips" aria-busy="true">
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className="trip-card skeleton-card">
          <div className="sk sk-line w-30" />
          <div className="sk sk-line w-60 lg" />
          <div className="sk sk-line w-45" />
          <div className="sk-row">
            <div className="sk sk-circle" />
            <div className="sk sk-line w-25" />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function EmptyState({ icon: Icon, title, text, action }) {
  return (
    <div className="empty-state">
      {Icon && (
        <span className="empty-icon">
          <Icon size={26} />
        </span>
      )}
      <h3>{title}</h3>
      {text && <p className="muted">{text}</p>}
      {action}
    </div>
  );
}

export function Badge({ tone = 'neutral', children }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}
