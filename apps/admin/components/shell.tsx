'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Icon, type IconName } from './icons';
import { Avatar, IconButton } from './ui';
import { useAuth } from '@/lib/auth';
import { api, getActiveChannel, setActiveChannel } from '@/lib/api';
import { cn } from '@/lib/format';
import { useI18n, type Locale } from '@/lib/i18n';
import type { Channel, PluginNavigation } from '@/lib/types';

export function BrandMark({ size = 30 }: { size?: number }) {
  return (
    <span
      className="inline-flex items-center justify-center rounded-[9px] bg-gradient-to-br from-brand-400 via-brand-600 to-brand-900 shadow-[0_2px_6px_rgba(6,42,39,0.35)]"
      style={{ width: size, height: size }}
    >
      <svg width={size * 0.66} height={size * 0.66} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M5 19 12 4l7 15" stroke="white" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M8.3 14.6h7.4" stroke="white" strokeWidth="2.1" strokeLinecap="round" opacity="0.72" />
      </svg>
    </span>
  );
}

const NAV_SECTIONS: Array<{
  label: string;
  items: Array<{ href: string; label: string; icon: IconName; tab?: string }>;
}> = [
  {
    label: 'Overview',
    items: [{ href: '/', label: 'Dashboard', icon: 'dashboard' }],
  },
  {
    label: 'Catalog',
    items: [
      { href: '/products/', label: 'Products', icon: 'box' },
      { href: '/facets/', label: 'Facets', icon: 'tag' },
      { href: '/collections/', label: 'Collections', icon: 'folder' },
      { href: '/assets/', label: 'Assets', icon: 'image' },
    ],
  },
  {
    label: 'Sales',
    items: [{ href: '/orders/', label: 'Orders', icon: 'cart' }],
  },
  {
    label: 'Marketing',
    items: [{ href: '/promotions/', label: 'Promotions', icon: 'sparkles' }],
  },
  {
    label: 'Customers',
    items: [
      { href: '/customers/', label: 'Customers', icon: 'users' },
      { href: '/customer-groups/', label: 'Customer groups', icon: 'grid' },
    ],
  },
  {
    label: 'Configuration',
    items: [
      { href: '/shipping/', label: 'Shipping methods', icon: 'truck' },
      { href: '/payments/', label: 'Payment methods', icon: 'card' },
      { href: '/taxes/', label: 'Taxes', icon: 'sliders' },
      { href: '/plugins/', label: 'Plugins', icon: 'puzzle' },
      { href: '/settings/?tab=api-keys', label: 'API keys', icon: 'lock', tab: 'api-keys' },
      {
        href: '/settings/?tab=custom-fields',
        label: 'Custom fields',
        icon: 'sliders',
        tab: 'custom-fields',
      },
      { href: '/settings/?tab=global', label: 'Global settings', icon: 'settings', tab: 'global' },
      { href: '/settings/?tab=administrators', label: 'Administrators', icon: 'shield', tab: 'administrators' },
      { href: '/settings/?tab=channels', label: 'Channels', icon: 'layers', tab: 'channels' },
      { href: '/settings/?tab=roles', label: 'Roles', icon: 'user', tab: 'roles' },
      { href: '/settings/?tab=system', label: 'System', icon: 'server', tab: 'system' },
    ],
  },
];

const PAGE_TITLES: Record<string, string> = {
  '/': 'Dashboard',
  '/products': 'Products',
  '/facets': 'Facets',
  '/collections': 'Collections',
  '/assets': 'Assets',
  '/orders': 'Orders',
  '/notifications': 'Notifications',
  '/promotions': 'Promotions',
  '/customers': 'Customers',
  '/customer-groups': 'Customer groups',
  '/shipping': 'Shipping methods',
  '/payments': 'Payment methods',
  '/taxes': 'Taxes',
  '/plugins': 'Plugins',
  '/settings': 'Settings',
};

const ROLE_LABELS: Record<string, string> = {
  superadmin: 'Superadmin',
  admin: 'Administrator',
  viewer: 'Viewer',
};

function normalizePath(pathname: string): string {
  if (pathname.length > 1 && pathname.endsWith('/')) return pathname.slice(0, -1);
  return pathname;
}

