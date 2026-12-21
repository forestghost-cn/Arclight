'use client';

import { useState } from 'react';
import { AppShell } from '@/components/shell';
import {
  Badge,
  Button,
  Card,
  Drawer,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  Input,
  Modal,
  PageHeader,
  SectionHeading,
  Select,
  Switch,
  Table,
  TableSkeleton,
  Td,
  Textarea,
  Th,
} from '@/components/ui';
import { Icon } from '@/components/icons';
import { api, useApi } from '@/lib/api';
import { useToast } from '@/lib/toast';
import { cn, formatDateTime, formatDate, money, relativeTime } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import type { CnPaymentIntent, CnPaymentProvider, PaymentMethod } from '@/lib/types';

const HANDLERS: Array<{ value: PaymentMethod['handler']; label: string }> = [
  { value: 'stripe', label: 'Stripe' },
  { value: 'paypal', label: 'PayPal' },
  { value: 'cod', label: 'Cash on delivery' },
  { value: 'bank-transfer', label: 'Bank transfer' },
  { value: 'alipay', label: 'Alipay' },
  { value: 'wechat-pay', label: 'WeChat Pay' },
];

const HANDLER_LABEL: Record<PaymentMethod['handler'], string> = {
  stripe: 'Stripe',
  paypal: 'PayPal',
  cod: 'Cash on delivery',
  'bank-transfer': 'Bank transfer',
  alipay: 'Alipay',
  'wechat-pay': 'WeChat Pay',
};

const CN_HANDLERS: PaymentMethod['handler'][] = ['alipay', 'wechat-pay'];

function isCnHandler(handler: PaymentMethod['handler']): boolean {
  return CN_HANDLERS.includes(handler);
}

function BrandTile({ provider, size = 36 }: { provider: 'alipay' | 'wechat-pay'; size?: number }) {
  const alipay = provider === 'alipay';
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-[10px] font-semibold text-white shadow-[0_1px_3px_rgba(9,30,66,0.22)]',
        alipay ? 'bg-[#1677FF]' : 'bg-[#07C160]',
      )}
      style={{ width: size, height: size, fontSize: size * 0.44 }}
      aria-hidden="true"
    >
      {alipay ? '支' : '微'}
    </span>
  );
}

function maskCredential(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 8) return trimmed;
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

