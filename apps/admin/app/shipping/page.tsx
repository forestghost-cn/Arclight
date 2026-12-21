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
import { api, useApi } from '@/lib/api';
import { useToast } from '@/lib/toast';
import { formatDate, money } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import type { ShippingMethod } from '@/lib/types';

const CALCULATOR_LABEL: Record<ShippingMethod['calculator'], string> = {
  'flat-rate': 'Flat rate',
  free: 'Free',
  'weight-based': 'Per weight',
};

export default function ShippingPage() {
  const { toast } = useToast();
  const { t } = useI18n();
  const { data, loading, error, refetch } = useApi<{
    items: ShippingMethod[];
    counts: { total: number; enabled: number; free: number };
  }>('/shipping-methods');

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ShippingMethod | null>(null);
  const [deleting, setDeleting] = useState<ShippingMethod | null>(null);
  const [toggling, setToggling] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [calculator, setCalculator] = useState<ShippingMethod['calculator']>('flat-rate');
  const [rate, setRate] = useState('0');
  const [minOrder, setMinOrder] = useState('0');
  const [estimatedDelivery, setEstimatedDelivery] = useState('');
  const [enabled, setEnabled] = useState(true);

  function openCreate() {
    setEditing(null);
    setName('');
    setCode('');
    setDescription('');
    setCalculator('flat-rate');
    setRate('7.90');
    setMinOrder('0');
    setEstimatedDelivery(t('3–5 business days'));
    setEnabled(true);
    setFormError(null);
    setOpen(true);
  }

  function openEdit(method: ShippingMethod) {
    setEditing(method);
    setName(method.name);
    setCode(method.code);
    setDescription(method.description);
    setCalculator(method.calculator);
    setRate(String(method.rateCents / 100));
    setMinOrder(String(method.minOrderCents / 100));
    setEstimatedDelivery(method.estimatedDelivery);
    setEnabled(method.enabled);
    setFormError(null);
    setOpen(true);
  }

  async function submit() {
    if (!name.trim()) {
      setFormError(t('A method name is required'));
      return;
    }
    const rateValue = Number(rate);
    const minValue = Number(minOrder);
    if (!Number.isFinite(rateValue) || rateValue < 0) {
      setFormError(t('Enter a shipping rate of zero or more'));
      return;
    }
    if (!Number.isFinite(minValue) || minValue < 0) {
      setFormError(t('Enter a minimum order value of zero or more'));
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      const payload = {
        name: name.trim(),
        code: code.trim() || undefined,
        description,
        calculator,
        rateCents: Math.round(rateValue * 100),
        minOrderCents: Math.round(minValue * 100),
        estimatedDelivery,
        enabled,
      };
      if (editing) {
        await api(`/shipping-methods/${editing.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        toast(t('Shipping method updated'), 'success', name);
      } else {
        await api('/shipping-methods', { method: 'POST', body: JSON.stringify(payload) });
        toast(t('Shipping method created'), 'success', name);
      }
      setOpen(false);
      refetch();
    } catch (cause) {
      setFormError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function toggle(method: ShippingMethod) {
    setToggling(method.id);
    try {
      await api(`/shipping-methods/${method.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled: !method.enabled }),
      });
      toast(
        method.enabled ? t('Shipping method disabled') : t('Shipping method enabled'),
        'success',
        method.name,
      );
      refetch();
    } catch (cause) {
      toast(t('Could not update shipping method'), 'error', (cause as Error).message);
    } finally {
      setToggling(null);
    }
  }

  async function remove() {
    if (!deleting) return;
    setBusy(true);
    try {
      await api(`/shipping-methods/${deleting.id}`, { method: 'DELETE' });
      toast(t('Shipping method deleted'), 'success', deleting.name);
      setDeleting(null);
      refetch();
    } catch (cause) {
      toast(t('Could not delete shipping method'), 'error', (cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const items = data?.items ?? [];
  const counts = data?.counts;

  return (
    <AppShell>
      <div className="space-y-4">
        <PageHeader
          title={t('Shipping methods')}
          description={t('Delivery options, rates and eligibility rules offered at checkout.')}
          meta={<Badge tone="gray">{t('{count} methods', { count: counts?.total ?? 0 })}</Badge>}
          actions={
            <Button variant="primary" icon="plus" onClick={openCreate}>
              {t('New shipping method')}
            </Button>
          }
        />

        <div className="grid gap-3 sm:grid-cols-3">
          <Card className="px-4 py-3">
            <p className="text-[11px] text-muted">{t('Configured methods')}</p>
            <p className="mt-0.5 text-[20px] font-semibold tabular-nums text-ink">{counts?.total ?? 0}</p>
          </Card>
          <Card className="px-4 py-3">
            <p className="text-[11px] text-muted">{t('Enabled at checkout')}</p>
            <p className="mt-0.5 text-[20px] font-semibold tabular-nums text-ink">{counts?.enabled ?? 0}</p>
          </Card>
          <Card className="px-4 py-3">
            <p className="text-[11px] text-muted">{t('Free delivery options')}</p>
            <p className="mt-0.5 text-[20px] font-semibold tabular-nums text-ink">{counts?.free ?? 0}</p>
          </Card>
        </div>

        <Card>
          <SectionHeading
            title={t('Delivery options')}
            description={t('Rates are stored in the channel currency and applied at checkout.')}
          />
          {error ? <ErrorState message={error} onRetry={refetch} /> : null}
          {loading && !data ? (
            <TableSkeleton rows={4} columns={6} />
          ) : items.length === 0 ? (
            <EmptyState
              icon="truck"
              title={t('No shipping methods')}
              description={t('Add a delivery option so orders can be fulfilled.')}
              action={
                <Button variant="primary" icon="plus" onClick={openCreate}>
                  {t('New shipping method')}
                </Button>
              }
            />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>{t('Method')}</Th>
                  <Th>{t('Calculator')}</Th>
                  <Th align="right">{t('Rate')}</Th>
                  <Th align="right">{t('Min. order')}</Th>
                  <Th>{t('Delivery estimate')}</Th>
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
                      <Badge tone={method.calculator === 'free' ? 'green' : 'gray'}>
                        {t(CALCULATOR_LABEL[method.calculator])}
                      </Badge>
                    </Td>
                    <Td align="right">
                      <span className="text-[12.5px] font-medium tabular-nums text-ink">
                        {method.rateCents === 0 ? t('Free') : money(method.rateCents)}
                      </span>
                    </Td>
                    <Td align="right">
                      <span className="text-[12px] tabular-nums text-ink-soft">
                        {method.minOrderCents === 0 ? '—' : money(method.minOrderCents)}
                      </span>
                    </Td>
                    <Td>
                      <p className="text-[12px] text-ink-soft">{method.estimatedDelivery || '—'}</p>
                      <p className="text-[10.5px] text-faint">
                        {t('created {date}', { date: formatDate(method.createdAt) })}
                      </p>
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
      </div>

      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? t('Edit shipping method') : t('New shipping method')}
        description={t('Define how the rate is calculated and when the method is offered.')}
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
              placeholder={t('Standard Shipping')}
            />
          </Field>
          <Field label={t('Code')} hint={t('Leave blank to derive the code from the name.')}>
            <Input
              value={code}
              onChange={(event) => setCode(event.target.value)}
              placeholder="standard-shipping"
              className="font-mono"
            />
          </Field>
          <Field label={t('Description')}>
            <Textarea value={description} onChange={(event) => setDescription(event.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('Calculator')}>
              <Select
                value={calculator}
                onChange={(event) => setCalculator(event.target.value as ShippingMethod['calculator'])}
              >
                <option value="flat-rate">{t('Flat rate')}</option>
                <option value="free">{t('Free')}</option>
                <option value="weight-based">{t('Per weight')}</option>
              </Select>
            </Field>
            <Field label={t('Rate (USD)')} hint={t('Charged per order.')}>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={rate}
                onChange={(event) => setRate(event.target.value)}
                disabled={calculator === 'free'}
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('Minimum order (USD)')} hint={t('Zero means no minimum.')}>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={minOrder}
                onChange={(event) => setMinOrder(event.target.value)}
              />
            </Field>
            <Field label={t('Delivery estimate')}>
              <Input
                value={estimatedDelivery}
                onChange={(event) => setEstimatedDelivery(event.target.value)}
                placeholder={t('3–5 business days')}
              />
            </Field>
          </div>
          <div className="flex items-center justify-between rounded-lg border border-line px-3 py-2">
            <div>
              <p className="text-[12px] font-medium text-ink-soft">{t('Enabled')}</p>
              <p className="text-[10.5px] text-muted">{t('Offer this method at checkout')}</p>
            </div>
            <Switch checked={enabled} onChange={setEnabled} />
          </div>
        </div>
      </Drawer>

      <Modal
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title={t('Delete shipping method')}
        description={t('Existing orders keep their recorded shipping totals.')}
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
