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
  Input,
  Modal,
  PageHeader,
  SearchInput,
  Select,
  Switch,
  Table,
  TableSkeleton,
  Td,
  Textarea,
  Th,
} from '@/components/ui';
import { api, useApi, useDebounced } from '@/lib/api';
import { useI18n, type Translate } from '@/lib/i18n';
import { useToast } from '@/lib/toast';
import { formatDate, money, type Tone } from '@/lib/format';
import type { Promotion } from '@/lib/types';

const STATUS_TABS = [
  { id: '', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'scheduled', label: 'Scheduled' },
  { id: 'expired', label: 'Expired' },
  { id: 'disabled', label: 'Disabled' },
];

const STATUS_TONE: Record<Promotion['status'], Tone> = {
  active: 'green',
  scheduled: 'blue',
  expired: 'gray',
  disabled: 'amber',
};

function discountLabel(t: Translate, promotion: Promotion): string {
  return promotion.discountType === 'percentage'
    ? t('{value}% off', { value: promotion.discountValue })
    : t('{amount} off', { amount: money(promotion.discountValue) });
}

function statusLabel(t: Translate, status: Promotion['status']): string {
  if (status === 'active') return t('Active');
  if (status === 'scheduled') return t('Scheduled');
  if (status === 'expired') return t('Expired');
  return t('Disabled');
}

