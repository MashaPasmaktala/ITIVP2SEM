import { useState, useEffect, useCallback } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ChevronLeft, Phone, CarFront, Plus, X, Check, Ban, MessageCircle, Users, LogIn, Star, CircleCheck } from 'lucide-react';
import { fetchTrip, setTripStatus, addStop, removeStop, addReview, updateReview, deleteReview } from '../api';
import { useAuth } from '../context/AuthContext';
import { useUI } from '../context/UIContext';
import { useSocketEvent } from '../hooks/useSocketEvent';
import { errText, formatDate, formatTime, dayLabel, driverName, seatsText, timeAgo, STATUS_LABELS } from '../utils';
import SeatsBooking from '../components/SeatsBooking';
import Stars from '../components/Stars';
import { OptionList } from '../components/TripCard';
import ChatRoom from '../components/chat/ChatRoom';
import { Avatar, PageLoader, EmptyState } from '../components/ui';

// Форма отзыва (новый или редактирование своего)
function ReviewForm({ initial, onSubmit, onCancel }) {
  const [rating, setRating] = useState(initial?.rating || 5);
  const [comment, setComment] = useState(initial?.comment || '');
  return (
    <form
      className="review-form"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit({ rating, comment });
      }}
    >
      <div className="star-picker" role="radiogroup" aria-label="Оценка">
        {[1, 2, 3, 4, 5].map((n) => (
          <button type="button" key={n} className={n <= rating ? 'on' : ''} onClick={() => setRating(n)} aria-label={`${n} из 5`}>
            <Star size={24} />
          </button>
        ))}
      </div>
      <textarea rows="3" placeholder="Как прошла поездка?" value={comment} onChange={(e) => setComment(e.target.value)} />
      <div className="form-actions">
        <button type="submit" className="btn btn-primary">{initial ? 'Сохранить' : 'Оставить отзыв'}</button>
        {onCancel && <button type="button" className="btn btn-secondary" onClick={onCancel}>Отмена</button>}
      </div>
    </form>
  );
}

