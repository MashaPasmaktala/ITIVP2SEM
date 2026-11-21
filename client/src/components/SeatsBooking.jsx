import { useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { buyTicket } from '../api';
import { useUI } from '../context/UIContext';
import { errText } from '../utils';
import { Spinner } from './ui';

// Выбор количества мест (степпер − 1 +) и кнопка «Забронировать»
export default function SeatsBooking({ trip, onBooked, block = false }) {
  const { toast } = useUI();
  const [seats, setSeats] = useState(1);
  const [busy, setBusy] = useState(false);
  const max = Math.min(trip.seats, 4);
  const value = Math.min(seats, Math.max(max, 1)); // если места закончились у кого-то другого

  const handleBuy = async () => {
    setBusy(true);
    try {
      const res = await buyTicket(trip.id, value);
      onBooked?.(res.data);
    } catch (err) {
      toast('Не удалось забронировать', { type: 'error', description: errText(err) });
    } finally {
      setBusy(false);
    }
  };

  if (trip.seats <= 0) {
    return <button className={`btn btn-secondary ${block ? 'btn-block' : ''}`} disabled>Мест нет</button>;
  }

  return (
    <div className={`seats-booking ${block ? 'block' : ''}`}>
      <div className="stepper" aria-label="Количество мест">
        <button type="button" onClick={() => setSeats(value - 1)} disabled={value <= 1} aria-label="Меньше">
          <Minus size={14} />
        </button>
        <span>{value}</span>
        <button type="button" onClick={() => setSeats(value + 1)} disabled={value >= max} aria-label="Больше">
          <Plus size={14} />
        </button>
      </div>
      <button className="btn btn-primary" onClick={handleBuy} disabled={busy}>
        {busy ? <Spinner size={16} /> : `Забронировать · ${trip.price * value} BYN`}
      </button>
    </div>
  );
}
