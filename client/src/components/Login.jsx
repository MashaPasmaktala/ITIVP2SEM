import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Mail, Lock, ArrowRight } from 'lucide-react';
import { loginUser } from '../api';
import { useAuth } from '../context/AuthContext';
import { errText, ROLE_LABELS } from '../utils';
import { Avatar, Spinner } from './ui';
import AuthLayout from './AuthLayout';

// Тестовые аккаунты из npm run seed — вход в один клик (удобно для демонстрации в двух окнах)
const DEMO = [
  ['anna@test.com', 'Анна', 'user'],
  ['oleg@test.com', 'Олег', 'user'],
  ['ivan@test.com', 'Иван', 'driver'],
  ['maria@test.com', 'Мария', 'driver'],
  ['admin@test.com', 'Администратор', 'admin'],
];

export default function Login() {
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { setUser } = useAuth();
  const navigate = useNavigate();

  const login = async (data) => {
    setBusy(true);
    setError('');
    try {
      const res = await loginUser(data);
      setUser(res.data.user);
      navigate('/');
    } catch (err) {
      setError(errText(err, 'Ошибка входа'));
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    login(form);
  };

  return (
    <AuthLayout title="С возвращением" subtitle="Войдите, чтобы бронировать поездки и общаться с попутчиками">
      {error && <div className="alert alert-error">{error}</div>}
      <form onSubmit={handleSubmit} className="stack">
        <label className="field">
          Email
          <span className="input-icon">
            <Mail size={16} />
            <input type="email" autoComplete="email" placeholder="you@example.com" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
          </span>
        </label>
        <label className="field">
          Пароль
          <span className="input-icon">
            <Lock size={16} />
            <input type="password" autoComplete="current-password" placeholder="••••••" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
          </span>
        </label>
        <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={busy}>
          {busy ? <Spinner size={18} /> : 'Войти'}
        </button>
      </form>
      <p className="muted center">Нет аккаунта? <Link to="/register">Зарегистрируйтесь</Link></p>

      <div className="demo-accounts">
        <div className="divider-text"><span>Тестовые аккаунты · пароль 123456</span></div>
        <ul>
          {DEMO.map(([email, name, role]) => (
            <li key={email}>
              <button type="button" className="demo-account" onClick={() => login({ email, password: '123456' })} disabled={busy}>
                <Avatar name={name} size="sm" />
                <span>
                  <strong>{name}</strong>
                  <span className="muted small">{email}</span>
                </span>
                <span className={`badge badge-role-${role}`}>{ROLE_LABELS[role]}</span>
                <ArrowRight size={16} className="muted" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </AuthLayout>
  );
}
