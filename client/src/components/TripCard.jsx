import { Link } from 'react-router-dom';
import { Cigarette, CigaretteOff, PawPrint, Luggage, Music, Users } from 'lucide-react';
import { formatTime, dayLabel, driverName, seatsText, STATUS_LABELS, OPTION_LABELS } from '../utils';
import { Avatar } from './ui';
import { Rating } from './Stars';

// Иконки опций поездки (вложенный документ options)
const OPTION_ICONS = {
  smoking: [Cigarette, CigaretteOff],
  pets: [PawPrint, PawPrint],
  luggage: [Luggage, Luggage],
  music: [Music, Music],
};

export function OptionIcons({ options }) {
  return (
    <span className="option-icons">
      {Object.entries(OPTION_ICONS).map(([key, [Yes, No]]) => {
        const on = !!options?.[key];
        const Icon = on ? Yes : No;
        return (
          <span key={key} className={`option-icon ${on ? 'on' : 'off'}`} title={OPTION_LABELS[key][on ? 0 : 1]}>
            <Icon size={15} />
          </span>
        );
      })}
    </span>
  );
}

// Список опций с подписями — для страницы поездки
export function OptionList({ options }) {
  return (
    <ul className="option-list">
      {Object.entries(OPTION_ICONS).map(([key, [Yes, No]]) => {
        const on = !!options?.[key];
        const Icon = on ? Yes : No;
        return (
          <li key={key} className={on ? 'on' : 'off'}>
            <Icon size={18} /> {OPTION_LABELS[key][on ? 0 : 1]}
          </li>
        );
      })}
    </ul>
  );
}

// Карточка поездки в списке
export default function TripCard({ trip, children }) {
  const inactive = trip.status !== 'scheduled';
  const name = driverName(trip.driver);

  return (
    <li className={`trip-card ${inactive ? 'is-muted' : ''}`}>
      <Link to={`/trips/${trip.id}`} className="trip-card-link">
        <div className="trip-card-top">
          <div className="itinerary">
            <span className="itin-date">{dayLabel(trip.departureAt)}</span>
            <div className="itin-stop">
              <span className="itin-time">{formatTime(trip.departureAt)}</span>
              <span className="itin-node" />
              <span className="itin-city">{trip.from}</span>
            </div>
            {trip.stops?.length > 0 && (
              <div className="itin-via">через {trip.stops.map((s) => s.city).join(', ')}</div>
            )}
            <div className="itin-stop">
              <span className="itin-time" />
              <span className="itin-node itin-node-end" />
              <span className="itin-city">{trip.to}</span>
            </div>
          </div>

          <div className="trip-card-price">
            <strong>{trip.price} <small>BYN</small></strong>
            {inactive ? (
              <span className={`badge badge-status-${trip.status}`}>{STATUS_LABELS[trip.status]}</span>
            ) : trip.seats > 0 ? (
              <span className={`seats-left ${trip.seats === 1 ? 'last' : ''}`}>
                <Users size={13} /> {trip.seats === 1 ? 'последнее место' : `${seatsText(trip.seats)}`}
              </span>
            ) : (
              <span className="badge badge-danger">Мест нет</span>
            )}
          </div>
        </div>

        <div className="trip-card-bottom">
          <div className="driver-chip">
            <Avatar name={name} size="sm" />
            <div>
              <div className="driver-chip-name">
                {name} <Rating value={trip.rating} />
              </div>
              {trip.driver?.car && (
                <div className="muted small">{trip.driver.car.brand} {trip.driver.car.model}</div>
              )}
            </div>
          </div>
          <OptionIcons options={trip.options} />
        </div>

        {trip.tags?.length > 0 && (
          <div className="tags">
            {trip.tags.map((t) => (
              <span key={t} className="tag">#{t}</span>
            ))}
          </div>
        )}
      </Link>
      {children && <div className="trip-card-actions">{children}</div>}
    </li>
  );
}
