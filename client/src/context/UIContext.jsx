import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CircleCheck, CircleAlert, Info, X, Bell } from 'lucide-react';

// Глобальные «системные» элементы интерфейса: всплывающие уведомления (toast)
// и диалог подтверждения вместо стандартных alert() / confirm().
const UIContext = createContext(null);

const ICONS = { success: CircleCheck, error: CircleAlert, info: Info, notify: Bell };

export function UIProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [dialog, setDialog] = useState(null);
  const idRef = useRef(0);

  const dismiss = useCallback((id) => setToasts((list) => list.filter((t) => t.id !== id)), []);

  // toast('Сохранено') · toast('Ошибка', { type: 'error', description: '...', link: '/trips/1' })
  const toast = useCallback(
    (title, { type = 'success', description, link, duration = 4000, presence } = {}) => {
      const id = ++idRef.current;
      setToasts((list) => [...list.slice(-3), { id, title, type, description, link, presence }]);
      setTimeout(() => dismiss(id), duration);
    },
    [dismiss]
  );

  // const ok = await confirm({ title: 'Удалить?', text: '...', confirmText: 'Удалить', danger: true })
  const confirm = useCallback(
    (options) =>
      new Promise((resolve) => {
        setDialog({ ...options, resolve });
      }),
    []
  );

  const closeDialog = (result) => {
    dialog?.resolve(result);
    setDialog(null);
  };

  const value = useMemo(() => ({ toast, confirm }), [toast, confirm]);

  return (
    <UIContext.Provider value={value}>
      {children}

      <div className="toaster" aria-live="polite">
        {toasts.map((t) => {
          const Icon = ICONS[t.type] || Info;
          const body = (
            <>
              {t.presence ? <span className={`presence-dot ${t.presence}`} /> : <Icon size={18} className="toast-icon" />}
              <div className="toast-text">
                <strong>{t.title}</strong>
                {t.description && <span>{t.description}</span>}
              </div>
            </>
          );
          return (
            <div key={t.id} className={`toast toast-${t.type}`} role="status">
              {t.link ? (
                <Link to={t.link} className="toast-body" onClick={() => dismiss(t.id)}>{body}</Link>
              ) : (
                <div className="toast-body">{body}</div>
              )}
              <button className="icon-btn icon-btn-sm" onClick={() => dismiss(t.id)} aria-label="Закрыть">
                <X size={14} />
              </button>
            </div>
          );
        })}
      </div>

      {dialog && (
        <div className="modal-backdrop" onClick={() => closeDialog(false)}>
          <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3>{dialog.title}</h3>
            {dialog.text && <p className="muted">{dialog.text}</p>}
            <div className="modal-actions">
              <button className="btn btn-secondary" onClick={() => closeDialog(false)}>
                {dialog.cancelText || 'Отмена'}
              </button>
              <button className={`btn ${dialog.danger ? 'btn-danger' : 'btn-primary'}`} onClick={() => closeDialog(true)} autoFocus>
                {dialog.confirmText || 'Подтвердить'}
              </button>
            </div>
          </div>
        </div>
      )}
    </UIContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export const useUI = () => useContext(UIContext);
