import { Car, MessageCircle, ShieldCheck, Wallet } from 'lucide-react';

// Экран входа/регистрации: слева — промо-панель, справа — форма
export default function AuthLayout({ title, subtitle, children }) {
  return (
    <div className="auth-page">
      <aside className="auth-promo">
        <span className="brand-mark brand-mark-lg"><Car size={26} strokeWidth={2.2} /></span>
        <h2>Попутчик</h2>
        <p>Совместные поездки между городами — дешевле автобуса, удобнее электрички.</p>
        <ul>
          <li><Wallet size={18} /> Делите расходы на бензин</li>
          <li><MessageCircle size={18} /> Чат с водителем в реальном времени</li>
          <li><ShieldCheck size={18} /> Рейтинги и отзывы о водителях</li>
        </ul>
      </aside>
      <section className="auth-card">
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
        {children}
      </section>
    </div>
  );
}
