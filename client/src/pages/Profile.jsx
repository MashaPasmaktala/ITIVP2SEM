import { useState, useEffect } from 'react';
import { UserRound, CarFront, Lock, Sparkles } from 'lucide-react';
import { getProfile, updateProfile, changePassword, becomeDriver } from '../api';
import { useAuth } from '../context/AuthContext';
import { useUI } from '../context/UIContext';
import { errText, ROLE_LABELS } from '../utils';
import { Avatar, PageLoader } from '../components/ui';

const EMPTY_CAR = { brand: '', model: '', color: '', plate: '', year: '' };

export default function Profile() {
  const { refreshUser } = useAuth();
  const { toast } = useUI();
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState({ name: '', phone: '', city: '', bio: '' });
  const [car, setCar] = useState(EMPTY_CAR);
  const [passwords, setPasswords] = useState({ oldPassword: '', newPassword: '' });
  const [loadError, setLoadError] = useState('');

  const fill = (data) => {
    setUser(data);
    setProfile({ name: '', phone: '', city: '', bio: '', ...data.profile });
    setCar({ ...EMPTY_CAR, ...data.car });
  };

  useEffect(() => {
    getProfile()
      .then((res) => fill(res.data))
      .catch((err) => setLoadError(errText(err)));
  }, []);

  const notify = (type, text) => toast(text, { type });

  const cleanCar = () => ({ ...car, year: car.year ? Number(car.year) : undefined });

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      const res = await updateProfile({ profile, car: user.role === 'driver' ? cleanCar() : undefined });
      fill(res.data);
      await refreshUser(); // обновить имя в шапке
      notify('success', 'Профиль сохранён');
    } catch (err) {
      notify('error', errText(err));
    }
  };

  const handlePassword = async (e) => {
    e.preventDefault();
    try {
      await changePassword(passwords);
      setPasswords({ oldPassword: '', newPassword: '' });
      notify('success', 'Пароль изменён');
    } catch (err) {
      notify('error', errText(err));
    }
  };

  const handleBecomeDriver = async (e) => {
    e.preventDefault();
    try {
      const res = await becomeDriver({ car: cleanCar(), phone: profile.phone });
      fill(res.data.user);
      await refreshUser(); // роль в шапке сменится на «Водитель»
      notify('success', res.data.message);
    } catch (err) {
      notify('error', errText(err));
    }
  };

  if (loadError) return <div className="alert alert-error">{loadError}</div>;
  if (!user) return <PageLoader />;

  const setP = (key) => (e) => setProfile({ ...profile, [key]: e.target.value });
  const setC = (key) => (e) => setCar({ ...car, [key]: e.target.value });

  const carFields = (
    <div className="form-grid">
      <label className="field">Марка<input value={car.brand} onChange={setC('brand')} placeholder="Volkswagen" required /></label>
      <label className="field">Модель<input value={car.model} onChange={setC('model')} placeholder="Passat" required /></label>
      <label className="field">Цвет<input value={car.color} onChange={setC('color')} placeholder="Серый" /></label>
      <label className="field">Госномер<input value={car.plate} onChange={setC('plate')} placeholder="1234 AB-7" /></label>
      <label className="field">Год выпуска<input type="number" value={car.year} onChange={setC('year')} min="1980" max="2100" /></label>
    </div>
  );

  return (
    <div className="page profile-page">
      <div className="profile-hero card">
        <Avatar name={profile.name || user.email} size="xl" />
        <div>
          <h1>{profile.name || user.email}</h1>
          <div className="row gap-8 wrap">
            <span className={`badge badge-role-${user.role}`}>{ROLE_LABELS[user.role]}</span>
            <span className="muted small">{user.email} · с нами с {new Date(user.createdAt).toLocaleDateString('ru-RU')}</span>
          </div>
        </div>
      </div>

      <form className="card settings-section" onSubmit={handleSave}>
        <div className="settings-head">
          <UserRound size={20} />
          <div>
            <h3>Личные данные</h3>
            <p className="muted small">Имя и телефон видят водители и пассажиры ваших поездок</p>
          </div>
        </div>
        <div className="form-grid">
          <label className="field">Имя<input value={profile.name} onChange={setP('name')} /></label>
          <label className="field">Телефон<input value={profile.phone} onChange={setP('phone')} placeholder="+375291234567" /></label>
          <label className="field">Город<input value={profile.city} onChange={setP('city')} /></label>
          <label className="field span-2">О себе<textarea rows="2" value={profile.bio} onChange={setP('bio')} /></label>
        </div>
        {user.role === 'driver' && (
          <>
            <div className="settings-head">
              <CarFront size={20} />
              <div>
                <h3>Автомобиль</h3>
                <p className="muted small">Показывается в карточках ваших поездок</p>
              </div>
            </div>
            {carFields}
          </>
        )}
        <div className="form-actions">
          <button type="submit" className="btn btn-primary">Сохранить</button>
        </div>
      </form>

      {user.role === 'user' && (
        <form className="card settings-section promo-section" onSubmit={handleBecomeDriver}>
          <div className="settings-head">
            <Sparkles size={20} />
            <div>
              <h3>Стать водителем</h3>
              <p className="muted small">Укажите автомобиль — и сможете публиковать поездки и брать попутчиков.</p>
            </div>
          </div>
          {carFields}
          <div className="form-actions">
            <button type="submit" className="btn btn-primary">Стать водителем</button>
          </div>
        </form>
      )}

      <form className="card settings-section" onSubmit={handlePassword}>
        <div className="settings-head">
          <Lock size={20} />
          <div>
            <h3>Пароль</h3>
            <p className="muted small">Не короче 6 символов</p>
          </div>
        </div>
        <div className="form-grid">
          <label className="field">Старый пароль<input type="password" autoComplete="current-password" value={passwords.oldPassword} onChange={(e) => setPasswords({ ...passwords, oldPassword: e.target.value })} required /></label>
          <label className="field">Новый пароль<input type="password" autoComplete="new-password" minLength="6" value={passwords.newPassword} onChange={(e) => setPasswords({ ...passwords, newPassword: e.target.value })} required /></label>
        </div>
        <div className="form-actions">
          <button type="submit" className="btn btn-secondary">Сменить пароль</button>
        </div>
      </form>
    </div>
  );
}
