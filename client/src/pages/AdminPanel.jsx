import { useState, useEffect, useCallback } from 'react';
import { Search, Ban, ShieldCheck, Trash2, Radio } from 'lucide-react';
import { getAdminStats, getAdminUsers, setUserRole, setUserBlocked, deleteUser } from '../api';
import { useAuth } from '../context/AuthContext';
import { useUI } from '../context/UIContext';
import { useRealtime } from '../context/RealtimeContext';
import { useSocketEvent } from '../hooks/useSocketEvent';
import { emitWithAck } from '../socket';
import { errText, timeAgo, ROLE_LABELS, STATUS_LABELS } from '../utils';
import { Avatar, Badge } from '../components/ui';

// Живой список пользователей онлайн (лаба 7: админ состоит в комнате `admins`)
function OnlineNow() {
  const { connected, online } = useRealtime();
  const [users, setUsers] = useState([]);

  useEffect(() => {
    if (!connected) return;
    emitWithAck('presence:list').then((res) => res.ok && setUsers(res.users));
  }, [connected]);

  useSocketEvent('presence:list', setUsers); // сервер присылает список при каждом входе/выходе

  return (
    <div className="card">
      <div className="card-head">
        <h3><Radio size={18} /> Сейчас онлайн</h3>
        <span className="muted small">{users.length} польз. · {online.guests} гостей</span>
      </div>
      {users.length === 0 ? (
        <p className="muted small">Никого нет</p>
      ) : (
        <ul className="people-list">
          {users.map((u) => (
            <li key={u.id}>
              <Avatar name={u.name} size="sm" online />
              <div>
                <strong>{u.name}</strong>
                <span className="muted small">
                  {ROLE_LABELS[u.role]} · с {timeAgo(u.since)}{u.tabs > 1 && ` · вкладок: ${u.tabs}`}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function AdminPanel() {
  const { user: me } = useAuth();
  const { toast, confirm } = useUI();
  const [stats, setStats] = useState(null);
  const [users, setUsers] = useState([]);
  const [roleFilter, setRoleFilter] = useState('');
  const [search, setSearch] = useState('');

  const loadStats = useCallback(
    () => getAdminStats().then((res) => setStats(res.data)).catch((err) => toast(errText(err), { type: 'error' })),
    [toast]
  );

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  useEffect(() => {
    const timer = setTimeout(() => {
      getAdminUsers({ role: roleFilter || undefined, q: search || undefined })
        .then((res) => setUsers(res.data))
        .catch((err) => toast(errText(err), { type: 'error' }));
    }, 300); // небольшая задержка, чтобы не слать запрос на каждую букву
    return () => clearTimeout(timer);
  }, [roleFilter, search, toast]);

  const replaceUser = (updated) => setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));

  const handleRole = async (id, role) => {
    try {
      replaceUser((await setUserRole(id, role)).data);
      toast('Роль изменена', { description: 'Пользователь получил уведомление' });
      loadStats();
    } catch (err) {
      toast(errText(err), { type: 'error' });
    }
  };

  const handleBlock = async (u) => {
    try {
      replaceUser((await setUserBlocked(u.id, !u.isBlocked)).data);
      toast(u.isBlocked ? 'Пользователь разблокирован' : 'Пользователь заблокирован и отключён');
    } catch (err) {
      toast(errText(err), { type: 'error' });
    }
  };

  const handleDelete = async (u) => {
    const ok = await confirm({
      title: `Удалить ${u.email}?`,
      text: 'Его поездки, брони и сообщения тоже будут удалены. Действие необратимо.',
      confirmText: 'Удалить',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteUser(u.id);
      setUsers((prev) => prev.filter((x) => x.id !== u.id));
      toast('Пользователь удалён');
      loadStats();
    } catch (err) {
      toast(errText(err), { type: 'error' });
    }
  };

  return (
    <div className="page">
      <div className="page-head">
        <h1>Панель администратора</h1>
      </div>

      {stats && (
        <>
          {/* KPI-ряд: подпись + значение */}
          <div className="stat-grid">
            <div className="stat"><span>Выручка по активным броням</span><strong>{stats.revenue.toLocaleString('ru-RU')} <small>BYN</small></strong></div>
            <div className="stat"><span>Продано мест</span><strong>{stats.seatsSold}</strong></div>
            <div className="stat"><span>Средняя загрузка</span><strong>{stats.avgLoad}%</strong></div>
            <div className="stat"><span>Средний рейтинг</span><strong>{stats.avgRating || '—'}</strong></div>
          </div>

          <div className="admin-grid">
            <div className="card">
              <h3>Топ направлений</h3>
              {stats.topRoutes.length === 0 ? (
                <p className="muted">Нет данных</p>
              ) : (
                <table className="table">
                  <thead><tr><th>Маршрут</th><th className="num">Мест</th><th className="num">Выручка, BYN</th></tr></thead>
                  <tbody>
                    {stats.topRoutes.map((r) => (
                      <tr key={`${r.from}-${r.to}`}><td>{r.from} → {r.to}</td><td className="num">{r.seats}</td><td className="num">{r.revenue}</td></tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="card">
              <h3>Сводка</h3>
              <table className="table">
                <tbody>
                  {Object.entries(stats.users).map(([role, count]) => (
                    <tr key={role}><td>{ROLE_LABELS[role] || role}</td><td className="num">{count}</td></tr>
                  ))}
                  {Object.entries(stats.trips).map(([status, count]) => (
                    <tr key={status}><td>Поездок · {(STATUS_LABELS[status] || status).toLowerCase()}</td><td className="num">{count}</td></tr>
                  ))}
                  <tr><td>Активных броней</td><td className="num">{stats.bookings}</td></tr>
                  <tr><td>Средняя цена, BYN</td><td className="num">{stats.avgPrice}</td></tr>
                </tbody>
              </table>
            </div>

            <OnlineNow />
          </div>
        </>
      )}

      <div className="card">
        <div className="card-head wrap">
          <h3>Пользователи</h3>
          <div className="row gap-8 wrap">
            <label className="search-field search-field-sm">
              <Search size={16} />
              <input placeholder="Поиск по email" value={search} onChange={(e) => setSearch(e.target.value)} />
            </label>
            <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
              <option value="">Все роли</option>
              <option value="user">Пассажиры</option>
              <option value="driver">Водители</option>
              <option value="admin">Админы</option>
            </select>
          </div>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Пользователь</th><th>Роль</th><th>Статус</th><th /></tr></thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className={u.isBlocked ? 'row-blocked' : ''}>
                  <td>
                    <div className="person person-sm">
                      <Avatar name={u.profile?.name || u.email} size="sm" />
                      <div>
                        <strong>{u.profile?.name || '—'}</strong>
                        <span className="muted small">{u.email}</span>
                      </div>
                    </div>
                  </td>
                  <td>
                    <select value={u.role} disabled={u.id === me.id} onChange={(e) => handleRole(u.id, e.target.value)}>
                      <option value="user">Пассажир</option>
                      <option value="driver">Водитель</option>
                      <option value="admin">Админ</option>
                    </select>
                  </td>
                  <td>{u.isBlocked ? <Badge tone="danger">Заблокирован</Badge> : <Badge tone="success">Активен</Badge>}</td>
                  <td className="nowrap actions-cell">
                    {u.id !== me.id && (
                      <>
                        <button className="icon-btn" onClick={() => handleBlock(u)} title={u.isBlocked ? 'Разблокировать' : 'Заблокировать'}>
                          {u.isBlocked ? <ShieldCheck size={17} /> : <Ban size={17} />}
                        </button>
                        <button className="icon-btn danger" onClick={() => handleDelete(u)} title="Удалить">
                          <Trash2 size={17} />
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
