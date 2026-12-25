import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

export interface ToastAction {
  label: string;
  run: () => void;
}

export interface ToastItem {
  id: number;
  kind: 'success' | 'error' | 'info';
  message: string;
  action?: ToastAction;
}

/** Stable across renders, so pages may list it as an effect dependency without refetching after every toast. */
interface ToastContextValue {
  success: (message: string, action?: ToastAction) => void;
  error: (message: string) => void;
  info: (message: string, action?: ToastAction) => void;
  dismiss: (id: number) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);
let nextId = 1;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const push = useCallback(
    (kind: ToastItem['kind'], message: string, action?: ToastAction) => {
      const id = nextId++;
      // The same message already on screen is not shown twice.
      setToasts((prev) =>
        prev.some((t) => t.kind === kind && t.message === message) ? prev : [...prev, { id, kind, message, action }],
      );
      setTimeout(() => dismiss(id), 4500);
    },
    [dismiss],
  );

  const value = useMemo<ToastContextValue>(
    () => ({
      success: (m, a) => push('success', m, a),
      error: (m) => push('error', m),
      info: (m, a) => push('info', m, a),
      dismiss,
    }),
    [push, dismiss],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="no-print" style={{ position: 'fixed', right: 16, bottom: 16, zIndex: 300, display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 360 }}>
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`alert ${t.kind === 'error' ? 'error' : t.kind === 'info' ? 'info' : 'success'}`}
            style={{ boxShadow: 'var(--shadow-lg)', alignItems: 'center' }}
          >
            <i className={`fas ${t.kind === 'error' ? 'fa-circle-exclamation' : t.kind === 'info' ? 'fa-circle-info' : 'fa-circle-check'}`} />
            <span className="grow">{t.message}</span>
            {t.action && (
              <button
                type="button"
                className="link-btn"
                onClick={() => {
                  t.action?.run();
                  dismiss(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
            <button type="button" className="link-btn" onClick={() => dismiss(t.id)} aria-label="Dismiss">
              <i className="fas fa-xmark" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
