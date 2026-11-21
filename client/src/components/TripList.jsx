import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Navigation, Calendar, ArrowUpDown, Search, Plus, RefreshCw, Pencil, Trash2, CircleCheck, SlidersHorizontal, SearchX, Sparkles } from 'lucide-react';
import { fetchTrips, createTrip, deleteTrip, updateTrip, getMyBookings } from '../api';
import { useAuth } from '../context/AuthContext';
import { useUI } from '../context/UIContext';
import { useSocketEvent } from '../hooks/useSocketEvent';
import { errText, seatsText } from '../utils';
import TripForm from './TripForm';
import TripCard from './TripCard';
import SeatsBooking from './SeatsBooking';
import { CardSkeleton, EmptyState } from './ui';

const EMPTY_FILTERS = { from: '', to: '', date: '', maxPrice: '', seats: '', tag: '', sort: 'departureAt' };
const PAGE_SIZE = 8;
const POPULAR = [
  ['Минск', 'Брест'],
  ['Минск', 'Гродно'],
  ['Гомель', 'Минск'],
  ['Минск', 'Вильнюс'],
];

export default function TripList() {
  const { user } = useAuth();
  const { toast, confirm } = useUI();
  const [trips, setTrips] = useState([]);
  const [meta, setMeta] = useState({ total: 0, pages: 1 });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  const [filters, setFilters] = useState(EMPTY_FILTERS); // то, что в полях формы поиска
  const [query, setQuery] = useState({ ...EMPTY_FILTERS, page: 1 }); // применённый поиск
  const [reloadKey, setReloadKey] = useState(0);
  const [showFilters, setShowFilters] = useState(false);

  const [showForm, setShowForm] = useState(false);
  const [editingTrip, setEditingTrip] = useState(null);
  const [myBooked, setMyBooked] = useState({}); // { tripId: кол-во мест } — мои активные брони
  const [freshCount, setFreshCount] = useState(0); // лаба 7: сколько новых поездок опубликовали, пока мы смотрим

  const canPublish = user?.role === 'admin' || user?.role === 'driver';
  const canManage = (trip) => user?.role === 'admin' || (user && trip.driver?.id === user.id);
  const canBook = (trip) => (user?.role === 'user' || user?.role === 'driver') && trip.driver?.id !== user.id;

  // 1. Загрузка с сервера при изменении поиска. AbortController отменяет старый запрос.
  useEffect(() => {
    const controller = new AbortController();
    const params = Object.fromEntries(Object.entries({ ...query, limit: PAGE_SIZE }).filter(([, v]) => v !== ''));
    fetchTrips(params, { signal: controller.signal })
      .then((res) => {
        setTrips(res.data.items);
        setMeta({ total: res.data.total, pages: res.data.pages });
        setError(null);
        setFreshCount(0);
      })
      .catch((err) => {
        if (err.name !== 'CanceledError') setError(errText(err, 'Сервер недоступен — он запущен?'));
      })
      .finally(() => setIsLoading(false));
    return () => controller.abort();
  }, [query, reloadKey]);

  // Мои активные брони — чтобы вместо кнопки «Забронировать» показать «Уже забронировано»
  const isPassenger = user?.role === 'user' || user?.role === 'driver';
  useEffect(() => {
    if (!isPassenger) return;
    getMyBookings()
      .then((res) =>
        setMyBooked(
          Object.fromEntries(res.data.filter((b) => b.status === 'active' && b.trip).map((b) => [b.trip.id, b.seats]))
        )
      )
      .catch(() => {});
  }, [isPassenger, reloadKey]);

  // 2. ЛАБА 7: живые обновления через Socket.IO — без перезагрузки страницы
  useSocketEvent('trip:seats', ({ id, seats }) => {
    setTrips((list) => list.map((t) => (t.id === id ? { ...t, seats } : t)));
  });
  useSocketEvent('trip:updated', (data) => {
    setTrips((list) => list.map((t) => (t.id === data.id ? { ...t, ...data, driver: data.driver || t.driver } : t)));
  });
  useSocketEvent('trip:deleted', ({ id }) => {
    setTrips((list) => list.filter((t) => t.id !== id));
  });
  useSocketEvent('trip:created', ({ createdBy }) => {
    if (createdBy !== user?.id) setFreshCount((c) => c + 1);
  });

  const reload = () => {
    setIsLoading(true);
    setReloadKey((k) => k + 1);
  };

  const runSearch = (next) => {
    setIsLoading(true);
    setQuery({ ...next, page: 1 });
  };

  const applySearch = (e) => {
    e.preventDefault();
    runSearch(filters);
  };

  const resetSearch = () => {
    setFilters(EMPTY_FILTERS);
    runSearch(EMPTY_FILTERS);
  };

  const quickSearch = (from, to) => {
    const next = { ...filters, from, to };
    setFilters(next);
    runSearch(next);
  };

  const swap = () => setFilters({ ...filters, from: filters.to, to: filters.from });

  const goToPage = (page) => {
    setIsLoading(true);
    setQuery({ ...query, page });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const setFilter = (e) => setFilters({ ...filters, [e.target.name]: e.target.value });
  const activeFilters = ['maxPrice', 'seats', 'tag'].filter((k) => query[k]).length + (query.sort !== 'departureAt' ? 1 : 0);

  // 3. ДОБАВЛЕНИЕ (оптимистично: сразу показываем, потом подменяем ответом сервера)
  const handleCreate = async (tripData) => {
    const tempId = `temp-${Date.now()}`;
    const old = trips;
    setTrips([{ ...tripData, id: tempId, seats: tripData.seatsTotal, status: 'scheduled', tags: [], stops: [] }, ...trips]);
    setShowForm(false);
    try {
      const res = await createTrip(tripData);
      setTrips((prev) => prev.map((t) => (t.id === tempId ? res.data : t)));
      toast('Поездка опубликована');
    } catch (err) {
      setTrips(old);
      toast('Ошибка публикации', { type: 'error', description: errText(err) });
    }
  };

  // 4. РЕДАКТИРОВАНИЕ (оптимистично)
  const handleUpdate = async (tripData) => {
    const id = editingTrip.id;
    const old = trips;
    setTrips(trips.map((t) => (t.id === id ? { ...t, ...tripData, stops: t.stops, tags: t.tags } : t)));
    setEditingTrip(null);
    try {
      const res = await updateTrip(id, tripData);
      setTrips((prev) => prev.map((t) => (t.id === id ? res.data : t)));
      toast('Изменения сохранены');
    } catch (err) {
      setTrips(old);
      toast('Ошибка редактирования', { type: 'error', description: errText(err) });
    }
  };

  // 5. УДАЛЕНИЕ (оптимистично, откат при ошибке)
  const handleDelete = async (id) => {
    const ok = await confirm({
      title: 'Удалить поездку?',
      text: 'Все брони на неё тоже будут удалены, пассажиры получат уведомление.',
      confirmText: 'Удалить',
      danger: true,
    });
    if (!ok) return;
    const old = trips;
    setTrips(trips.filter((t) => t.id !== id));
    try {
      await deleteTrip(id);
      toast('Поездка удалена');
    } catch (err) {
      setTrips(old);
      toast('Ошибка удаления', { type: 'error', description: errText(err) });
    }
  };

  // 6. После брони обновляем количество мест в карточке
  const handleBooked = (data) => {
    setTrips((prev) => prev.map((t) => (t.id === data.trip.id ? { ...t, seats: data.trip.seats } : t)));
    setMyBooked((prev) => ({ ...prev, [data.trip.id]: data.booking.seats }));
    toast('Места забронированы', {
      description: 'Бронь — в разделе «Брони», а с водителем можно связаться в «Сообщениях».',
      link: `/chats?trip=${data.trip.id}`,
    });
  };

  return (
    <div className="trip-list">
      <section className="hero">
        <h1>Куда поедем?</h1>
        <p>Находите попутчиков, делите расходы на дорогу и договаривайтесь в чате.</p>

        <form className="search-bar" onSubmit={applySearch}>
          <label className="search-field">
            <MapPin size={18} />
            <input name="from" placeholder="Откуда" value={filters.from} onChange={setFilter} aria-label="Откуда" />
          </label>
          <button type="button" className="swap-btn" onClick={swap} aria-label="Поменять местами">
            <ArrowUpDown size={16} />
          </button>
          <label className="search-field">
            <Navigation size={18} />
            <input name="to" placeholder="Куда" value={filters.to} onChange={setFilter} aria-label="Куда" />
          </label>
          <label className="search-field">
            <Calendar size={18} />
            <input name="date" type="date" value={filters.date} onChange={setFilter} aria-label="Дата" />
          </label>
          <button type="submit" className="btn btn-primary btn-lg">
            <Search size={18} /> Найти
          </button>
        </form>

        <div className="quick-routes">
          {POPULAR.map(([from, to]) => (
            <button key={`${from}-${to}`} className="chip" onClick={() => quickSearch(from, to)}>
              {from} → {to}
            </button>
          ))}
        </div>
      </section>

      {canPublish && !showForm && !editingTrip && (
        <button className="publish-cta" onClick={() => setShowForm(true)}>
          <span className="publish-cta-icon"><Plus size={20} /></span>
          <span>
            <strong>Опубликовать поездку</strong>
            <span className="muted small">Укажите маршрут, время и цену — пассажиры найдут вас сами</span>
          </span>
        </button>
      )}
      {showForm && <TripForm onSubmit={handleCreate} onCancel={() => setShowForm(false)} />}
      {editingTrip && <TripForm key={editingTrip.id} trip={editingTrip} onSubmit={handleUpdate} onCancel={() => setEditingTrip(null)} />}

      <div className="list-toolbar">
        <h2>
          {isLoading ? 'Ищем поездки…' : `Найдено ${meta.total}`}
          <span className="live-badge" title="Места обновляются в реальном времени через Socket.IO">
            <span className="presence-dot on pulse" /> live
          </span>
        </h2>
        <div className="row gap-8">
          <button className={`btn btn-secondary ${showFilters ? 'active' : ''}`} onClick={() => setShowFilters(!showFilters)}>
            <SlidersHorizontal size={16} /> Фильтры{activeFilters > 0 && <span className="count-badge inline">{activeFilters}</span>}
          </button>
          <button className="icon-btn" onClick={reload} aria-label="Обновить" title="Обновить">
            <RefreshCw size={18} />
          </button>
        </div>
      </div>

      {showFilters && (
        <form className="filters card" onSubmit={applySearch}>
          <label className="field">Цена до, BYN<input name="maxPrice" type="number" min="0" placeholder="Любая" value={filters.maxPrice} onChange={setFilter} /></label>
          <label className="field">
            Свободных мест
            <select name="seats" value={filters.seats} onChange={setFilter}>
              <option value="">Любое</option>
              <option value="1">от 1</option>
              <option value="2">от 2</option>
              <option value="3">от 3</option>
            </select>
          </label>
          <label className="field">Тег<input name="tag" placeholder="комфорт" value={filters.tag} onChange={setFilter} /></label>
          <label className="field">
            Сортировка
            <select name="sort" value={filters.sort} onChange={setFilter}>
              <option value="departureAt">Сначала ранние</option>
              <option value="price">Сначала дешёвые</option>
              <option value="-price">Сначала дорогие</option>
              <option value="rating">По рейтингу</option>
              <option value="new">Новые объявления</option>
            </select>
          </label>
          <div className="filters-actions">
            <button type="submit" className="btn btn-primary">Применить</button>
            <button type="button" className="btn btn-ghost" onClick={resetSearch}>Сбросить</button>
          </div>
        </form>
      )}

      {freshCount > 0 && (
        <button className="fresh-banner" onClick={reload}>
          <Sparkles size={16} /> Новых поездок: {freshCount} — показать
        </button>
      )}

      {error ? (
        <EmptyState icon={SearchX} title="Не удалось загрузить поездки" text={error} action={<button className="btn btn-secondary" onClick={reload}>Повторить</button>} />
      ) : isLoading ? (
        <CardSkeleton count={4} />
      ) : trips.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="Поездок не найдено"
          text="Попробуйте другую дату или уберите часть фильтров."
          action={<button className="btn btn-secondary" onClick={resetSearch}>Сбросить поиск</button>}
        />
      ) : (
        <ul className="trips">
          {trips.map((trip) => {
            const manage = canManage(trip);
            const book = canBook(trip) && trip.status === 'scheduled';
            if (!manage && !book) return <TripCard key={trip.id} trip={trip} />;
            return (
              <TripCard key={trip.id} trip={trip}>
                {manage && (
                  <div className="row gap-4">
                    <button className="btn btn-ghost btn-sm" onClick={() => { setEditingTrip(trip); setShowForm(false); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
                      <Pencil size={15} /> Изменить
                    </button>
                    <button className="btn btn-ghost btn-sm danger" onClick={() => handleDelete(trip.id)}>
                      <Trash2 size={15} /> Удалить
                    </button>
                  </div>
                )}
                {book &&
                  (myBooked[trip.id] ? (
                    <Link to="/my-bookings" className="booked-pill">
                      <CircleCheck size={16} /> Забронировано {seatsText(myBooked[trip.id])}
                    </Link>
                  ) : (
                    <SeatsBooking trip={trip} onBooked={handleBooked} />
                  ))}
              </TripCard>
            );
          })}
        </ul>
      )}

      {meta.pages > 1 && !isLoading && (
        <div className="pagination">
          <button className="btn btn-secondary" disabled={query.page <= 1} onClick={() => goToPage(query.page - 1)}>Назад</button>
          <span className="muted">Страница {query.page} из {meta.pages}</span>
          <button className="btn btn-secondary" disabled={query.page >= meta.pages} onClick={() => goToPage(query.page + 1)}>Вперёд</button>
        </div>
      )}
    </div>
  );
}