export default function PaymentsPage() {
  const { toast } = useToast();
  const { t } = useI18n();
  const { data, loading, error, refetch } = useApi<{
    items: PaymentMethod[];
    counts: { total: number; enabled: number; test: number };
  }>('/payment-methods');
  const cn = useApi<{ items: CnPaymentProvider[] }>('/cn-payments/providers');
  const intents = useApi<{ items: CnPaymentIntent[] }>('/cn-payments/intents?limit=6');

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<PaymentMethod | null>(null);
  const [deleting, setDeleting] = useState<PaymentMethod | null>(null);
  const [toggling, setToggling] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [handler, setHandler] = useState<PaymentMethod['handler']>('stripe');
  const [testMode, setTestMode] = useState(true);
  const [enabled, setEnabled] = useState(true);

  const [configuring, setConfiguring] = useState<CnPaymentProvider | null>(null);
  const [appId, setAppId] = useState('');
  const [merchantId, setMerchantId] = useState('');
  const [notifyUrl, setNotifyUrl] = useState('');
  const [sandbox, setSandbox] = useState(true);
  const [providerEnabled, setProviderEnabled] = useState(true);
  const [providerBusy, setProviderBusy] = useState(false);
  const [providerError, setProviderError] = useState<string | null>(null);

  const [intentFor, setIntentFor] = useState<CnPaymentProvider | null>(null);
  const [amount, setAmount] = useState('99.00');
  const [orderCode, setOrderCode] = useState('');
  const [intentBusy, setIntentBusy] = useState(false);
  const [intentError, setIntentError] = useState<string | null>(null);
  const [activeIntent, setActiveIntent] = useState<CnPaymentIntent | null>(null);

  function openCreate() {
    setEditing(null);
    setName('');
    setCode('');
    setDescription('');
    setHandler('stripe');
    setTestMode(true);
    setEnabled(true);
    setFormError(null);
    setOpen(true);
  }

  function openEdit(method: PaymentMethod) {
    setEditing(method);
    setName(method.name);
    setCode(method.code);
    setDescription(method.description);
    setHandler(method.handler);
    setTestMode(method.testMode);
    setEnabled(method.enabled);
    setFormError(null);
    setOpen(true);
  }

  async function submit() {
    if (!name.trim()) {
      setFormError(t('A method name is required'));
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      const payload = {
        name: name.trim(),
        code: code.trim() || undefined,
        description,
        handler,
        testMode,
        enabled,
      };
      if (editing) {
        await api(`/payment-methods/${editing.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        toast(t('Payment method updated'), 'success', name);
      } else {
        await api('/payment-methods', { method: 'POST', body: JSON.stringify(payload) });
        toast(t('Payment method created'), 'success', name);
      }
      setOpen(false);
      refetch();
      cn.refetch();
    } catch (cause) {
      setFormError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function toggle(method: PaymentMethod) {
    setToggling(method.id);
    try {
      await api(`/payment-methods/${method.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled: !method.enabled }),
      });
      toast(
        method.enabled ? t('Payment method disabled') : t('Payment method enabled'),
        'success',
        method.name,
      );
      refetch();
      cn.refetch();
    } catch (cause) {
      toast(t('Could not update payment method'), 'error', (cause as Error).message);
    } finally {
      setToggling(null);
    }
  }

  async function remove() {
    if (!deleting) return;
    setBusy(true);
    try {
      await api(`/payment-methods/${deleting.id}`, { method: 'DELETE' });
      toast(t('Payment method deleted'), 'success', deleting.name);
      setDeleting(null);
      refetch();
      cn.refetch();
    } catch (cause) {
      toast(t('Could not delete payment method'), 'error', (cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function openProvider(provider: CnPaymentProvider) {
    setConfiguring(provider);
    setAppId(provider.appId);
    setMerchantId(provider.merchantId);
    setNotifyUrl(provider.notifyUrl);
    setSandbox(provider.sandbox);
    setProviderEnabled(provider.enabled);
    setProviderError(null);
  }

  async function saveProvider() {
    if (!configuring) return;
    setProviderBusy(true);
    setProviderError(null);
    try {
      await api(`/cn-payments/providers/${configuring.provider}`, {
        method: 'PATCH',
        body: JSON.stringify({
          appId: appId.trim(),
          merchantId: merchantId.trim(),
          notifyUrl: notifyUrl.trim(),
          sandbox,
          enabled: providerEnabled,
        }),
      });
      toast(t('Provider updated'), 'success', t(configuring.displayName));
      setConfiguring(null);
      cn.refetch();
      refetch();
    } catch (cause) {
      setProviderError((cause as Error).message);
    } finally {
      setProviderBusy(false);
    }
  }

  function openIntent(provider: CnPaymentProvider) {
    setIntentFor(provider);
    setActiveIntent(null);
    setOrderCode('');
    setAmount('99.00');
    setIntentError(null);
  }

  async function createIntent() {
    if (!intentFor) return;
    const parsed = Number(amount);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setIntentError(t('Enter an amount greater than zero'));
      return;
    }
    setIntentBusy(true);
    setIntentError(null);
    try {
      const created = await api<CnPaymentIntent>('/cn-payments/intents', {
        method: 'POST',
        body: JSON.stringify({
          provider: intentFor.provider,
          amountCents: Math.round(parsed * 100),
          orderCode: orderCode.trim() || undefined,
        }),
      });
      setActiveIntent(created);
      toast(t('Sandbox payment created'), 'success', money(created.amountCents, 'CNY'));
      intents.refetch();
    } catch (cause) {
      setIntentError((cause as Error).message);
    } finally {
      setIntentBusy(false);
    }
  }

  async function markPaid(intent: CnPaymentIntent) {
    try {
      const updated = await api<CnPaymentIntent>(`/cn-payments/intents/${intent.id}/simulate`, {
        method: 'POST',
      });
      if (activeIntent?.id === intent.id) setActiveIntent(updated);
      toast(t('Payment marked as paid'), 'success', intent.orderCode ?? `#${intent.id}`);
      intents.refetch();
    } catch (cause) {
      toast(t('Could not mark the payment as paid'), 'error', (cause as Error).message);
    }
  }

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast(t('Copied to clipboard'), 'success');
    } catch {
      toast(t('Copy failed'), 'error');
    }
  }

  const items = data?.items ?? [];
  const counts = data?.counts;
  const providers = cn.data?.items ?? [];
  const recentIntents = intents.data?.items ?? [];
  const cnMethodCount = items.filter((method) => isCnHandler(method.handler)).length;

  return (
    <AppShell>
      <div className="space-y-4">
        <PageHeader
          title={t('Payment methods')}
          description={t('Payment providers and manual settlement options available at checkout.')}
          meta={<Badge tone="gray">{t('{count} methods', { count: counts?.total ?? 0 })}</Badge>}
          actions={
            <Button variant="primary" icon="plus" onClick={openCreate}>
              {t('New payment method')}
            </Button>
          }
        />

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="px-4 py-3">
            <p className="text-[11px] text-muted">{t('Configured methods')}</p>
            <p className="mt-0.5 text-[20px] font-semibold tabular-nums text-ink">{counts?.total ?? 0}</p>
          </Card>
          <Card className="px-4 py-3">
            <p className="text-[11px] text-muted">{t('Enabled at checkout')}</p>
            <p className="mt-0.5 text-[20px] font-semibold tabular-nums text-ink">{counts?.enabled ?? 0}</p>
          </Card>
          <Card className="px-4 py-3">
            <p className="text-[11px] text-muted">{t('In test mode')}</p>
            <p className="mt-0.5 text-[20px] font-semibold tabular-nums text-ink">{counts?.test ?? 0}</p>
          </Card>
          <Card className="px-4 py-3">
            <p className="text-[11px] text-muted">{t('Chinese wallets')}</p>
            <p className="mt-0.5 flex items-baseline gap-1.5 text-[20px] font-semibold tabular-nums text-ink">
              {cnMethodCount}
              <span className="text-[10.5px] font-normal text-muted">{t('Alipay + WeChat Pay')}</span>
            </p>
          </Card>
        </div>

        <Card>
          <SectionHeading
            title={t('Payment providers')}
            description={t('Test mode methods never capture real payments in this build.')}
          />
          {error ? <ErrorState message={error} onRetry={refetch} /> : null}
          {loading && !data ? (
            <TableSkeleton rows={4} columns={5} />
          ) : items.length === 0 ? (
            <EmptyState
              icon="card"
              title={t('No payment methods')}
              description={t('Add a provider so customers can pay for their orders.')}
              action={
                <Button variant="primary" icon="plus" onClick={openCreate}>
                  {t('New payment method')}
                </Button>
              }
            />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>{t('Method')}</Th>
                  <Th>{t('Provider')}</Th>
                  <Th>{t('Mode')}</Th>
                  <Th>{t('Created')}</Th>
                  <Th>{t('Status')}</Th>
                  <Th align="right">{t('Actions')}</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {items.map((method) => (
                  <tr key={method.id} className="transition hover:bg-canvas/60">
                    <Td>
                      <p className="font-medium text-ink">{method.name}</p>
                      <p className="mt-0.5 font-mono text-[10.5px] text-faint">{method.code}</p>
                    </Td>
                    <Td>
                      <span className="flex items-center gap-2 text-[12.5px] text-ink-soft">
                        {isCnHandler(method.handler) ? (
                          <BrandTile provider={method.handler as 'alipay' | 'wechat-pay'} size={20} />
                        ) : null}
                        {t(HANDLER_LABEL[method.handler])}
                      </span>
                    </Td>
                    <Td>
                      <Badge tone={method.testMode ? 'amber' : 'green'}>
                        {method.testMode ? t('Test') : t('Live')}
                      </Badge>
                    </Td>
                    <Td>
                      <span className="text-[12px] text-muted">{formatDate(method.createdAt)}</span>
                    </Td>
                    <Td>
                      <div className="flex items-center gap-2">
                        <Switch
                          checked={method.enabled}
                          disabled={toggling === method.id}
                          onChange={() => toggle(method)}
                          label={t('Toggle {name}', { name: method.name })}
                        />
                        <span className="text-[11.5px] text-muted">
                          {method.enabled ? t('Enabled') : t('Disabled')}
                        </span>
                      </div>
                    </Td>
                    <Td align="right">
                      <div className="flex items-center justify-end gap-1.5">
                        <IconButton
                          icon="edit"
                          label={t('Edit {name}', { name: method.name })}
                          onClick={() => openEdit(method)}
                        />
                        <IconButton
                          icon="trash"
                          label={t('Delete {name}', { name: method.name })}
                          className="text-rose-600 hover:bg-rose-50"
                          onClick={() => setDeleting(method)}
                        />
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>

        <Card>
          <SectionHeading
            title={t('Alipay / WeChat Pay')}
            description={t(
              'QR payments for Chinese wallets. Sandbox intents can be generated and settled from this page.',
            )}
            action={
              <Badge tone={providers.some((provider) => provider.configured) ? 'green' : 'amber'}>
                {providers.filter((provider) => provider.configured).length}/{providers.length || 2}{' '}
                {t('configured')}
              </Badge>
            }
          />
          {cn.error ? <ErrorState message={cn.error} onRetry={cn.refetch} /> : null}
          {cn.loading && !cn.data ? (
            <div className="grid gap-3 md:grid-cols-2">
              <div className="h-[168px] animate-pulse rounded-xl border border-line bg-canvas" />
              <div className="h-[168px] animate-pulse rounded-xl border border-line bg-canvas" />
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {providers.map((provider) => (
                <div key={provider.provider} className="rounded-xl border border-line bg-canvas/40 p-3.5">
                  <div className="flex items-start gap-3">
                    <BrandTile provider={provider.provider} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="text-[13.5px] font-semibold text-ink">{t(provider.displayName)}</p>
                        <Badge tone={provider.enabled ? 'green' : 'gray'}>
                          {provider.enabled ? t('Enabled') : t('Disabled')}
                        </Badge>
                        <Badge tone={provider.sandbox ? 'amber' : 'blue'}>
                          {provider.sandbox ? t('Sandbox') : t('Live mode')}
                        </Badge>
                      </div>
                      <dl className="mt-2 space-y-1 text-[11.5px]">
                        <div className="flex gap-2">
                          <dt className="w-[74px] shrink-0 text-muted">{t('App ID')}</dt>
                          <dd className="truncate font-mono text-ink-soft">
                            {maskCredential(provider.appId) || t('Not set')}
                          </dd>
                        </div>
                        <div className="flex gap-2">
                          <dt className="w-[74px] shrink-0 text-muted">{t('Merchant ID')}</dt>
                          <dd className="truncate font-mono text-ink-soft">
                            {maskCredential(provider.merchantId) || t('Not set')}
                          </dd>
                        </div>
                        <div className="flex gap-2">
                          <dt className="w-[74px] shrink-0 text-muted">{t('Checkout methods')}</dt>
                          <dd className="text-ink-soft">
                            {provider.enabledMethodCount}/{provider.methodCount}
                          </dd>
                        </div>
                      </dl>
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <Button size="sm" icon="sliders" onClick={() => openProvider(provider)}>
                          {t('Configure')}
                        </Button>
                        <Button
                          size="sm"
                          variant="primary"
                          icon="qr"
                          disabled={!provider.configured || !provider.enabled}
                          onClick={() => openIntent(provider)}
                        >
                          {t('Test payment')}
                        </Button>
                        {!provider.configured ? (
                          <span className="text-[10.5px] text-amber-700">{t('Needs credentials')}</span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="mt-4 border-t border-line pt-3">
            <div className="flex items-center justify-between">
              <p className="text-[12px] font-medium text-ink-soft">{t('Recent sandbox payments')}</p>
              <button
                type="button"
                onClick={() => intents.refetch()}
                className="inline-flex items-center gap-1 text-[11px] text-muted transition hover:text-ink"
              >
                <Icon name="refresh" size={12} />
                {t('Refresh')}
              </button>
            </div>
            {recentIntents.length === 0 ? (
              <p className="mt-2 rounded-lg border border-dashed border-line px-3 py-4 text-center text-[11.5px] text-muted">
                {t('No sandbox payments yet. Generate one from a provider above.')}
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-line">
                {recentIntents.map((intent) => (
                  <li key={intent.id} className="flex flex-wrap items-center gap-2 py-2">
                    <BrandTile provider={intent.provider} size={22} />
                    <span className="font-mono text-[11.5px] text-ink">{intent.orderCode ?? `#${intent.id}`}</span>
                    <span className="text-[11.5px] text-ink-soft">{money(intent.amountCents, 'CNY')}</span>
                    <Badge tone={intent.status === 'paid' ? 'green' : 'amber'}>
                      {intent.status === 'paid' ? t('Paid') : t('Pending')}
                    </Badge>
                    <span className="text-[10.5px] text-faint" title={formatDateTime(intent.createdAt)}>
                      {relativeTime(intent.createdAt)}
                    </span>
                    <span className="flex-1" />
                    {intent.status === 'pending' ? (
                      <button
                        type="button"
                        onClick={() => markPaid(intent)}
                        className="text-[11px] font-medium text-brand-700 transition hover:text-brand-800"
                      >
                        {t('Mark as paid')}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => setActiveIntent(intent)}
                      className="inline-flex items-center gap-1 text-[11px] text-muted transition hover:text-ink"
                    >
                      <Icon name="external" size={12} />
                      {t('Details')}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>

      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? t('Edit payment method') : t('New payment method')}
        description={t('Provider credentials are read from environment variables at runtime.')}
        width={560}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              {t('Cancel')}
            </Button>
            <Button variant="primary" loading={busy} onClick={submit}>
              {editing ? t('Save changes') : t('Create method')}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {formError ? (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] text-rose-700">
              {formError}
            </div>
          ) : null}
          <Field label={t('Name')}>
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t('Card payment (Stripe)')}
            />
          </Field>
          <Field label={t('Code')} hint={t('Leave blank to derive the code from the name.')}>
            <Input
              value={code}
              onChange={(event) => setCode(event.target.value)}
              placeholder="stripe-checkout"
              className="font-mono"
            />
          </Field>
          <Field label={t('Description')}>
            <Textarea value={description} onChange={(event) => setDescription(event.target.value)} />
          </Field>
          <Field label={t('Provider')}>
            <Select value={handler} onChange={(event) => setHandler(event.target.value as PaymentMethod['handler'])}>
              {HANDLERS.map((option) => (
                <option key={option.value} value={option.value}>
                  {t(option.label)}
                </option>
              ))}
            </Select>
          </Field>
          <div className="space-y-2">
            <div className="flex items-center justify-between rounded-lg border border-line px-3 py-2">
              <div>
                <p className="text-[12px] font-medium text-ink-soft">{t('Test mode')}</p>
                <p className="text-[10.5px] text-muted">{t('Use sandbox credentials and skip capture')}</p>
              </div>
              <Switch checked={testMode} onChange={setTestMode} />
            </div>
            <div className="flex items-center justify-between rounded-lg border border-line px-3 py-2">
              <div>
                <p className="text-[12px] font-medium text-ink-soft">{t('Enabled')}</p>
                <p className="text-[10.5px] text-muted">{t('Offer this method at checkout')}</p>
              </div>
              <Switch checked={enabled} onChange={setEnabled} />
            </div>
          </div>
        </div>
      </Drawer>

      <Drawer
        open={Boolean(configuring)}
        onClose={() => setConfiguring(null)}
        title={configuring ? t('Configure {name}', { name: t(configuring.displayName) }) : ''}
        description={t('Credentials are stored in the workspace database and never sent back in full.')}
        width={520}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfiguring(null)}>
              {t('Cancel')}
            </Button>
            <Button variant="primary" loading={providerBusy} onClick={saveProvider}>
              {t('Save provider')}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {providerError ? (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] text-rose-700">
              {providerError}
            </div>
          ) : null}
          <Field label={t('App ID')} hint={t('Alipay uses the 16-digit app ID; WeChat Pay uses the wx app ID.')}>
            <Input value={appId} onChange={(event) => setAppId(event.target.value)} className="font-mono" />
          </Field>
          <Field label={t('Merchant ID')} hint={t('PID for Alipay, mchid for WeChat Pay.')}>
            <Input
              value={merchantId}
              onChange={(event) => setMerchantId(event.target.value)}
              className="font-mono"
            />
          </Field>
          <Field label={t('Notify URL')} hint={t('HTTPS endpoint that receives payment callbacks.')}>
            <Input value={notifyUrl} onChange={(event) => setNotifyUrl(event.target.value)} className="font-mono" />
          </Field>
          <div className="space-y-2">
            <div className="flex items-center justify-between rounded-lg border border-line px-3 py-2">
              <div>
                <p className="text-[12px] font-medium text-ink-soft">{t('Sandbox')}</p>
                <p className="text-[10.5px] text-muted">
                  {t('Sandbox issues test intents; live capture requires the provider SDK.')}
                </p>
              </div>
              <Switch checked={sandbox} onChange={setSandbox} />
            </div>
            <div className="flex items-center justify-between rounded-lg border border-line px-3 py-2">
              <div>
                <p className="text-[12px] font-medium text-ink-soft">{t('Enabled')}</p>
                <p className="text-[10.5px] text-muted">{t('Allow new payments through this provider')}</p>
              </div>
              <Switch checked={providerEnabled} onChange={setProviderEnabled} />
            </div>
          </div>
        </div>
      </Drawer>

      <Modal
        open={Boolean(intentFor)}
        onClose={() => {
          setIntentFor(null);
          setActiveIntent(null);
        }}
        title={intentFor ? t('Test {name} payment', { name: t(intentFor.displayName) }) : ''}
        description={t('Creates a sandbox QR intent that never reaches the real network.')}
        size="md"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setIntentFor(null);
                setActiveIntent(null);
              }}
            >
              {t('Close')}
            </Button>
            {activeIntent && activeIntent.status === 'pending' ? (
              <Button variant="secondary" icon="check" onClick={() => markPaid(activeIntent)}>
                {t('Mark as paid')}
              </Button>
            ) : null}
            {!activeIntent ? (
              <Button variant="primary" loading={intentBusy} icon="qr" onClick={createIntent}>
                {t('Generate QR intent')}
              </Button>
            ) : null}
          </>
        }
      >
        {intentError ? (
          <div className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] text-rose-700">
            {intentError}
          </div>
        ) : null}
        {activeIntent ? (
          <div className="space-y-3">
            <div className="flex items-center gap-3 rounded-xl border border-line bg-canvas/50 px-3 py-2.5">
              <BrandTile provider={activeIntent.provider} size={34} />
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold text-ink">
                  {money(activeIntent.amountCents, 'CNY')}
                  <span className="ml-2 font-mono text-[11px] font-normal text-muted">
                    {activeIntent.orderCode}
                  </span>
                </p>
                <p className="text-[10.5px] text-muted">
                  {t('Signature')} <span className="font-mono">{activeIntent.signature}</span>
                </p>
              </div>
              <Badge tone={activeIntent.status === 'paid' ? 'green' : 'amber'}>
                {activeIntent.status === 'paid' ? t('Paid') : t('Pending')}
              </Badge>
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between">
                <p className="text-[11px] font-medium text-muted">{t('QR payload')}</p>
                <button
                  type="button"
                  onClick={() => copy(activeIntent.qrPayload)}
                  className="inline-flex items-center gap-1 text-[11px] text-muted transition hover:text-ink"
                >
                  <Icon name="copy" size={12} />
                  {t('Copy')}
                </button>
              </div>
              <pre className="max-h-32 overflow-auto whitespace-pre-wrap break-all rounded-lg border border-line bg-canvas px-3 py-2 font-mono text-[10.5px] leading-5 text-ink-soft">
                {activeIntent.qrPayload}
              </pre>
            </div>
            <p className="text-[10.5px] text-muted">
              {t('Expires {time}', { time: formatDateTime(activeIntent.expiresAt) })}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <Field label={t('Amount (CNY)')}>
              <Input
                value={amount}
                inputMode="decimal"
                onChange={(event) => setAmount(event.target.value)}
                placeholder="99.00"
                className="font-mono"
              />
            </Field>
            <Field label={t('Order code')} hint={t('Leave blank to generate one automatically.')}>
              <Input
                value={orderCode}
                onChange={(event) => setOrderCode(event.target.value)}
                placeholder="CN-8F2K1"
                className="font-mono"
              />
            </Field>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title={t('Delete payment method')}
        description={t('Historical payments stay attached to their orders.')}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleting(null)}>
              {t('Cancel')}
            </Button>
            <Button variant="danger" loading={busy} onClick={remove}>
              {t('Delete')}
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-ink-soft">
          {t('Remove')} <span className="font-medium text-ink">{deleting?.name}</span>?
        </p>
      </Modal>
    </AppShell>
  );
}
