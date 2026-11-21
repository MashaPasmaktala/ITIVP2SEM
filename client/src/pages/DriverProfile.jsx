import { useState, useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getPublicProfile } from '../api';
import { ChevronLeft, CarFront, MapPin, UserX } from 'lucide-react';
import { errText, timeAgo, ROLE_LABELS } from '../utils';
import Stars from '../components/Stars';
import { Avatar, PageLoader, EmptyState } from '../components/ui';

// Публичный профиль водителя: рейтинг считается на сервере через aggregation
export default function DriverProfile() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    getPublicProfile(id)
      .then((res) => setData(res.data))
      .catch((err) => setError(errText(err)));
  }, [id]);

  if (error) return <EmptyState icon={UserX} title="Профиль недоступен" text={error} action={<Link to="/" className="btn btn-primary">К поиску</Link>} />;
  if (!data) return <PageLoader />;

  return (
    <div className="page profile-page">
      <Link to="/" className="back-link"><ChevronLeft size={18} /> Все поездки</Link>
      <div className="profile-hero card">
        <Avatar name={data.name} size="xl" />
        <div>
          <h1>{data.name}</h1>
          <div className="row gap-8 wrap">
            <span className={`badge badge-role-${data.role}`}>{ROLE_LABELS[data.role]}</span>
            {data.city && <span className="muted small row gap-4"><MapPin size={14} /> {data.city}</span>}
            <span className="muted small">на сервисе с {new Date(data.memberSince).toLocaleDateString('ru-RU')}</span>
          </div>
          {data.bio && <p className="description">{data.bio}</p>}
          {data.car && (
            <div className="info-row">
              <CarFront size={16} /> {data.car.brand} {data.car.model}
              {data.car.year && ` · ${data.car.year}`}
              {data.car.color && <span className="muted"> · {data.car.color.toLowerCase()}</span>}
            </div>
          )}
        </div>
      </div>

      <div className="stat-grid stat-grid-3">
        <div className="stat"><span>Рейтинг</span><strong>{data.avgRating || '—'}</strong></div>
        <div className="stat"><span>Отзывов</span><strong>{data.reviewsCount}</strong></div>
        <div className="stat"><span>Поездок</span><strong>{data.tripsCount}</strong></div>
      </div>

      <div className="card">
        <h2>Последние отзывы</h2>
        {data.lastReviews.length === 0 ? (
          <p className="muted">Отзывов пока нет.</p>
        ) : (
          <ul className="reviews">
            {data.lastReviews.map((r) => (
              <li key={r._id}>
                <Avatar name={r.authorName} size="sm" />
                <div className="review-body">
                  <div className="review-head">
                    <strong>{r.authorName}</strong>
                    <Stars value={r.rating} size={12} />
                    <span className="muted small">{r.route} · {timeAgo(r.createdAt)}</span>
                  </div>
                  {r.comment && <p>{r.comment}</p>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
