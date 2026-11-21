import { Star } from 'lucide-react';

// Рейтинг звёздами: ★★★★☆
export default function Stars({ value, size = 14 }) {
  const v = Math.round(value || 0);
  return (
    <span className="stars" title={`${value || 0} из 5`} aria-label={`Рейтинг ${value || 0} из 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={size} className={n <= v ? 'star-on' : 'star-off'} />
      ))}
    </span>
  );
}

// Компактный рейтинг: ★ 4.7
export function Rating({ value, count }) {
  if (!value) return null;
  return (
    <span className="rating">
      <Star size={13} className="star-on" />
      {Number(value).toFixed(1)}
      {count !== undefined && <span className="muted"> ({count})</span>}
    </span>
  );
}
