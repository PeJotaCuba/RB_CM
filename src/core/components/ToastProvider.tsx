import React, { createContext, useCallback, useContext, useState } from 'react';
import { CheckCircle2, AlertTriangle, Info, X, Undo2 } from 'lucide-react';
import { cn } from '../utils/cn';

export type ToastVariant = 'success' | 'warning' | 'info' | 'error';

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant?: ToastVariant;
  actionLabel?: string;
  onAction?: () => void | Promise<void>;
  durationMs?: number;
}

interface ToastContextValue {
  showToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const duration = toast.durationMs ?? (toast.onAction ? 6000 : 4000);
    setToasts((prev) => [...prev.slice(-2), { ...toast, id }]);

    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, duration);
  }, []);

  return (
    <ToastContext.Provider value={{ showToast, dismissToast }}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-full max-w-sm flex-col gap-2 pl-4 sm:pl-0"
      >
        {toasts.map((toast) => {
          const variant = toast.variant ?? 'info';
          return (
            <div
              key={toast.id}
              className={cn(
                'pointer-events-auto flex items-start gap-3 rounded-2xl border p-3.5 shadow-[0_8px_24px_rgba(25,55,102,0.14)] transition-all',
                'bg-white text-[#1B3861] border-[#DCE4F0] dark:bg-slate-900 dark:text-slate-100 dark:border-slate-800'
              )}
            >
              <div className="mt-0.5 shrink-0">
                {variant === 'success' && (
                  <CheckCircle2 className="h-4 w-4 text-[#25589D] dark:text-blue-400" />
                )}
                {(variant === 'warning' || variant === 'error') && (
                  <AlertTriangle className="h-4 w-4 text-[#A33737] dark:text-red-400" />
                )}
                {variant === 'info' && (
                  <Info className="h-4 w-4 text-[#1E4178] dark:text-blue-300" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold leading-snug">{toast.title}</p>
                {toast.description && (
                  <p className="mt-0.5 text-xs text-[#5B708F] dark:text-slate-400 leading-relaxed">
                    {toast.description}
                  </p>
                )}
                {toast.actionLabel && toast.onAction && (
                  <button
                    type="button"
                    onClick={async () => {
                      await toast.onAction?.();
                      dismissToast(toast.id);
                    }}
                    className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-[#CBD7EA] bg-[#F4F7FC] px-2.5 py-1 text-xs font-semibold text-[#193766] hover:bg-[#E6EEF9] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 transition-colors"
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                    {toast.actionLabel}
                  </button>
                )}
              </div>
              <button
                type="button"
                aria-label="Cerrar notificación"
                onClick={() => dismissToast(toast.id)}
                className="shrink-0 rounded-md p-1 text-[#7E90AC] hover:text-[#1B3861] dark:hover:text-slate-200 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast debe usarse dentro de ToastProvider');
  }
  return ctx;
}
