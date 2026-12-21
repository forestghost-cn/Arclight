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
import { formatDate } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import type { PaymentMethod } from '@/lib/types';

const HANDLERS: Array<{ value: PaymentMethod['handler']; label: string }> = [
  { value: 'stripe', label: 'Stripe' },
  { value: 'paypal', label: 'PayPal' },
  { value: 'cod', label: 'Cash on delivery' },
  { value: 'bank-transfer', label: 'Bank transfer' },
];

const HANDLER_LABEL: Record<PaymentMethod['handler'], string> = {
  stripe: 'Stripe',
  paypal: 'PayPal',
  cod: 'Cash on delivery',
  'bank-transfer': 'Bank transfer',
};

export default function PaymentsPage() {
  const { toast } = useToast();
  const { t } = useI18n();
  const { data, loading, error, refetch } = useApi<{
    items: PaymentMethod[];
    counts: { total: number; enabled: number; test: number };
  }>('/payment-methods');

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
    } catch (cause) {
      toast(t('Could not delete payment method'), 'error', (cause as Error).message);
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
          title={t('Payment methods')}
          description={t('Payment providers and manual settlement options available at checkout.')}
          meta={<Badge tone="gray">{t('{count} methods', { count: counts?.total ?? 0 })}</Badge>}
          actions={
            <Button variant="primary" icon="plus" onClick={openCreate}>
              {t('New payment method')}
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
            <p className="text-[11px] text-muted">{t('In test mode')}</p>
            <p className="mt-0.5 text-[20px] font-semibold tabular-nums text-ink">{counts?.test ?? 0}</p>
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
                      <span className="text-[12.5px] text-ink-soft">{t(HANDLER_LABEL[method.handler])}</span>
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
