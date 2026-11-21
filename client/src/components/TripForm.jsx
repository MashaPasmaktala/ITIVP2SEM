import { useState } from 'react';
import { X, Check } from 'lucide-react';
import { toLocalInput } from '../utils';

const EMPTY = {
  from: '',
  to: '',
  departureAt: '',
  price: '',
  seatsTotal: '3',
  stops: '',
  tags: '',
  description: '',
  options: { smoking: false, pets: false, luggage: true, music: true },
};

// Перевести поездку с сервера в значения формы
const toForm = (trip) =>
  trip
    ? {
        from: trip.from,
        to: trip.to,
        departureAt: toLocalInput(trip.departureAt),
        price: String(trip.price),
        seatsTotal: String(trip.seatsTotal),
        stops: (trip.stops || []).map((s) => s.city).join(', '),
        tags: (trip.tags || []).join(', '),
        description: trip.description || '',
        options: { ...EMPTY.options, ...trip.options },
      }
    : EMPTY;

// Форма создания / редактирования поездки (для водителя и админа)
export default function TripForm({ trip, onSubmit, onCancel }) {
  const [form, setForm] = useState(() => toForm(trip));
  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });
  const toggleOption = (key) => setForm({ ...form, options: { ...form.options, [key]: !form.options[key] } });

  const handleSubmit = (e) => {
    e.preventDefault();
    onSubmit({
      from: form.from.trim(),
      to: form.to.trim(),
      departureAt: new Date(form.departureAt).toISOString(), // локальное время → UTC для сервера
      price: Number(form.price),
      seatsTotal: Number(form.seatsTotal),
      stops: form.stops.split(',').map((s) => s.trim()).filter(Boolean),
      tags: form.tags,
      description: form.description,
      options: form.options,
    });
    if (!trip) setForm(EMPTY);
  };

  return (
    <form className="trip-form card" onSubmit={handleSubmit}>
      <div className="card-head">
        <h2>{trip ? 'Редактирование поездки' : 'Новая поездка'}</h2>
        {onCancel && (
          <button type="button" className="icon-btn" onClick={onCancel} aria-label="Закрыть">
            <X size={18} />
          </button>
        )}
      </div>
      <div className="form-grid">
        <label className="field">Откуда<input name="from" placeholder="Минск" value={form.from} onChange={handleChange} required /></label>
        <label className="field">Куда<input name="to" placeholder="Брест" value={form.to} onChange={handleChange} required /></label>
        <label className="field">Отправление<input type="datetime-local" name="departureAt" value={form.departureAt} onChange={handleChange} required /></label>
        <label className="field">Цена за место, BYN<input type="number" name="price" min="0" value={form.price} onChange={handleChange} required /></label>
        <label className="field">Мест для пассажиров<input type="number" name="seatsTotal" min="1" max="8" value={form.seatsTotal} onChange={handleChange} required /></label>
        <label className="field">Остановки<input name="stops" placeholder="Барановичи, Ивацевичи" value={form.stops} onChange={handleChange} /><small>через запятую</small></label>
        <label className="field span-2">Теги<input name="tags" placeholder="комфорт, утро" value={form.tags} onChange={handleChange} /><small>через запятую — по ним работает поиск</small></label>
        <label className="field span-2">Комментарий<textarea name="description" rows="2" placeholder="Где встречаемся, условия…" value={form.description} onChange={handleChange} /></label>
      </div>
      <div className="field-label">Условия поездки</div>
      <div className="toggle-chips">
        {[
          ['smoking', 'Можно курить'],
          ['pets', 'Можно с животными'],
          ['luggage', 'Место для багажа'],
          ['music', 'Музыка'],
        ].map(([key, label]) => (
          <button
            type="button"
            key={key}
            className={`toggle-chip ${form.options[key] ? 'on' : ''}`}
            onClick={() => toggleOption(key)}
            aria-pressed={form.options[key]}
          >
            {form.options[key] && <Check size={14} />} {label}
          </button>
        ))}
      </div>
      <div className="form-actions">
        <button type="submit" className="btn btn-primary">{trip ? 'Сохранить изменения' : 'Опубликовать'}</button>
        {onCancel && <button type="button" className="btn btn-secondary" onClick={onCancel}>Отмена</button>}
      </div>
    </form>
  );
}
