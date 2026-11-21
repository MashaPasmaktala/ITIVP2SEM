import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Check, Ban, MessageCircle, Route } from 'lucide-react';
import { fetchMyDriverTrips, createTrip, setTripStatus } from '../api';
import { useUI } from '../context/UIContext';
import { useSocketEvent } from '../hooks/useSocketEvent';
import { errText, seatsText } from '../utils';
import TripForm from '../components/TripForm';
import TripCard from '../components/TripCard';
import { Avatar, CardSkeleton, EmptyState } from '../components/ui';

// Кабинет водителя: мои поездки, пассажиры, публикация новой поездки
export default function DriverTrips() {
  const { toast, confirm } = useUI();
  const [trips, setTrips] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [tab, setTab] = useState('scheduled');

  const load = useCallback(
    () =>
      fetchMyDriverTrips()
        .then((res) => setTrips(res.data))
        .catch((err) => toast(errText(err, 'Ошибка загрузки'), { type: 'error' })),
    [toast]
  );

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  // Лаба 7: пассажир забронировал или отменил — список пассажиров обновится сам
  useSocketEvent('trip:seats', (data) => {
    if (trips.some((t) => t.id === data.id)) load();
  });

  const handleCreate = async (data) => {
    try {
      await createTrip(data);
      setShowForm(false);
      toast('Поездка опубликована');
      await load();
    } catch (err) {
      toast(errText(err, 'Не удалось опубликовать поездку'), { type: 'error' });
    }
  };

  const handleStatus = async (id, status) => {
    const ok = await confirm(
      status === 'cancelled'
        ? { title: 'Отменить поездку?', text: 'Брони пассажиров будут отменены, они получат уведомление.', confirmText: 'Отменить поездку', danger: true }
        : { title: 'Завершить поездку?', text: 'Пассажиры получат предложение оставить отзыв.', confirmText: 'Завершить' }
    );
    if (!ok) return;
    try {
      await setTripStatus(id, status);
      await load();
    } catch (err) {
      toast(errText(err), { type: 'error' });
    }
  };

  const list = trips.filter((t) => (tab === 'scheduled' ? t.status === 'scheduled' : t.status !== 'scheduled'));
  const earned = trips
    .filter((t) => t.status !== 'cancelled')
    .reduce((sum, t) => sum + t.passengers.reduce((s, p) => s + p.seats, 0) * t.price, 0);

  return (
    <div className="page">
      <div className="page-head">
        <h1>Мои поездки</h1>
        {!showForm && (
          <button className="btn btn-primary" onClick={() => setShowForm(true)}><Plus size={18} /> Опубликовать</button>
        )}
      </div>

      <div className="stat-grid">
        <div className="stat"><span>Всего поездок</span><strong>{trips.length}</strong></div>
        <div className="stat"><span>Предстоящих</span><strong>{trips.filter((t) => t.status === 'scheduled').length}</strong></div>
        <div className="stat"><span>Пассажиров</span><strong>{trips.reduce((s, t) => s + t.passengers.length, 0)}</strong></div>
        <div className="stat"><span>Заработано</span><strong>{earned} <small>BYN</small></strong></div>
      </div>

      {showForm && <TripForm onSubmit={handleCreate} onCancel={() => setShowForm(false)} />}

      <div className="segmented">
        <button className={tab === 'scheduled' ? 'active' : ''} onClick={() => setTab('scheduled')}>Предстоящие</button>
        <button className={tab === 'past' ? 'active' : ''} onClick={() => setTab('past')}>Завершённые и отменённые</button>
      </div>

      {loading ? (
        <CardSkeleton count={2} />
      ) : list.length === 0 ? (
        <EmptyState icon={Route} title="Здесь пока пусто" text="Опубликуйте поездку — и пассажиры смогут её забронировать." />
      ) : (
        <ul className="trips">
          {list.map((trip) => (
            <TripCard key={trip.id} trip={trip}>
              <div className="passengers-inline">
                {trip.passengers.length ? (
                  <>
                    <div className="avatar-stack">
                      {trip.passengers.slice(0, 4).map((p) => (
                        <Avatar key={p.bookingId} name={p.user?.profile?.name || p.user?.email} size="sm" />
                      ))}
                    </div>
                    <span className="small">
                      {trip.passengers.map((p) => `${p.user?.profile?.name || p.user?.email} (${seatsText(p.seats)})`).join(', ')}
                    </span>
                  </>
                ) : (
                  <span className="muted small">Пассажиров пока нет</span>
                )}
              </div>
              <div className="row gap-4">
                <Link to={`/chats?trip=${trip.id}`} className="btn btn-ghost btn-sm"><MessageCircle size={15} /> Чат</Link>
                {trip.status === 'scheduled' && (
                  <>
                    <button className="btn btn-ghost btn-sm" onClick={() => handleStatus(trip.id, 'completed')}><Check size={15} /> Завершить</button>
                    <button className="btn btn-ghost btn-sm danger" onClick={() => handleStatus(trip.id, 'cancelled')}><Ban size={15} /> Отменить</button>
                  </>
                )}
              </div>
            </TripCard>
          ))}
        </ul>
      )}
    </div>
  );
}
