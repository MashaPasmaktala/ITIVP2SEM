import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Mail, Lock, UserRound } from 'lucide-react';
import { registerUser } from '../api';
import { useUI } from '../context/UIContext';
import { errText } from '../utils';
import { Spinner } from './ui';
import AuthLayout from './AuthLayout';

export default function Register() {
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { toast } = useUI();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await registerUser(form);
      toast('Аккаунт создан', { description: 'Теперь войдите с вашим email и паролем' });
      navigate('/login');
    } catch (err) {
      setError(errText(err, 'Ошибка регистрации'));
    } finally {
      setBusy(false);
    }
  };

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  return (
    <AuthLayout title="Создать аккаунт" subtitle="Хотите возить пассажиров? После регистрации нажмите «Стать водителем» в профиле.">
      {error && <div className="alert alert-error">{error}</div>}
      <form onSubmit={handleSubmit} className="stack">
        <label className="field">
          Имя
          <span className="input-icon"><UserRound size={16} /><input type="text" autoComplete="name" placeholder="Как вас зовут" value={form.name} onChange={set('name')} /></span>
        </label>
        <label className="field">
          Email
          <span className="input-icon"><Mail size={16} /><input type="email" autoComplete="email" placeholder="you@example.com" value={form.email} onChange={set('email')} required /></span>
        </label>
        <label className="field">
          Пароль
          <span className="input-icon"><Lock size={16} /><input type="password" autoComplete="new-password" placeholder="Минимум 6 символов" minLength="6" value={form.password} onChange={set('password')} required /></span>
        </label>
        <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={busy}>
          {busy ? <Spinner size={18} /> : 'Создать аккаунт'}
        </button>
      </form>
      <p className="muted center">Уже есть аккаунт? <Link to="/login">Войти</Link></p>
    </AuthLayout>
  );
}
