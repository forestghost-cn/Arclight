'use client';

import { useCallback, useEffect, useSyncExternalStore } from 'react';
import {
  getLocale,
  readStoredLocale,
  setLocale,
  subscribeLocale,
  translate,
  type Locale,
} from './i18n-core';

export type { Locale };

export type Translate = (key: string, vars?: Record<string, string | number>) => string;

/** Restores the persisted locale after hydration and keeps <html lang> in sync. */
export function I18nProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const stored = readStoredLocale();
    if (stored !== getLocale()) setLocale(stored);
    document.documentElement.lang = getLocale() === 'zh' ? 'zh-CN' : 'en';
  }, []);

  return <>{children}</>;
}

export function useLocale(): Locale {
  return useSyncExternalStore(subscribeLocale, getLocale, () => 'en' as Locale);
}

export function useI18n(): { t: Translate; locale: Locale; setLocale: (next: Locale) => void } {
  const locale = useLocale();
  const t = useCallback<Translate>((key, vars) => translate(key, vars, locale), [locale]);
  return { t, locale, setLocale };
}
