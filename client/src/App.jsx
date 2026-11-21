import { BrowserRouter, Routes, Route, Link, Navigate } from 'react-router-dom';
import { WifiOff, Compass } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { UIProvider } from './context/UIContext';
import { RealtimeProvider, useRealtime } from './context/RealtimeContext';
import Header from './components/Header';
import TripList from './components/TripList';
import Login from './components/Login';
import Register from './components/Register';
import MyBookings from './components/MyBookings';
import TripDetails from './pages/TripDetails';
import DriverTrips from './pages/DriverTrips';
import Profile from './pages/Profile';
import DriverProfile from './pages/DriverProfile';
import AdminPanel from './pages/AdminPanel';
import Chats from './pages/Chats';
import { EmptyState } from './components/ui';
import './App.css';

// Защищённый маршрут: пускает только авторизованных (и, если указано, с нужной ролью)
function Protected({ roles, children }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
}

// Плашка «нет соединения» — Socket.IO сам переподключится
function ConnectionBanner() {
  const { connected, everConnected } = useRealtime();
  if (connected || !everConnected) return null;
  return (
    <div className="conn-banner" role="status">
      <WifiOff size={16} /> Соединение потеряно. Переподключаемся…
    </div>
  );
}

function Shell() {
  return (
    <>
      <Header />
      <ConnectionBanner />
      <main className="container main">
        <Routes>
          <Route path="/" element={<TripList />} />
          <Route path="/trips/:id" element={<TripDetails />} />
          <Route path="/users/:id" element={<DriverProfile />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/my-bookings" element={<Protected roles={['user', 'driver']}><MyBookings /></Protected>} />
          <Route path="/chats" element={<Protected><Chats /></Protected>} />
          <Route path="/driver" element={<Protected roles={['driver']}><DriverTrips /></Protected>} />
          <Route path="/profile" element={<Protected><Profile /></Protected>} />
          <Route path="/admin" element={<Protected roles={['admin']}><AdminPanel /></Protected>} />
          <Route
            path="*"
            element={
              <EmptyState
                icon={Compass}
                title="Страница не найдена"
                text="Возможно, ссылка устарела."
                action={<Link to="/" className="btn btn-primary">На главную</Link>}
              />
            }
          />
        </Routes>
      </main>
      <footer className="footer container">
        <span>© {new Date().getFullYear()} Попутчик</span>
        <span className="muted">Совместные поездки по Беларуси и не только</span>
      </footer>
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <UIProvider>
          <RealtimeProvider>
            <Shell />
          </RealtimeProvider>
        </UIProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