function SidebarNav({
  onNavigate,
  pluginSections,
}: {
  onNavigate?: () => void;
  pluginSections: Array<{
    label: string;
    items: Array<{ href: string; label: string; icon: IconName }>;
  }>;
}) {
  const pathname = normalizePath(usePathname());
  const searchParams = useSearchParams();
  const activeTab = searchParams.get('tab') ?? 'administrators';
  const { t } = useI18n();

  const sections: Array<{
    label: string;
    items: Array<{ href: string; label: string; icon: IconName; tab?: string }>;
  }> = [...NAV_SECTIONS, ...pluginSections];

  return (
    <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
      {sections.map((section) => (
        <div key={section.label}>
          <p className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.09em] text-faint">
            {t(section.label)}
          </p>
          <div className="space-y-0.5">
            {section.items.map((item) => {
              const itemPath = normalizePath(item.href.split('?')[0]);
              const isActive =
                pathname === itemPath && (item.tab ? item.tab === activeTab : true);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onNavigate}
                  className={cn(
                    'group flex h-[34px] items-center gap-2.5 rounded-lg px-2.5 text-[13px] transition',
                    isActive
                      ? 'bg-brand-50 font-medium text-brand-800'
                      : 'text-ink-soft hover:bg-canvas hover:text-ink',
                  )}
                >
                  <Icon
                    name={item.icon}
                    size={16}
                    className={cn(isActive ? 'text-brand-600' : 'text-faint group-hover:text-muted')}
                  />
                  {t(item.label)}
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}

function UserMenu() {
  const { user, logout } = useAuth();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  if (!user) return null;

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="flex items-center gap-2 rounded-lg p-1 pr-1.5 transition hover:bg-canvas"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <Avatar name={user.name} size={28} />
        <span className="hidden text-left sm:block">
          <span className="block text-[12.5px] font-medium leading-4 text-ink">{user.name}</span>
          <span className="block text-[10.5px] leading-4 text-muted">{t(ROLE_LABELS[user.role] ?? user.role)}</span>
        </span>
        <Icon name="chevronDown" size={13} className="text-faint" />
      </button>
      {open ? (
        <div
          role="menu"
          className="absolute right-0 top-[calc(100%+6px)] z-50 w-56 animate-slide-up overflow-hidden rounded-xl border border-line bg-white py-1 shadow-pop"
        >
          <div className="border-b border-line px-3 py-2.5">
            <p className="truncate text-[12.5px] font-medium text-ink">{user.email}</p>
            <p className="mt-0.5 text-[11px] text-muted">
              {t('{role} account', { role: t(ROLE_LABELS[user.role] ?? user.role) })}
            </p>
          </div>
          <Link
            href="/settings/?tab=system"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 px-3 py-2 text-[12.5px] text-ink-soft hover:bg-canvas"
          >
            <Icon name="settings" size={15} className="text-muted" />
            {t('Workspace settings')}
          </Link>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              void logout();
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12.5px] text-rose-600 hover:bg-rose-50"
          >
            <Icon name="logout" size={15} />
            {t('Sign out')}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function GlobalSearch() {
  const router = useRouter();
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const trimmed = query.trim();
        router.push(trimmed ? `/products/?search=${encodeURIComponent(trimmed)}` : '/products/');
      }}
      className="relative hidden md:block"
    >
      <Icon name="search" size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
      <input
        ref={inputRef}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={t('Search products, SKUs…')}
        aria-label={t('Search products and SKUs')}
        className="h-8 w-[230px] rounded-lg border border-line bg-canvas/70 pl-8 pr-10 text-[12.5px] text-ink placeholder:text-faint focus:border-brand-300 focus:bg-white focus:outline-none focus:ring-[3px] focus:ring-brand-500/12"
      />
      <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border border-line bg-white px-1 py-0.5 text-[9.5px] text-muted">
        ⌘K
      </kbd>
    </form>
  );
}

const LANGUAGE_OPTIONS: Array<{ id: Locale; label: string; short: string }> = [
  { id: 'en', label: 'English', short: 'EN' },
  { id: 'zh', label: '中文', short: '中' },
];

export function LanguageSwitcher() {
  const { t, locale, setLocale } = useI18n();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-muted transition hover:bg-canvas hover:text-ink"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('Change language')}
        title={t('Change language')}
      >
        <Icon name="globe" size={15} />
        <span className="text-[11px] font-semibold uppercase tracking-[0.04em]">
          {locale === 'zh' ? '中' : 'EN'}
        </span>
        <Icon name="chevronDown" size={11} className="text-faint" />
      </button>
      {open ? (
        <div
          role="menu"
          className="absolute right-0 top-[calc(100%+6px)] z-50 w-40 animate-slide-up overflow-hidden rounded-xl border border-line bg-white py-1 shadow-pop"
        >
          {LANGUAGE_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              role="menuitemradio"
              aria-checked={locale === option.id}
              onClick={() => {
                setLocale(option.id);
                setOpen(false);
              }}
              className={cn(
                'flex w-full items-center justify-between px-3 py-2 text-left text-[12.5px] transition hover:bg-canvas',
                locale === option.id ? 'font-medium text-ink' : 'text-ink-soft',
              )}
            >
              <span>
                {t(option.label)}
                <span className="ml-1.5 text-[10.5px] uppercase text-faint">{option.short}</span>
              </span>
              {locale === option.id ? <Icon name="check" size={13} className="text-brand-600" /> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function ChannelSwitcher() {
  const { t } = useI18n();
  const { user } = useAuth();
  const [channels, setChannels] = useState<Channel[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!user) return;
    setSelected(getActiveChannel());
    api<{ items: Channel[] }>('/channels')
      .then((result) => setChannels(result.items))
      .catch(() => setChannels([]));
  }, [user]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const active =
    channels.find((channel) => channel.code === selected) ??
    channels.find((channel) => channel.isDefault) ??
    channels[0] ??
    null;

  function choose(channel: Channel) {
    setActiveChannel(channel.code);
    setOpen(false);
    // Reload so every page refetches its data under the new channel scope.
    window.location.reload();
  }

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex w-full items-center gap-2.5 rounded-lg border border-line bg-elevated px-2.5 py-2 text-left transition hover:border-brand-200 hover:bg-brand-50/40"
      >
        <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-brand-600/10 text-brand-700">
          <Icon name="globe" size={14} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[12px] font-medium leading-4 text-ink">
            {active?.name ?? t('Default Channel')}
          </span>
          <span className="block truncate text-[10.5px] leading-4 text-muted">
            {active ? `${active.currency} · ${active.defaultLanguage.toUpperCase()}` : '—'}
          </span>
        </span>
        <Icon name="chevronDown" size={13} className="shrink-0 text-faint" />
      </button>
      {open ? (
        <div
          role="menu"
          className="absolute left-0 right-0 top-[calc(100%+6px)] z-50 animate-slide-up overflow-hidden rounded-xl border border-line bg-white py-1 shadow-pop"
        >
          {channels.map((channel) => (
            <button
              key={channel.id}
              type="button"
              role="menuitemradio"
              aria-checked={active?.id === channel.id}
              onClick={() => choose(channel)}
              className={cn(
                'flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[12.5px] transition hover:bg-canvas',
                active?.id === channel.id ? 'font-medium text-ink' : 'text-ink-soft',
              )}
            >
              <span className="min-w-0">
                <span className="block truncate">{channel.name}</span>
                <span className="block text-[10.5px] text-faint">
                  {channel.code} · {channel.currency}
                </span>
              </span>
              {active?.id === channel.id ? <Icon name="check" size={13} className="text-brand-600" /> : null}
            </button>
          ))}
          {channels.length === 0 ? (
            <p className="px-3 py-2 text-[12px] text-muted">{t('No channels yet')}</p>
          ) : null}
          <div className="my-1 h-px bg-line" />
          <Link
            href="/settings/?tab=channels"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 px-3 py-2 text-[12px] text-muted hover:bg-canvas hover:text-ink"
          >
            <Icon name="settings" size={14} />
            {t('Manage channels')}
          </Link>
        </div>
      ) : null}
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, loading, logout } = useAuth();
  const { t } = useI18n();
  const pathname = normalizePath(usePathname());
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pluginSections, setPluginSections] = useState<
    Array<{ label: string; items: Array<{ href: string; label: string; icon: IconName }> }>
  >([]);

  useEffect(() => {
    if (!user) return;
    // Navigation contributed by installed plugins is fetched instead of being
    // hardcoded here, so a new plugin never has to edit the shell.
    api<PluginNavigation>('/plugins/navigation')
      .then((result) =>
        setPluginSections(
          result.sections.map((section) => ({
            label: section.label,
            items: section.items.map((item) => ({
              href: item.href,
              label: item.label,
              icon: item.icon as IconName,
            })),
          })),
        ),
      )
      .catch(() => setPluginSections([]));
  }, [user]);

  useEffect(() => {
    if (!loading && !user) router.replace('/login/');
  }, [loading, user, router]);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas">
        <div className="flex flex-col items-center gap-3">
          <BrandMark size={38} />
          <div className="flex items-center gap-2 text-[12.5px] text-muted">
            <span className="size-3 animate-spin rounded-full border-[1.7px] border-brand-600 border-t-transparent" />
            {t('Loading workspace…')}
          </div>
        </div>
      </div>
    );
  }

  if (!user) return null;

  const title = t(PAGE_TITLES[pathname] ?? 'Workspace');

  const sidebarContent = (
    <>
      <div className="flex h-16 shrink-0 items-center gap-2.5 border-b border-line px-4">
        <BrandMark size={30} />
        <div className="min-w-0">
          <p className="truncate text-[13.5px] font-semibold leading-4 tracking-[-0.01em] text-ink">Arclight</p>
          <p className="text-[10.5px] leading-4 text-muted">{t('Commerce operations')}</p>
        </div>
      </div>

      <div className="px-3 pt-3">
        <ChannelSwitcher />
      </div>

      <Suspense fallback={<div className="flex-1" />}>
        <SidebarNav
          onNavigate={() => setMobileOpen(false)}
          pluginSections={pluginSections}
        />
      </Suspense>

      <div className="mt-auto shrink-0 border-t border-line p-3">
        <Link
          href="/settings/?tab=system"
          className="mb-2 flex items-center gap-2 rounded-lg px-1.5 py-1.5 text-[11.5px] text-muted transition hover:bg-canvas"
        >
          <span className="relative flex size-2">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-60" />
            <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
          </span>
          {t('All systems operational')}
          <Icon name="arrowUpRight" size={12} className="ml-auto text-faint" />
        </Link>
        <div className="flex items-center gap-2 rounded-lg px-1.5 py-1.5">
          <Avatar name={user.name} size={28} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[12px] font-medium leading-4 text-ink">{user.name}</p>
            <p className="text-[10.5px] leading-4 text-muted">{t(ROLE_LABELS[user.role] ?? user.role)}</p>
          </div>
          <IconButton icon="logout" label={t('Sign out')} onClick={() => void logout()} className="size-7" />
        </div>
      </div>
    </>
  );

  return (
    <div className="min-h-screen bg-canvas">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col border-r border-line bg-surface lg:flex">
        {sidebarContent}
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-ink/30 backdrop-blur-[2px]" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-[268px] animate-fade-in flex-col border-r border-line bg-surface">
            {sidebarContent}
          </aside>
        </div>
      ) : null}

      <div className="lg:pl-[248px]">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-line bg-surface/85 px-4 backdrop-blur-md sm:px-6">
          <IconButton
            icon="menu"
            label={t('Open navigation')}
            className="lg:hidden"
            onClick={() => setMobileOpen(true)}
          />
          <div className="flex min-w-0 items-center gap-2 text-[12.5px]">
            <span className="hidden text-muted sm:inline">Arclight</span>
            <Icon name="chevronRight" size={12} className="hidden text-faint sm:inline" />
            <span className="truncate font-medium text-ink">{title}</span>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <GlobalSearch />
            <LanguageSwitcher />
            <IconButton icon="bell" label={t('Notifications')} className="relative">
              <span className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-rose-500 ring-2 ring-white" />
            </IconButton>
            <span className="hidden h-6 w-px bg-line sm:block" />
            <UserMenu />
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