export default function PromotionsPage() {
  const { t } = useI18n();
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounced(search, 300);
  const [status, setStatus] = useState('');
  const query = new URLSearchParams();
  if (debouncedSearch.trim()) query.set('search', debouncedSearch.trim());
  if (status) query.set('status', status);

  const { data, loading, error, refetch } = useApi<{
    items: Promotion[];
    total: number;
    counts: Record<string, number>;
  }>(`/promotions?${query.toString()}`);

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Promotion | null>(null);
  const [deleting, setDeleting] = useState<Promotion | null>(null);
  const [toggling, setToggling] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [discountType, setDiscountType] = useState<'percentage' | 'fixed'>('percentage');
  const [discountValue, setDiscountValue] = useState('10');
  const [appliesTo, setAppliesTo] = useState<'order' | 'product'>('order');
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [usageLimit, setUsageLimit] = useState('');

  function openCreate() {
    setEditing(null);
    setName('');
    setCode('');
    setDescription('');
    setEnabled(true);
    setDiscountType('percentage');
    setDiscountValue('10');
    setAppliesTo('order');
    setStartsAt('');
    setEndsAt('');
    setUsageLimit('');
    setFormError(null);
    setOpen(true);
  }

  function openEdit(promotion: Promotion) {
    setEditing(promotion);
    setName(promotion.name);
    setCode(promotion.code);
    setDescription(promotion.description);
    setEnabled(promotion.enabled);
    setDiscountType(promotion.discountType);
    setDiscountValue(
      promotion.discountType === 'percentage'
        ? String(promotion.discountValue)
        : String(promotion.discountValue / 100),
    );
    setAppliesTo(promotion.appliesTo);
    setStartsAt(promotion.startsAt ? promotion.startsAt.slice(0, 10) : '');
    setEndsAt(promotion.endsAt ? promotion.endsAt.slice(0, 10) : '');
    setUsageLimit(promotion.usageLimit ? String(promotion.usageLimit) : '');
    setFormError(null);
    setOpen(true);
  }

  async function submit() {
    if (!name.trim() || !code.trim()) {
      setFormError(t('A promotion name and coupon code are required'));
      return;
    }
    const numeric = Number(discountValue);
    if (!Number.isFinite(numeric) || numeric <= 0) {
      setFormError(t('Enter a discount value greater than zero'));
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      const payload = {
        name: name.trim(),
        code: code.trim(),
        description,
        enabled,
        discountType,
        discountValue: discountType === 'percentage' ? Math.round(numeric) : Math.round(numeric * 100),
        appliesTo,
        startsAt: startsAt ? new Date(`${startsAt}T00:00:00`).toISOString() : null,
        endsAt: endsAt ? new Date(`${endsAt}T23:59:59`).toISOString() : null,
        usageLimit: usageLimit ? Math.max(1, Math.round(Number(usageLimit))) : null,
      };
      if (editing) {
        await api(`/promotions/${editing.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        toast(t('Promotion updated'), 'success', name);
      } else {
        await api('/promotions', { method: 'POST', body: JSON.stringify(payload) });
        toast(t('Promotion created'), 'success', code.toUpperCase());
      }
      setOpen(false);
      refetch();
    } catch (cause) {
      setFormError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function toggle(promotion: Promotion) {
    setToggling(promotion.id);
    try {
      await api(`/promotions/${promotion.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled: !promotion.enabled }),
      });
      toast(
        promotion.enabled ? t('Promotion paused') : t('Promotion enabled'),
        'success',
        promotion.code,
      );
      refetch();
    } catch (cause) {
      toast(t('Could not update promotion'), 'error', (cause as Error).message);
    } finally {
      setToggling(null);
    }
  }

  async function remove() {
    if (!deleting) return;
    setBusy(true);
    try {
      await api(`/promotions/${deleting.id}`, { method: 'DELETE' });
      toast(t('Promotion deleted'), 'success', deleting.code);
      setDeleting(null);
      refetch();
    } catch (cause) {
      toast(t('Could not delete promotion'), 'error', (cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const items = data?.items ?? [];
  const counts = data?.counts ?? {};

  return (
    <AppShell>
      <div className="space-y-4">
        <PageHeader
          title={t('Promotions')}
          description={t('Coupon campaigns and automatic discounts for the channel.')}
          meta={
            <Badge tone="gray">{t('{count} promotions', { count: data?.total ?? 0 })}</Badge>
          }
          actions={
            <Button variant="primary" icon="plus" onClick={openCreate}>
              {t('New promotion')}
            </Button>
          }
        />

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { key: 'active', label: 'Active', tone: 'green' as const },
            { key: 'scheduled', label: 'Scheduled', tone: 'blue' as const },
            { key: 'expired', label: 'Expired', tone: 'gray' as const },
            { key: 'disabled', label: 'Disabled', tone: 'amber' as const },
          ].map((item) => (
            <Card key={item.key} className="flex items-center justify-between px-4 py-3">
              <div>
                <p className="text-[11px] text-muted">{t(item.label)}</p>
                <p className="mt-0.5 text-[20px] font-semibold tabular-nums text-ink">
                  {counts[item.key] ?? 0}
                </p>
              </div>
              <Badge tone={item.tone} dot>
                {t(item.label)}
              </Badge>
            </Card>
          ))}
        </div>

        <Card>
          <div className="flex flex-wrap items-center gap-2 border-b border-line p-3.5">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder={t('Search name or coupon code…')}
              className="w-full sm:w-[300px]"
            />
            <div className="ml-auto flex flex-wrap gap-1.5">
              {STATUS_TABS.map((tab) => (
                <button
                  key={tab.id || 'all'}
                  type="button"
                  onClick={() => setStatus(tab.id)}
                  className={
                    status === tab.id
                      ? 'rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1.5 text-[11.5px] font-medium text-brand-800'
                      : 'rounded-lg border border-line px-2.5 py-1.5 text-[11.5px] text-ink-soft transition hover:bg-canvas'
                  }
                >
                  {t(tab.label)}
                </button>
              ))}
            </div>
          </div>

          {error ? <ErrorState message={error} onRetry={refetch} /> : null}

          {loading && !data ? (
            <TableSkeleton rows={5} columns={6} />
          ) : items.length === 0 ? (
            <EmptyState
              icon="sparkles"
              title={t('No promotions match')}
              description={t('Create a coupon campaign or clear the filters.')}
              action={
                <Button variant="primary" icon="plus" onClick={openCreate}>
                  {t('New promotion')}
                </Button>
              }
            />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>{t('Promotion')}</Th>
                  <Th>{t('Discount')}</Th>
                  <Th>{t('Applies to')}</Th>
                  <Th>{t('Window')}</Th>
                  <Th align="right">{t('Usage')}</Th>
                  <Th>{t('Status')}</Th>
                  <Th align="right">{t('Actions')}</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {items.map((promotion) => (
                  <tr key={promotion.id} className="transition hover:bg-canvas/60">
                    <Td>
                      <p className="font-medium text-ink">{promotion.name}</p>
                      <span className="mt-0.5 inline-block rounded border border-line bg-canvas px-1.5 py-0.5 font-mono text-[10.5px] text-ink-soft">
                        {promotion.code}
                      </span>
                    </Td>
                    <Td>
                      <span className="text-[12.5px] font-medium text-ink">
                        {discountLabel(t, promotion)}
                      </span>
                    </Td>
                    <Td>
                      <span className="text-[12px] capitalize text-ink-soft">
                        {t(promotion.appliesTo === 'order' ? 'Order' : 'Product')}
                      </span>
                    </Td>
                    <Td>
                      <p className="text-[12px] text-ink-soft">
                        {promotion.startsAt ? formatDate(promotion.startsAt) : t('Always on')}
                      </p>
                      <p className="text-[10.5px] text-faint">
                        {promotion.endsAt
                          ? t('until {date}', { date: formatDate(promotion.endsAt) })
                          : t('no end date')}
                      </p>
                    </Td>
                    <Td align="right">
                      <span className="text-[12px] tabular-nums text-ink-soft">
                        {promotion.usageCount}
                        {promotion.usageLimit ? ` / ${promotion.usageLimit}` : ''}
                      </span>
                    </Td>
                    <Td>
                      <Badge tone={STATUS_TONE[promotion.status]} dot>
                        {statusLabel(t, promotion.status)}
                      </Badge>
                    </Td>
                    <Td align="right">
                      <div className="flex items-center justify-end gap-2">
                        <Switch
                          checked={promotion.enabled}
                          disabled={toggling === promotion.id}
                          onChange={() => toggle(promotion)}
                          label={t('Toggle {code}', { code: promotion.code })}
                        />
                        <Button size="sm" variant="ghost" icon="edit" onClick={() => openEdit(promotion)}>
                          <span className="sr-only">{t('Edit')}</span>
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          icon="trash"
                          className="text-rose-600 hover:bg-rose-50"
                          onClick={() => setDeleting(promotion)}
                        >
                          <span className="sr-only">{t('Delete')}</span>
                        </Button>
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      </div>

      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? t('Edit promotion') : t('New promotion')}
        description={t('Coupon codes are matched case-insensitively at checkout.')}
        width={560}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              {t('Cancel')}
            </Button>
            <Button variant="primary" loading={busy} onClick={submit}>
              {editing ? t('Save changes') : t('Create promotion')}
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
              placeholder={t('Welcome discount')}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('Coupon code')}>
              <Input
                value={code}
                onChange={(event) => setCode(event.target.value.toUpperCase())}
                placeholder="WELCOME10"
                className="font-mono"
              />
            </Field>
            <Field label={t('Applies to')}>
              <Select
                value={appliesTo}
                onChange={(event) => setAppliesTo(event.target.value as 'order' | 'product')}
              >
                <option value="order">{t('Whole order')}</option>
                <option value="product">{t('Specific products')}</option>
              </Select>
            </Field>
          </div>
          <Field label={t('Description')}>
            <Textarea value={description} onChange={(event) => setDescription(event.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('Discount type')}>
              <Select
                value={discountType}
                onChange={(event) => {
                  const next = event.target.value as 'percentage' | 'fixed';
                  setDiscountType(next);
                  setDiscountValue(next === 'percentage' ? '10' : '5');
                }}
              >
                <option value="percentage">{t('Percentage')}</option>
                <option value="fixed">{t('Fixed amount')}</option>
              </Select>
            </Field>
            <Field
              label={discountType === 'percentage' ? t('Percentage off') : t('Amount off (USD)')}
              hint={discountType === 'percentage' ? t('Between 1 and 100') : undefined}
            >
              <Input
                type="number"
                min="0"
                step={discountType === 'percentage' ? '1' : '0.01'}
                value={discountValue}
                onChange={(event) => setDiscountValue(event.target.value)}
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('Starts')} hint={t('Leave blank to start immediately')}>
              <Input type="date" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} />
            </Field>
            <Field label={t('Ends')} hint={t('Leave blank for no end date')}>
              <Input type="date" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('Usage limit')} hint={t('Leave blank for unlimited')}>
              <Input
                type="number"
                min="1"
                value={usageLimit}
                onChange={(event) => setUsageLimit(event.target.value)}
              />
            </Field>
            <div className="flex items-end pb-2">
              <div className="flex w-full items-center justify-between rounded-lg border border-line px-3 py-2">
                <div>
                  <p className="text-[12px] font-medium text-ink-soft">{t('Enabled')}</p>
                  <p className="text-[10.5px] text-muted">{t('Available at checkout')}</p>
                </div>
                <Switch checked={enabled} onChange={setEnabled} />
              </div>
            </div>
          </div>
        </div>
      </Drawer>

      <Modal
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title={t('Delete promotion')}
        description={t('Historical orders keep their totals; the code stops working immediately.')}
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
          {t('Remove')} <span className="font-medium text-ink">{deleting?.name}</span> ({deleting?.code})?
        </p>
      </Modal>
    </AppShell>
  );
}
