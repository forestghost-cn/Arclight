'use client';

import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { Icon } from '@/components/icons';
import { cn } from '@/lib/format';
import { useI18n } from '@/lib/i18n';

type ToastTone = 'success' | 'error' | 'info';

interface ToastItem {
  id: number;
  title: string;
  description?: string;
  tone: ToastTone;
}

interface ToastContextValue {
  toast: (title: string, tone?: ToastTone, description?: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

let counter = 0;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const { t } = useI18n();

  const dismiss = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    (title: string, tone: ToastTone = 'success', description?: string) => {
      counter += 1;
      const id = counter;
      setItems((current) => [...current, { id, title, tone, description }]);
      setTimeout(() => dismiss(id), 4200);
    },
    [dismiss],
  );

  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-5 right-5 z-[120] flex w-[360px] max-w-[calc(100vw-2.5rem)] flex-col gap-2">
        {items.map((item) => (
          <div
            key={item.id}
            className="pointer-events-auto flex animate-slide-up items-start gap-3 rounded-xl border border-line bg-surface p-3.5 shadow-pop"
          >
            <span
              className={cn(
                'mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full',
                item.tone === 'success' && 'bg-brand-50 text-brand-600',
                item.tone === 'error' && 'bg-rose-50 text-rose-600',
                item.tone === 'info' && 'bg-sky-50 text-sky-600',
              )}
            >
              <Icon
                name={item.tone === 'success' ? 'check' : item.tone === 'error' ? 'alert' : 'info'}
                size={15}
              />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-medium leading-5 text-ink">{item.title}</p>
              {item.description ? (
                <p className="mt-0.5 text-xs leading-5 text-muted">{item.description}</p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => dismiss(item.id)}
              className="rounded-md p-1 text-faint transition hover:bg-canvas hover:text-ink-soft"
              aria-label={t('Dismiss notification')}
            >
              <Icon name="x" size={14} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used inside ToastProvider');
  return context;
}
