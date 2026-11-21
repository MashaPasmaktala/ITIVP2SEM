import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Ticket, MessageCircle, Phone, Star, Minus, Plus, CircleCheck, History } from 'lucide-react';
import { getMyBookings, cancelBooking, changeBookingSeats } from '../api';
import { useUI } from '../context/UIContext';
import { useSocketEvent } from '../hooks/useSocketEvent';
import { errText, formatTime, dayLabel, driverName, seatsText, STATUS_LABELS } from '../utils';
import { Avatar, CardSkeleton, EmptyState } from './ui';

// Бронь «актуальна», если она активна и поездка ещё впереди
const isUpcoming = (b) => b.status === 'active' && b.trip?.status === 'scheduled' && new Date(b.trip.departureAt) > new Date();

export default function MyBookings() {
  const { toast, confirm } = useUI();
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('upcoming');

  const load = () =>
    getMyBookings()
      .then((res) => setBookings(res.data))
      .catch((err) => toast(errText(err, 'Ошибка загрузки'), { type: 'error' }));

  useEffect(() => {
    getMyBookings()
      .then((res) => setBookings(res.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  // Лаба 7: водитель отменил/завершил поездку — список обновится сам
  useSocketEvent('trip:updated', (data) => {
    if (bookings.some((b) => b.trip?.id === data.id)) load();
  });

  // Отмена брони (оптимистично: сразу меняем статус, при ошибке откатываем)
  const handleCancel = async (id) => {
    const ok = await confirm({ title: 'Отменить бронь?', text: 'Места вернутся водителю, он получит уведомление.', confirmText: 'Отменить бронь', danger: true });
    if (!ok) return;
    const old = bookings;
    setBookings(bookings.map((b) => (b.id === id ? { ...b, status: 'cancelled' } : b)));
    try {
      await cancelBooking(id);
      toast('Бронь отменена');
    } catch (err) {
      setBookings(old);
      toast(errText(err, 'Ошибка отмены'), { type: 'error' });
    }
  };

  // Изменение количества мест в брони
  const handleSeats = async (id, seats) => {
    try {
      await changeBookingSeats(id, seats);
      setBookings((prev) => prev.map((b) => (b.id === id ? { ...b, seats } : b)));
    } catch (err) {
      toast(errText(err, 'Не удалось изменить количество мест'), { type: 'error' });
    }
  };

  const upcoming = bookings.filter(isUpcoming);
  const history = bookings.filter((b) => !isUpcoming(b));
  const list = tab === 'upcoming' ? upcoming : history;

  return (
    <div className="page">
      <div className="page-head">
        <h1>Мои брони</h1>
        <div className="segmented">
          <button className={tab === 'upcoming' ? 'active' : ''} onClick={() => setTab('upcoming')}>Предстоящие · {upcoming.length}</button>
          <button className={tab === 'history' ? 'active' : ''} onClick={() => setTab('history')}>История · {history.length}</button>
        </div>
      </div>

      {loading ? (
        <CardSkeleton count={2} />
      ) : list.length === 0 ? (
        tab === 'upcoming' ? (
          <EmptyState icon={Ticket} title="Нет предстоящих поездок" text="Найдите попутчика — это дешевле и веселее." action={<Link to="/" className="btn btn-primary">Найти поездку</Link>} />
        ) : (
          <EmptyState icon={History} title="История пуста" />
        )
      ) : (
        <ul className="trips">
          {list.map((b) =>
            !b.trip ? (
              <li key={b.id} className="trip-card is-muted"><div className="trip-card-link">Поездка удалена</div></li>
            ) : (
              <li key={b.id} className={`trip-card ${b.status === 'cancelled' ? 'is-muted' : ''}`}>
                <Link to={`/trips/${b.trip.id}`} className="trip-card-link">
                  <div className="trip-card-top">
                    <div className="itinerary">
                      <span className="itin-date">{dayLabel(b.trip.departureAt)}</span>
                      <div className="itin-stop">
                        <span className="itin-time">{formatTime(b.trip.departureAt)}</span>
                        <span className="itin-node" />
                        <span className="itin-city">{b.trip.from}</span>
                      </div>
                      <div className="itin-stop">
                        <span className="itin-time" />
                        <span className="itin-node itin-node-end" />
                        <span className="itin-city">{b.trip.to}</span>
                      </div>
                    </div>
                    <div className="trip-card-price">
                      <strong>{b.trip.price * b.seats} <small>BYN</small></strong>
                      <span className="muted small">{seatsText(b.seats)}</span>
                      <span className={`badge badge-status-${b.status === 'cancelled' ? 'cancelled' : b.trip.status}`}>
                        {b.status === 'cancelled' ? 'Бронь отменена' : STATUS_LABELS[b.trip.status]}
                      </span>
                    </div>
                  </div>
                  <div className="trip-card-bottom">
                    <div className="driver-chip">
                      <Avatar name={driverName(b.trip.driver)} size="sm" />
                      <div>
                        <div className="driver-chip-name">{driverName(b.trip.driver)}</div>
                        {b.trip.driver?.profile?.phone && b.status === 'active' && (
                          <div className="muted small"><Phone size={12} /> {b.trip.driver.profile.phone}</div>
                        )}
                      </div>
                    </div>
                  </div>
                </Link>
                <div className="trip-card-actions">
                  {isUpcoming(b) && (
                    <>
                      <div className="row gap-8">
                        <div className="stepper" aria-label="Количество мест">
                          <button onClick={() => handleSeats(b.id, b.seats - 1)} disabled={b.seats <= 1} aria-label="Меньше"><Minus size={14} /></button>
                          <span>{b.seats}</span>
                          <button onClick={() => handleSeats(b.id, b.seats + 1)} disabled={b.seats >= 4} aria-label="Больше"><Plus size={14} /></button>
                        </div>
                        <Link to={`/chats?trip=${b.trip.id}`} className="btn btn-secondary btn-sm"><MessageCircle size={15} /> Чат</Link>
                      </div>
                      <button className="btn btn-ghost btn-sm danger" onClick={() => handleCancel(b.id)}>Отменить бронь</button>
                    </>
                  )}
                  {b.status === 'active' && !b.reviewed && b.trip.status === 'completed' && (
                    <Link to={`/trips/${b.trip.id}#reviews`} className="btn btn-primary btn-sm"><Star size={15} /> Оставить отзыв</Link>
                  )}
                  {b.reviewed && <span className="muted small row gap-4"><CircleCheck size={14} /> Отзыв оставлен</span>}
                </div>
              </li>
            )
          )}
        </ul>
      )}
    </div>
  );
}
