import { getLocale, translate } from './i18n-core';

export function cn(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ');
}

/** BCP 47 tag for the active admin locale, used by every Intl formatter below. */
function intlLocale(): string {
  return getLocale() === 'zh' ? 'zh-CN' : 'en-US';
}

export function money(cents: number, currency = 'USD'): string {
  return new Intl.NumberFormat(intlLocale(), {
    style: 'currency',
    currency,
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format((cents || 0) / 100);
}

export function compactMoney(cents: number, currency = 'USD'): string {
  const value = (cents || 0) / 100;
  if (Math.abs(value) >= 1000) {
    return new Intl.NumberFormat(intlLocale(), {
      style: 'currency',
      currency,
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(value);
  }
  return money(cents, currency);
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(intlLocale(), {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(intlLocale(), {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function relativeTime(value: string | null | undefined): string {
  if (!value) return '—';
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return '—';
  const diff = Date.now() - time;
  const minutes = Math.round(diff / 60000);
  if (minutes < 1) return translate('just now');
  if (minutes < 60) return translate('{count}m ago', { count: minutes });
  const hours = Math.round(minutes / 60);
  if (hours < 24) return translate('{count}h ago', { count: hours });
  const days = Math.round(hours / 24);
  if (days < 30) return translate('{count}d ago', { count: days });
  return formatDate(value);
}

export function initials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function avatarTone(name: string): string {
  const palette = [
    'bg-brand-100 text-brand-700',
    'bg-indigo-100 text-indigo-700',
    'bg-amber-100 text-amber-700',
    'bg-rose-100 text-rose-700',
    'bg-sky-100 text-sky-700',
    'bg-violet-100 text-violet-700',
  ];
  let hash = 0;
  for (const char of name) hash = (hash + char.charCodeAt(0)) % palette.length;
  return palette[hash];
}

export type Tone = 'green' | 'amber' | 'red' | 'blue' | 'violet' | 'gray' | 'teal' | 'indigo';

const STATE_LABELS: Record<string, string> = {
  Draft: 'Draft',
  AddingItems: 'Adding items',
  ArrangingPayment: 'Awaiting payment',
  PaymentAuthorized: 'Payment authorized',
  PaymentSettled: 'Payment settled',
  PartiallyShipped: 'Partially shipped',
  Shipped: 'Shipped',
  PartiallyDelivered: 'Partially delivered',
  Delivered: 'Delivered',
  Cancelled: 'Cancelled',
};

export function stateLabel(state: string): string {
  return translate(STATE_LABELS[state] ?? state);
}

const PAYMENT_LABELS: Record<string, string> = {
  Pending: 'Pending',
  Authorized: 'Authorized',
  Settled: 'Settled',
  Declined: 'Declined',
  Cancelled: 'Cancelled',
};

export function paymentLabel(state: string | null | undefined): string {
  if (!state) return '—';
  return translate(PAYMENT_LABELS[state] ?? state);
}

const FULFILLMENT_LABELS: Record<string, string> = {
  Pending: 'Pending',
  PartiallyShipped: 'Partially shipped',
  Shipped: 'Shipped',
  Delivered: 'Delivered',
  Cancelled: 'Cancelled',
};

export function fulfillmentLabel(state: string | null | undefined): string {
  if (!state) return '—';
  return translate(FULFILLMENT_LABELS[state] ?? state);
}

/**
 * Order events are stored with an English message for audit purposes. The
 * timeline localizes them by event type and keeps any free-text note appended
 * after an em dash, so operator comments survive translation.
 */
const EVENT_LABELS: Record<string, string> = {
  'order.placed': 'Order placed',
  'order.payment-authorized': 'Payment authorized',
  'order.authorizePayment': 'Payment authorized',
  'order.payment-settled': 'Payment settled',
  'order.settlePayment': 'Payment settled',
  'order.fulfilled': 'Order handed to the carrier',
  'order.ship': 'Order handed to the carrier',
  'order.delivered': 'Order delivered to the customer',
  'order.deliver': 'Order delivered to the customer',
  'order.cancelled': 'Order cancelled',
  'order.cancel': 'Order cancelled',
};

export function eventLabel(type: string | null | undefined, message: string): string {
  const base = type ? EVENT_LABELS[type] : undefined;
  if (!base) return message;
  const separator = message.indexOf(' — ');
  const note = separator >= 0 ? message.slice(separator + 3) : null;
  const label = translate(base);
  return note ? `${label} — ${note}` : label;
}

export function eventAuthor(author: string | null | undefined): string {
  if (!author) return translate('System');
  if (author === 'System') return translate('System');
  if (author === 'Storefront') return translate('Storefront');
  return author;
}

export function stateTone(state: string): Tone {
  switch (state) {
    case 'Delivered':
      return 'green';
    case 'Shipped':
    case 'PartiallyDelivered':
      return 'violet';
    case 'PartiallyShipped':
      return 'indigo';
    case 'PaymentSettled':
      return 'teal';
    case 'PaymentAuthorized':
      return 'blue';
    case 'ArrangingPayment':
      return 'amber';
    case 'Cancelled':
      return 'gray';
    default:
      return 'gray';
  }
}

export function paymentTone(state: string): Tone {
  switch (state) {
    case 'Settled':
      return 'green';
    case 'Authorized':
      return 'blue';
    case 'Cancelled':
      return 'gray';
    case 'Declined':
      return 'red';
    default:
      return 'amber';
  }
}

export function fulfillmentTone(state: string): Tone {
  switch (state) {
    case 'Delivered':
      return 'green';
    case 'Shipped':
      return 'violet';
    case 'Cancelled':
      return 'gray';
    default:
      return 'amber';
  }
}

export const ORDER_STATE_SEQUENCE = [
  'ArrangingPayment',
  'PaymentAuthorized',
  'PaymentSettled',
  'Shipped',
  'Delivered',
];

export function truncate(value: string, length = 42): string {
  if (value.length <= length) return value;
  return `${value.slice(0, length - 1)}…`;
}
