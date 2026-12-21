'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { BrandMark, LanguageSwitcher } from '@/components/shell';
import { Icon } from '@/components/icons';
import { Button, Field, Input } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import type { AuthUser } from '@/lib/types';

const FEATURES = [
  {
    icon: 'box' as const,
    title: 'Catalog without friction',
    description: 'Products, variants, pricing and stock in one editable surface.',
  },
  {
    icon: 'cart' as const,
    title: 'Orders with a real pipeline',
    description: 'Authorize, settle, ship and deliver with an auditable event trail.',
  },
  {
    icon: 'activity' as const,
    title: 'Signals, not noise',
    description: 'Revenue, pipeline health and low-stock alerts on a single dashboard.',
  },
];

export default function LoginPage() {
  const router = useRouter();
  const { user, loading, refresh } = useAuth();
  const { t } = useI18n();
  const [email, setEmail] = useState('admin@arclight.dev');
  const [password, setPassword] = useState('admin1234');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && user) router.replace('/');
  }, [loading, user, router]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api<{ user: AuthUser }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      await refresh();
      router.replace('/');
    } catch (cause) {
      setError((cause as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="relative grid min-h-screen bg-canvas lg:grid-cols-[1.02fr_1fr]">
      <div className="absolute right-4 top-4 z-20">
        <LanguageSwitcher />
      </div>
      <div className="relative hidden flex-col justify-between overflow-hidden bg-[#062a27] px-12 py-10 lg:flex">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.16]"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(255,255,255,0.35) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.35) 1px, transparent 1px)',
            backgroundSize: '56px 56px',
            maskImage: 'radial-gradient(circle at 30% 10%, black, transparent 72%)',
          }}
        />
        <div
          className="pointer-events-none absolute -right-24 top-24 size-[420px] rounded-full opacity-40 blur-[110px]"
          style={{ background: 'radial-gradient(circle, #1da189 0%, transparent 70%)' }}
        />

        <div className="relative flex items-center gap-2.5">
          <BrandMark size={34} />
          <div>
            <p className="text-[15px] font-semibold leading-5 text-white">Arclight</p>
            <p className="text-[11px] leading-4 text-white/55">{t('Commerce operations')}</p>
          </div>
        </div>

        <div className="relative max-w-[460px]">
          <p className="mb-4 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-[10.5px] font-medium uppercase tracking-[0.12em] text-brand-200">
            <Icon name="sparkles" size={12} />
            {t('Independent build')}
          </p>
          <h1 className="text-[38px] font-semibold leading-[1.1] tracking-[-0.03em] text-white">
            {t('Run the store')}
            <br />
            {t('from one calm surface.')}
          </h1>
          <p className="mt-4 max-w-[400px] text-[13.5px] leading-6 text-white/60">
            {t('Arclight brings catalog, orders and customer history together — with the operational detail you need after the sale.')}
          </p>

          <div className="mt-9 space-y-4">
            {FEATURES.map((feature) => (
              <div key={feature.title} className="flex gap-3">
                <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.06] text-brand-300">
                  <Icon name={feature.icon} size={14} />
                </span>
                <div>
                  <p className="text-[12.5px] font-medium text-white/90">{t(feature.title)}</p>
                  <p className="mt-0.5 text-[11.5px] leading-5 text-white/45">{t(feature.description)}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <p className="relative max-w-[420px] text-[10.5px] leading-4 text-white/35">
          {t('An independent demonstration project. Not affiliated with, endorsed by, or containing code from Vendure GmbH.')}
        </p>
      </div>

      <div className="flex items-center justify-center px-5 py-12 sm:px-10">
        <div className="w-full max-w-[368px]">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <BrandMark size={32} />
            <span className="text-[15px] font-semibold text-ink">Arclight</span>
          </div>

          <h2 className="text-[24px] font-semibold tracking-[-0.02em] text-ink">{t('Sign in')}</h2>
          <p className="mt-1.5 text-[13px] text-muted">
            {t('Use your administrator account to open the workspace.')}
          </p>

          <form onSubmit={submit} className="mt-7 space-y-4">
            <Field label={t('Email address')} htmlFor="email">
              <Input
                id="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@company.com"
                required
              />
            </Field>

            <Field label={t('Password')} htmlFor="password">
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="••••••••"
                  className="pr-9"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-faint transition hover:text-ink-soft"
                  aria-label={showPassword ? t('Hide password') : t('Show password')}
                >
                  <Icon name={showPassword ? 'eyeOff' : 'eye'} size={15} />
                </button>
              </div>
            </Field>

            {error ? (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-[12px] leading-5 text-rose-700">
                <Icon name="alert" size={14} className="mt-0.5 shrink-0" />
                {error}
              </div>
            ) : null}

            <Button type="submit" variant="primary" size="lg" className="w-full" loading={busy}>
              {busy ? t('Signing in…') : t('Sign in')}
            </Button>
          </form>

          <div className="mt-5 rounded-xl border border-line bg-surface p-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[11.5px] font-medium text-ink-soft">{t('Demo workspace')}</p>
                <p className="mt-0.5 font-mono text-[10.5px] text-muted">admin@arclight.dev · admin1234</p>
              </div>
              <Button
                size="sm"
                variant="subtle"
                onClick={() => {
                  setEmail('admin@arclight.dev');
                  setPassword('admin1234');
                  setError(null);
                }}
              >
                {t('Fill')}
              </Button>
            </div>
          </div>

          <p className="mt-6 flex items-center justify-center gap-1.5 text-[10.5px] text-faint">
            <Icon name="lock" size={11} />
            {t('Session-based sign in · rate limited')}
          </p>
        </div>
      </div>
    </div>
  );
}