export default function TripDetails() {
  const { id } = useParams();
  const { user } = useAuth();
  const { toast, confirm } = useUI();
  const [trip, setTrip] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editingReview, setEditingReview] = useState(null);
  const [newStop, setNewStop] = useState('');

  const load = useCallback(
    () =>
      fetchTrip(id)
        .then((res) => {
          setTrip(res.data);
          setError('');
        })
        .catch((err) => setError(errText(err, 'Не удалось загрузить поездку'))),
    [id]
  );

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  // Лаба 7: кто-то забронировал/отменил — места меняются у всех сразу
  useSocketEvent('trip:seats', (data) => {
    if (data.id === id) setTrip((t) => t && { ...t, seats: data.seats });
  });
  useSocketEvent('trip:updated', (data) => {
    if (data.id === id) load();
  });
  useSocketEvent('trip:deleted', (data) => {
    if (data.id === id) setError('Поездка была удалена водителем');
  });

  // Обёртка для действий: выполнить запрос, показать ошибку, перезагрузить поездку
  const run = (fn, successText) => async (...args) => {
    try {
      const done = await fn(...args);
      if (done === false) return;
      await load();
      if (successText) toast(successText);
    } catch (err) {
      toast(errText(err), { type: 'error' });
    }
  };

  if (loading) return <PageLoader />;
  if (error) {
    return (
      <EmptyState
        icon={CarFront}
        title="Поездка недоступна"
        text={error}
        action={<Link to="/" className="btn btn-primary">К поиску</Link>}
      />
    );
  }

  const isOwner = user && trip.driver?.id === user.id;
  const canManage = user?.role === 'admin' || isOwner;
  const isFuture = trip.status === 'scheduled' && new Date(trip.departureAt) > new Date();
  const canBook = isFuture && !isOwner && (user?.role === 'user' || user?.role === 'driver');
  const myReview = user && trip.reviews.find((r) => r.author === user.id);
  const canReview = trip.myBooking && !myReview && !isOwner;
  const canChat = !!user && (canManage || !!trip.myBooking);
  const name = driverName(trip.driver);

  const handleStatus = run(async (status) => {
    const ok = await confirm(
      status === 'cancelled'
        ? { title: 'Отменить поездку?', text: 'Все брони будут отменены, пассажиры получат уведомление.', confirmText: 'Отменить поездку', danger: true }
        : { title: 'Завершить поездку?', text: 'Пассажиры получат предложение оставить отзыв.', confirmText: 'Завершить' }
    );
    if (!ok) return false;
    await setTripStatus(trip.id, status);
  }, 'Статус поездки обновлён');
  const handleAddStop = run(async (e) => {
    e.preventDefault();
    if (!newStop.trim()) return false;
    await addStop(trip.id, { city: newStop.trim() }); // $push в массив stops
    setNewStop('');
  });
  const handleRemoveStop = run((stopId) => removeStop(trip.id, stopId)); // $pull из массива stops
  const handleAddReview = run((data) => addReview(trip.id, data), 'Спасибо за отзыв!');
  const handleUpdateReview = run(async (data) => {
    await updateReview(trip.id, editingReview, data); // позиционный оператор reviews.$
    setEditingReview(null);
  }, 'Отзыв обновлён');
  const handleDeleteReview = run(async (reviewId) => {
    if (!(await confirm({ title: 'Удалить отзыв?', confirmText: 'Удалить', danger: true }))) return false;
    await deleteReview(trip.id, reviewId);
  }, 'Отзыв удалён');

  return (
    <div className="trip-details">
      <Link to="/" className="back-link">
        <ChevronLeft size={18} /> Все поездки
      </Link>

      <div className="details-grid">
        <div className="details-main">
          <div className="card">
            <div className="details-head">
              <div>
                <span className="eyebrow">{dayLabel(trip.departureAt)} · {formatTime(trip.departureAt)}</span>
                <h1>{trip.from} → {trip.to}</h1>
              </div>
              <span className={`badge badge-status-${trip.status}`}>{STATUS_LABELS[trip.status]}</span>
            </div>

            {/* Маршрут с остановками (массив stops) */}
            <ol className="timeline">
              <li>
                <span className="tl-time">{formatTime(trip.departureAt)}</span>
                <span className="tl-node" />
                <span className="tl-city">{trip.from}</span>
              </li>
              {trip.stops.map((s) => (
                <li key={s._id} className="tl-stop">
                  <span className="tl-time">{s.time ? formatTime(s.time) : ''}</span>
                  <span className="tl-node" />
                  <span className="tl-city">
                    {s.city}
                    {canManage && trip.status === 'scheduled' && (
                      <button className="icon-btn icon-btn-sm" onClick={() => handleRemoveStop(s._id)} title="Удалить остановку">
                        <X size={14} />
                      </button>
                    )}
                  </span>
                </li>
              ))}
              <li>
                <span className="tl-time" />
                <span className="tl-node tl-node-end" />
                <span className="tl-city">{trip.to}</span>
              </li>
            </ol>
            {canManage && trip.status === 'scheduled' && (
              <form className="inline-form" onSubmit={handleAddStop}>
                <input placeholder="Добавить остановку" value={newStop} onChange={(e) => setNewStop(e.target.value)} />
                <button className="btn btn-secondary" type="submit"><Plus size={16} /> Остановка</button>
              </form>
            )}

            {trip.description && <p className="description">{trip.description}</p>}

            <div className="divider" />
            <h3>Условия</h3>
            {/* Вложенный документ options */}
            <OptionList options={trip.options} />
            {trip.tags.length > 0 && (
              <div className="tags">{trip.tags.map((t) => <span key={t} className="tag">#{t}</span>)}</div>
            )}
          </div>

          {/* ЛАБА 7: чат поездки (комната Socket.IO) */}
          {canChat && (
            <div className="card card-flush">
              <ChatRoom tripId={trip.id} compact />
            </div>
          )}

          {/* Отзывы — массив reviews внутри документа поездки */}
          <section className="card" id="reviews">
            <div className="card-head">
              <h2>Отзывы</h2>
              {trip.rating > 0 && (
                <span className="rating-big"><Stars value={trip.rating} /> {trip.rating}</span>
              )}
            </div>
            {canReview && <ReviewForm onSubmit={handleAddReview} />}
            {trip.reviews.length === 0 ? (
              <p className="muted">Отзывов пока нет.</p>
            ) : (
              <ul className="reviews">
                {trip.reviews.map((r) =>
                  editingReview === r._id ? (
                    <li key={r._id}><ReviewForm initial={r} onSubmit={handleUpdateReview} onCancel={() => setEditingReview(null)} /></li>
                  ) : (
                    <li key={r._id}>
                      <Avatar name={r.authorName} size="sm" />
                      <div className="review-body">
                        <div className="review-head">
                          <strong>{r.authorName}</strong>
                          <Stars value={r.rating} size={12} />
                          <span className="muted small">{timeAgo(r.createdAt)}</span>
                        </div>
                        {r.comment && <p>{r.comment}</p>}
                        {(r.author === user?.id || user?.role === 'admin') && (
                          <div className="review-actions">
                            {r.author === user?.id && <button className="link" onClick={() => setEditingReview(r._id)}>Изменить</button>}
                            <button className="link danger" onClick={() => handleDeleteReview(r._id)}>Удалить</button>
                          </div>
                        )}
                      </div>
                    </li>
                  )
                )}
              </ul>
            )}
          </section>
        </div>

        <aside className="details-side">
          <div className="card price-card">
            <div className="price-row">
              <span className="big-price">{trip.price} <small>BYN</small></span>
              <span className="muted">за место</span>
            </div>
            <div className={`seats-meter ${trip.seats > 0 ? '' : 'none'}`}>
              <Users size={16} /> Свободно {seatsText(trip.seats)} из {trip.seatsTotal}
            </div>
            {trip.myBooking ? (
              <div className="booked-box">
                <CircleCheck size={18} />
                <div>
                  <strong>У вас {seatsText(trip.myBooking.seats)}</strong>
                  <Link to="/my-bookings" className="small">Управлять бронью</Link>
                </div>
              </div>
            ) : canBook ? (
              <SeatsBooking
                trip={trip}
                block
                onBooked={() => {
                  toast('Места забронированы', { description: 'Теперь вам доступен чат с водителем' });
                  load();
                }}
              />
            ) : !user && isFuture ? (
              <Link to="/login" className="btn btn-primary btn-block"><LogIn size={16} /> Войдите, чтобы забронировать</Link>
            ) : null}
          </div>

          <div className="card">
            <h3 className="card-label">Водитель</h3>
            {trip.driver ? (
              <>
                <Link to={`/users/${trip.driver.id}`} className="person">
                  <Avatar name={name} size="lg" />
                  <div>
                    <strong>{name}</strong>
                    {trip.driverRating?.reviewsCount > 0 ? (
                      <span className="rating-line"><Stars value={trip.driverRating.avgRating} size={12} /> {trip.driverRating.avgRating} · {trip.driverRating.reviewsCount} отз.</span>
                    ) : (
                      <span className="muted small">Пока нет отзывов</span>
                    )}
                  </div>
                </Link>
                {trip.driver.car && (
                  <div className="info-row">
                    <CarFront size={16} />
                    <span>
                      {trip.driver.car.brand} {trip.driver.car.model}
                      {trip.driver.car.color && <span className="muted">, {trip.driver.car.color.toLowerCase()}</span>}
                    </span>
                  </div>
                )}
                {(trip.myBooking || canManage) && trip.driver.profile?.phone && (
                  <a className="info-row" href={`tel:${trip.driver.profile.phone}`}><Phone size={16} /> {trip.driver.profile.phone}</a>
                )}
                {canChat && !isOwner && (
                  <Link to={`/chats?trip=${trip.id}`} className="btn btn-secondary btn-block"><MessageCircle size={16} /> Открыть в сообщениях</Link>
                )}
              </>
            ) : (
              <p className="muted">Не назначен</p>
            )}
          </div>

          {canManage && (
            <div className="card">
              <h3 className="card-label">Пассажиры · {trip.passengers?.length || 0}</h3>
              {trip.passengers?.length ? (
                <ul className="people-list">
                  {trip.passengers.map((p) => {
                    const pname = p.user?.profile?.name || p.user?.email;
                    return (
                      <li key={p.bookingId}>
                        <Avatar name={pname} size="sm" />
                        <div>
                          <strong>{pname}</strong>
                          <span className="muted small">{seatsText(p.seats)}{p.user?.profile?.phone && ` · ${p.user.profile.phone}`}</span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="muted small">Пока никто не забронировал</p>
              )}
              {trip.status === 'scheduled' && (
                <div className="form-actions">
                  <button className="btn btn-secondary" onClick={() => handleStatus('completed')}><Check size={16} /> Завершить</button>
                  <button className="btn btn-ghost danger" onClick={() => handleStatus('cancelled')}><Ban size={16} /> Отменить</button>
                </div>
              )}
              <p className="muted small">Опубликовано {formatDate(trip.createdAt)}</p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
