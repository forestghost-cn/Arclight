'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AppShell } from '@/components/shell';
import { Icon } from '@/components/icons';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Modal,
  PageHeader,
  Pagination,
  SearchInput,
  SectionHeading,
  Select,
  Table,
  TableSkeleton,
  Td,
  Textarea,
  Th,
} from '@/components/ui';
import { api, useApi, useDebounced } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { useToast } from '@/lib/toast';
import {
  formatDate,
  formatDateTime,
  fulfillmentTone,
  money,
  ORDER_STATE_SEQUENCE,
  paymentTone,
  relativeTime,
  stateLabel,
  stateTone,
  paymentLabel,
  fulfillmentLabel,
  eventLabel,
  eventAuthor,
} from '@/lib/format';
import type {
  OrderDetail,
  OrderFormOptions,
  OrderListResponse,
  OrderTransition,
} from '@/lib/types';

function OrderLinesModal({
  open,
  order,
  onClose,
  onSaved,
}: {
  open: boolean;
  order?: OrderDetail;
  onClose: () => void;
  onSaved: (order: OrderDetail) => void;
}) {
  const { t } = useI18n();
  const [options, setOptions] = useState<OrderFormOptions | null>(null);
  const [lines, setLines] = useState<Array<{ sku: string; quantity: number }>>([
    { sku: '', quantity: 1 },
  ]);
  const [customerId, setCustomerId] = useState('');
  const [email, setEmail] = useState('');
  const [shippingCode, setShippingCode] = useState('');
  const [paymentCode, setPaymentCode] = useState('');
  const [coupons, setCoupons] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setCustomerId(order?.customerId ? String(order.customerId) : '');
    setEmail(order?.customerEmail ?? '');
    setCoupons((order?.couponCodes ?? []).join(', '));
    setNote('');
    setLines(
      order
        ? order.lines.map((line) => ({ sku: line.sku, quantity: line.quantity }))
        : [{ sku: '', quantity: 1 }],
    );
    api<OrderFormOptions>('/orders/form-options')
      .then((result) => {
        setOptions(result);
        setShippingCode(order?.shippingMethodCode ?? result.shippingMethods[0]?.code ?? '');
        setPaymentCode(order?.paymentMethodCode ?? result.paymentMethods[0]?.code ?? '');
      })
      .catch((cause) => setError((cause as Error).message));
  }, [open, order]);

  const variants = options?.variants ?? [];
  const estimated = lines.reduce((sum, line) => {
    const variant = variants.find((item) => item.sku === line.sku);
    return sum + (variant ? variant.priceCents * (Number(line.quantity) || 0) : 0);
  }, 0);

  async function submit() {
    const payloadLines = lines
      .filter((line) => line.sku)
      .map((line) => ({ sku: line.sku, quantity: Number(line.quantity) || 0 }));
    if (payloadLines.length === 0) {
      setError(t('Add at least one line item'));
      return;
    }
    if (!customerId && !email.trim()) {
      setError(t('Select a customer or enter an email address'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const body = {
        customerId: customerId ? Number(customerId) : undefined,
        customerEmail: customerId ? undefined : email.trim(),
        lines: payloadLines,
        shippingMethodCode: shippingCode || undefined,
        paymentMethodCode: paymentCode || undefined,
        couponCodes: coupons
          .split(',')
          .map((code) => code.trim())
          .filter(Boolean),
        note: note.trim() || undefined,
      };
      const result = order
        ? await api<OrderDetail>(`/orders/${order.id}/lines`, {
            method: 'PATCH',
            body: JSON.stringify(body),
          })
        : await api<OrderDetail>('/orders', { method: 'POST', body: JSON.stringify(body) });
      onSaved(result);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={order ? t('Edit line items') : t('New order')}
      description={
        order
          ? t('Totals and promotions are recalculated when the lines change.')
          : t('Prices, shipping and promotions are calculated on the server.')
      }
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button variant="primary" loading={busy} onClick={submit}>
            {order ? t('Save lines') : t('Create order')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] text-rose-700">
            {error}
          </div>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('Customer')}>
            <Select
              value={customerId}
              disabled={Boolean(order)}
              onChange={(event) => setCustomerId(event.target.value)}
            >
              <option value="">{t('New customer by email')}</option>
              {(options?.customers ?? []).map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.name} · {customer.email}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label={t('Email')}
            hint={customerId ? t('Taken from the selected customer') : undefined}
          >
            <Input
              type="email"
              value={email}
              disabled={Boolean(customerId) || Boolean(order)}
              onChange={(event) => setEmail(event.target.value)}
            />
          </Field>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <p className="text-[12px] font-medium text-ink-soft">{t('Line items')}</p>
            <Button
              size="sm"
              variant="ghost"
              icon="plus"
              onClick={() => setLines((current) => [...current, { sku: '', quantity: 1 }])}
            >
              {t('Add line')}
            </Button>
          </div>
          <div className="space-y-2">
            {lines.map((line, index) => (
              <div key={index} className="flex items-center gap-2">
                <Select
                  value={line.sku}
                  onChange={(event) =>
                    setLines((current) =>
                      current.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, sku: event.target.value } : item,
                      ),
                    )
                  }
                  className="min-w-0 flex-1"
                >
                  <option value="">{t('Select a variant')}</option>
                  {variants.map((variant) => (
                    <option key={variant.sku} value={variant.sku}>
                      {variant.name} · {variant.sku} · {money(variant.priceCents)}
                    </option>
                  ))}
                </Select>
                <Input
                  type="number"
                  min="1"
                  value={line.quantity}
                  onChange={(event) =>
                    setLines((current) =>
                      current.map((item, itemIndex) =>
                        itemIndex === index
                          ? { ...item, quantity: Number(event.target.value) || 1 }
                          : item,
                      ),
                    )
                  }
                  className="w-20"
                />
                <Button
                  size="sm"
                  variant="ghost"
                  icon="trash"
                  className="text-rose-600 hover:bg-rose-50"
                  disabled={lines.length === 1}
                  onClick={() => setLines((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                >
                  <span className="sr-only">{t('Remove line')}</span>
                </Button>
              </div>
            ))}
          </div>
          <p className="mt-2 text-right text-[11.5px] text-muted">
            {t('Estimated subtotal')}: <span className="font-medium tabular-nums text-ink">{money(estimated)}</span>
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('Shipping method')}>
            <Select
              value={shippingCode}
              disabled={Boolean(order)}
              onChange={(event) => setShippingCode(event.target.value)}
            >
              <option value="">{t('No shipping')}</option>
              {(options?.shippingMethods ?? []).map((method) => (
                <option key={method.code} value={method.code}>
                  {method.name} · {money(method.rateCents)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('Payment method')}>
            <Select
              value={paymentCode}
              disabled={Boolean(order)}
              onChange={(event) => setPaymentCode(event.target.value)}
            >
              <option value="">{t('None')}</option>
              {(options?.paymentMethods ?? []).map((method) => (
                <option key={method.code} value={method.code}>
                  {method.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <Field
          label={t('Coupon codes')}
          hint={t('Comma separated. Automatic promotions apply without a code.')}
        >
          <Input value={coupons} onChange={(event) => setCoupons(event.target.value)} placeholder="WELCOME10" />
        </Field>

        <Field label={t('Note (optional)')}>
          <Textarea value={note} onChange={(event) => setNote(event.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

function FulfillModal({
  order,
  open,
  onClose,
  onDone,
}: {
  order: OrderDetail;
  open: boolean;
  onClose: () => void;
  onDone: (order: OrderDetail) => void;
}) {
  const { t } = useI18n();
  const { toast } = useToast();
  const remaining = order.lines.filter((line) => line.quantity - line.fulfilledQuantity > 0);
  const [quantities, setQuantities] = useState<Record<number, number>>({});
  const [carrier, setCarrier] = useState('');
  const [trackingNumber, setTracking] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setQuantities(
      Object.fromEntries(
        remaining.map((line) => [line.id, line.quantity - line.fulfilledQuantity]),
      ),
    );
    setCarrier('');
    setTracking('');
  }, [open, order.id]);

  async function submit() {
    setBusy(true);
    try {
      const result = await api<OrderDetail>(`/orders/${order.id}/fulfillments`, {
        method: 'POST',
        body: JSON.stringify({
          lines: Object.entries(quantities)
            .map(([lineId, quantity]) => ({ lineId: Number(lineId), quantity: Number(quantity) }))
            .filter((line) => line.quantity > 0),
          carrier: carrier.trim() || undefined,
          trackingNumber: trackingNumber.trim() || undefined,
        }),
      });
      toast(t('Fulfilment created'), 'success', order.code);
      onDone(result);
    } catch (cause) {
      toast(t('Could not create the fulfilment'), 'error', (cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('Fulfil items')}
      description={t('Choose how many items leave the warehouse now.')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button variant="primary" loading={busy} onClick={submit}>
            {t('Create fulfilment')}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {remaining.map((line) => (
          <div key={line.id} className="flex items-center gap-3 rounded-lg border border-line px-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12.5px] text-ink">{line.name}</p>
              <p className="text-[10.5px] text-faint">
                {line.sku} · {t('{count} remaining', { count: line.quantity - line.fulfilledQuantity })}
              </p>
            </div>
            <Input
              type="number"
              min="0"
              max={line.quantity - line.fulfilledQuantity}
              value={quantities[line.id] ?? 0}
              onChange={(event) =>
                setQuantities((current) => ({ ...current, [line.id]: Number(event.target.value) || 0 }))
              }
              className="w-20"
            />
          </div>
        ))}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('Carrier')}>
            <Input value={carrier} onChange={(event) => setCarrier(event.target.value)} placeholder="DHL" />
          </Field>
          <Field label={t('Tracking number')}>
            <Input
              value={trackingNumber}
              onChange={(event) => setTracking(event.target.value)}
              placeholder="JD014600006281230873"
            />
          </Field>
        </div>
      </div>
    </Modal>
  );
}

function RefundModal({
  order,
  open,
  onClose,
  onDone,
}: {
  order: OrderDetail;
  open: boolean;
  onClose: () => void;
  onDone: (order: OrderDetail) => void;
}) {
  const { t } = useI18n();
  const { toast } = useToast();
  const refunded = order.refunds
    .filter((refund) => ['Pending', 'Refunded'].includes(refund.state))
    .reduce((sum, refund) => sum + refund.amountCents, 0);
  const refundable = Math.max(0, order.totalCents - refunded);
  const [amount, setAmount] = useState(refundable / 100);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setAmount(refundable / 100);
    setReason('');
  }, [open, refundable]);

  async function submit() {
    setBusy(true);
    try {
      const result = await api<OrderDetail>(`/orders/${order.id}/refunds`, {
        method: 'POST',
        body: JSON.stringify({
          amountCents: Math.round(amount * 100),
          reason: reason.trim() || undefined,
        }),
      });
      toast(t('Refund recorded'), 'success', order.code);
      onDone(result);
    } catch (cause) {
      toast(t('Could not record the refund'), 'error', (cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('Record a refund')}
      description={t('{amount} can still be refunded on this order.', {
        amount: money(refundable, order.currency),
      })}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button
            variant="primary"
            loading={busy}
            disabled={amount <= 0 || amount * 100 > refundable}
            onClick={submit}
          >
            {t('Record refund')}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label={t('Amount')} hint={`${order.currency} · ${t('up to {amount}', { amount: money(refundable, order.currency) })}`}>
          <Input
            type="number"
            min="0"
            step="0.01"
            value={amount}
            onChange={(event) => setAmount(Number(event.target.value) || 0)}
          />
        </Field>
        <Field label={t('Reason (optional)')}>
          <Textarea value={reason} onChange={(event) => setReason(event.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

function OrderDetailView({ id, onBack }: { id: number; onBack: () => void }) {
  const { data, loading, error, refetch } = useApi<OrderDetail>(`/orders/${id}`);
  const { t } = useI18n();
  const { toast } = useToast();
  const [transition, setTransition] = useState<OrderTransition | null>(null);
  const [note, setNote] = useState('');
  const [applying, setApplying] = useState(false);
  const [linesOpen, setLinesOpen] = useState(false);
  const [fulfilling, setFulfilling] = useState(false);
  const [refunding, setRefunding] = useState(false);

  async function markDelivered(fulfillmentId: number) {
    try {
      await api(`/orders/${id}/fulfillments/${fulfillmentId}`, {
        method: 'PATCH',
        body: JSON.stringify({ state: 'Delivered' }),
      });
      toast(t('Order updated'), 'success');
      refetch();
    } catch (cause) {
      toast(t('Could not update the fulfilment'), 'error', (cause as Error).message);
    }
  }

  async function markRefunded(refundId: number) {
    try {
      await api(`/orders/${id}/refunds/${refundId}`, {
        method: 'PATCH',
        body: JSON.stringify({ state: 'Refunded' }),
      });
      toast(t('Refund recorded'), 'success');
      refetch();
    } catch (cause) {
      toast(t('Could not update the refund'), 'error', (cause as Error).message);
    }
  }

  async function applyTransition() {
    if (!transition) return;
    setApplying(true);
    try {
      await api(`/orders/${id}/transitions`, {
        method: 'POST',
        body: JSON.stringify({ transition: transition.id, note: note.trim() || undefined }),
      });
      toast(
        transition.to === 'Cancelled' ? t('Order cancelled') : t('Order updated'),
        'success',
        t(transition.label),
      );
      setTransition(null);
      setNote('');
      refetch();
    } catch (cause) {
      toast(t('Transition failed'), 'error', (cause as Error).message);
    } finally {
      setApplying(false);
    }
  }

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="skeleton h-8 w-56" />
        <Card className="p-5">
          <TableSkeleton rows={4} columns={4} />
        </Card>
      </div>
    );
  }

  if (error || !data) {
    return (
      <Card>
        <ErrorState message={error ?? t('Order not found')} onRetry={refetch} />
        <div className="flex justify-center pb-6">
          <Button variant="secondary" icon="arrowLeft" onClick={onBack}>
            {t('Back to orders')}
          </Button>
        </div>
      </Card>
    );
  }

  const sequence = ORDER_STATE_SEQUENCE;
  const currentIndex = sequence.indexOf(data.state);
  const cancelled = data.state === 'Cancelled';

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="mb-2 inline-flex items-center gap-1.5 text-[12px] text-muted transition hover:text-ink"
          >
            <Icon name="arrowLeft" size={13} />
            {t('Orders')}
          </button>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-ink">{data.code}</h1>
            <Badge tone={stateTone(data.state)} dot>
              {stateLabel(data.state)}
            </Badge>
            <Badge tone={paymentTone(data.paymentState)}>{paymentLabel(data.paymentState)}</Badge>
            <Badge tone={fulfillmentTone(data.fulfillmentState)}>{fulfillmentLabel(data.fulfillmentState)}</Badge>
          </div>
          <p className="mt-1 text-[12px] text-muted">
            {t('Placed {date} · {count} line items · {currency}', {
              date: formatDateTime(data.placedAt),
              count: data.lineCount ?? data.lines.length,
              currency: data.currency,
            })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {['Draft', 'ArrangingPayment'].includes(data.state) ? (
            <Button variant="secondary" icon="edit" onClick={() => setLinesOpen(true)}>
              {t('Edit lines')}
            </Button>
          ) : null}
          {data.paymentState === 'Settled' &&
          data.lines.some((line) => line.quantity > line.fulfilledQuantity) ? (
            <Button variant="secondary" icon="truck" onClick={() => setFulfilling(true)}>
              {t('Fulfil items')}
            </Button>
          ) : null}
          {['Settled', 'Refunded'].includes(data.paymentState) ? (
            <Button variant="secondary" icon="wallet" onClick={() => setRefunding(true)}>
              {t('Refund')}
            </Button>
          ) : null}
          {data.transitions.map((item) => (
            <Button
              key={item.id}
              variant={item.tone === 'danger' ? 'dangerGhost' : 'primary'}
              icon={item.tone === 'danger' ? 'x' : 'arrowRight'}
              onClick={() => {
                setTransition(item);
                setNote('');
              }}
            >
              {t(item.label)}
            </Button>
          ))}
        </div>
      </div>

      {!cancelled ? (
        <Card className="p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            {sequence.map((state, index) => {
              const done = currentIndex >= index;
              const active = currentIndex === index;
              return (
                <div key={state} className="flex flex-1 items-center gap-2">
                  <span
                    className={
                      done
                        ? 'flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white'
                        : 'flex size-6 shrink-0 items-center justify-center rounded-full border border-line bg-white text-faint'
                    }
                  >
                    <Icon name={done ? 'check' : 'clock'} size={12} />
                  </span>
                  <span
                    className={
                      active
                        ? 'text-[12px] font-medium text-ink'
                        : done
                          ? 'text-[12px] text-ink-soft'
                          : 'text-[12px] text-faint'
                    }
                  >
                    {stateLabel(state)}
                  </span>
                  {index < sequence.length - 1 ? (
                    <span className={done ? 'hidden h-px flex-1 bg-brand-200 sm:block' : 'hidden h-px flex-1 bg-line sm:block'} />
                  ) : null}
                </div>
              );
            })}
          </div>
        </Card>
      ) : (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[12.5px] text-rose-700">
          <Icon name="alert" size={15} />
          {t('This order was cancelled. Stock was restored and the payment record is void.')}
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <div className="space-y-4">
          <Card>
            <SectionHeading
              title={t('Line items')}
              description={t('{count} items', { count: data.lines.length })}
            />
            <Table className="min-w-0">
              <thead>
                <tr>
                  <Th>{t('Item')}</Th>
                  <Th align="right">{t('Unit price')}</Th>
                  <Th align="center">{t('Qty')}</Th>
                  <Th align="right">{t('Total')}</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.lines.map((line) => (
                  <tr key={line.id}>
                    <Td>
                      <p className="font-medium text-ink">{line.name}</p>
                      <p className="text-[11px] text-faint">{line.sku}</p>
                    </Td>
                    <Td align="right" className="tabular-nums">
                      {money(line.unitPriceCents, data.currency)}
                    </Td>
                    <Td align="center" className="tabular-nums">
                      {line.quantity}
                    </Td>
                    <Td align="right" className="font-medium tabular-nums text-ink">
                      {money(line.totalCents, data.currency)}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <div className="border-t border-line px-5 py-3">
              <div className="ml-auto max-w-[280px] space-y-1.5 text-[12.5px]">
                <div className="flex justify-between text-muted">
                  <span>{t('Subtotal')}</span>
                  <span className="tabular-nums text-ink-soft">{money(data.subtotalCents, data.currency)}</span>
                </div>
                {data.discountCents > 0 ? (
                  <div className="flex justify-between text-muted">
                    <span>{t('Discount')}</span>
                    <span className="tabular-nums text-emerald-700">
                      −{money(data.discountCents, data.currency)}
                    </span>
                  </div>
                ) : null}
                <div className="flex justify-between text-muted">
                  <span>{t('Shipping')}</span>
                  <span className="tabular-nums text-ink-soft">{money(data.shippingCents, data.currency)}</span>
                </div>
                <div className="flex justify-between text-muted">
                  <span>{t('Tax')}</span>
                  <span className="tabular-nums text-ink-soft">{money(data.taxCents, data.currency)}</span>
                </div>
                <div className="flex justify-between border-t border-line pt-1.5 text-[13.5px] font-semibold text-ink">
                  <span>{t('Total')}</span>
                  <span className="tabular-nums">{money(data.totalCents, data.currency)}</span>
                </div>
                {data.promotions.length > 0 ? (
                  <div className="space-y-1 border-t border-line pt-2 text-[11px] text-muted">
                    {data.promotions.map((promotion) => (
                      <div key={promotion.id} className="flex justify-between gap-2">
                        <span className="truncate">
                          {promotion.code} · {promotion.name}
                        </span>
                        <span className="tabular-nums">
                          −{money(promotion.discountCents, data.currency)}
                          {promotion.reversedAt ? ` · ${t('reversed')}` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          </Card>

          <Card>
            <SectionHeading title={t('Timeline')} description={t('Immutable event history')} />
            <div className="px-5 pb-5">
              <ol className="relative space-y-4 border-l border-line pl-4">
                {data.events.map((event) => (
                  <li key={event.id} className="relative">
                    <span className="absolute -left-[21px] top-1 flex size-2 items-center justify-center rounded-full border-2 border-white bg-brand-500" />
                    <p className="text-[12.5px] leading-5 text-ink-soft">{eventLabel(event.type, event.message)}</p>
                    <p className="mt-0.5 text-[10.5px] text-faint">
                      {eventAuthor(event.author)} · {formatDateTime(event.createdAt)} ·{' '}
                      {relativeTime(event.createdAt)}
                    </p>
                  </li>
                ))}
              </ol>
            </div>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <SectionHeading title={t('Customer')} />
            <div className="px-5 pb-4">
              <p className="text-[13px] font-medium text-ink">{data.customerName}</p>
              <p className="text-[11.5px] text-muted">{data.customerEmail ?? t('No customer attached')}</p>
              {data.customerId ? (
                <Button
                  size="sm"
                  variant="secondary"
                  className="mt-3 w-full"
                  icon="external"
                  onClick={() => {
                    window.location.href = `/customers/?id=${data.customerId}`;
                  }}
                >
                  {t('Open customer')}
                </Button>
              ) : null}
            </div>
          </Card>

          <Card>
            <SectionHeading title={t('Shipping address')} />
            <div className="px-5 pb-4 text-[12.5px] leading-6 text-ink-soft">
              {data.shippingAddress ? (
                <>
                  <p className="font-medium text-ink">{data.shippingAddress.fullName}</p>
                  <p>{data.shippingAddress.street}</p>
                  <p>
                    {data.shippingAddress.city}
                    {data.shippingAddress.province ? `, ${data.shippingAddress.province}` : ''}{' '}
                    {data.shippingAddress.postalCode}
                  </p>
                  <p>{data.shippingAddress.country}</p>
                  {data.shippingAddress.phone ? (
                    <p className="mt-1 text-[11.5px] text-muted">{data.shippingAddress.phone}</p>
                  ) : null}
                </>
              ) : (
                <p className="text-muted">{t('No address on file')}</p>
              )}
            </div>
          </Card>

          <Card>
            <SectionHeading title={t('Payment')} />
            <div className="space-y-2 px-5 pb-4 text-[12px]">
              <div className="flex items-center justify-between">
                <span className="text-muted">{t('State')}</span>
                <Badge tone={paymentTone(data.paymentState)}>{paymentLabel(data.paymentState)}</Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted">{t('Fulfilment')}</span>
                <Badge tone={fulfillmentTone(data.fulfillmentState)}>{fulfillmentLabel(data.fulfillmentState)}</Badge>
              </div>
              <div className="flex items-center justify-between border-t border-line pt-2">
                <span className="text-muted">{t('Amount')}</span>
                <span className="font-medium tabular-nums text-ink">{money(data.totalCents, data.currency)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted">{t('Placed')}</span>
                <span className="text-ink-soft">{formatDate(data.placedAt)}</span>
              </div>
            </div>
          </Card>

          <Card>
            <SectionHeading
              title={t('Fulfilments')}
              description={t('{count} shipments', { count: data.fulfillments.length })}
            />
            <div className="space-y-2 px-5 pb-4">
              {data.fulfillments.length === 0 ? (
                <p className="text-[12px] text-muted">{t('Nothing shipped yet')}</p>
              ) : (
                data.fulfillments.map((fulfillment) => (
                  <div key={fulfillment.id} className="rounded-lg border border-line px-3 py-2 text-[11.5px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-ink-soft">{fulfillment.code}</span>
                      <Badge tone={fulfillment.state === 'Delivered' ? 'green' : 'violet'}>
                        {t(fulfillment.state)}
                      </Badge>
                    </div>
                    <p className="mt-1 text-faint">
                      {fulfillment.lines.map((line) => `${line.sku} × ${line.quantity}`).join(', ')}
                    </p>
                    {fulfillment.trackingNumber ? (
                      <p className="text-faint">
                        {fulfillment.carrier ?? t('Carrier')} · {fulfillment.trackingNumber}
                      </p>
                    ) : null}
                    {fulfillment.state !== 'Delivered' ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="mt-1 h-6 px-1 text-[11px]"
                        onClick={() => markDelivered(fulfillment.id)}
                      >
                        {t('Mark delivered')}
                      </Button>
                    ) : null}
                  </div>
                ))
              )}
            </div>
          </Card>

          <Card>
            <SectionHeading
              title={t('Refunds')}
              description={t('{count} refund records', { count: data.refunds.length })}
            />
            <div className="space-y-2 px-5 pb-4">
              {data.refunds.length === 0 ? (
                <p className="text-[12px] text-muted">{t('No refunds recorded')}</p>
              ) : (
                data.refunds.map((refund) => (
                  <div key={refund.id} className="rounded-lg border border-line px-3 py-2 text-[11.5px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium tabular-nums text-ink">
                        {money(refund.amountCents, data.currency)}
                      </span>
                      <Badge tone={refund.state === 'Refunded' ? 'green' : 'amber'}>
                        {t(refund.state)}
                      </Badge>
                    </div>
                    {refund.reason ? <p className="mt-1 text-faint">{refund.reason}</p> : null}
                    {refund.state === 'Pending' ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="mt-1 h-6 px-1 text-[11px]"
                        onClick={() => markRefunded(refund.id)}
                      >
                        {t('Mark refunded')}
                      </Button>
                    ) : null}
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      </div>

      <OrderLinesModal
        open={linesOpen}
        order={data}
        onClose={() => setLinesOpen(false)}
        onSaved={() => {
          setLinesOpen(false);
          refetch();
        }}
      />
      {fulfilling ? (
        <FulfillModal
          order={data}
          open
          onClose={() => setFulfilling(false)}
          onDone={() => {
            setFulfilling(false);
            refetch();
          }}
        />
      ) : null}
      {refunding ? (
        <RefundModal
          order={data}
          open
          onClose={() => setRefunding(false)}
          onDone={() => {
            setRefunding(false);
            refetch();
          }}
        />
      ) : null}

      <Modal
        open={Boolean(transition)}
        onClose={() => setTransition(null)}
        title={transition ? t(transition.label) : t('Update order')}
        description={
          transition
            ? t('Move the order from {from} to {to}.', {
                from: stateLabel(data.state),
                to: stateLabel(transition.to),
              })
            : undefined
        }
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setTransition(null)}>
              {t('Cancel')}
            </Button>
            <Button
              variant={transition?.tone === 'danger' ? 'danger' : 'primary'}
              loading={applying}
              onClick={applyTransition}
            >
              {transition ? t(transition.label) : t('Apply')}
            </Button>
          </>
        }
      >
        <Field
          label={t('Note (optional)')}
          hint={t('Stored on the order timeline and visible to operators.')}
        >
          <Textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder={t('e.g. Tracking number added')}
          />
        </Field>
      </Modal>
    </div>
  );
}

function OrdersContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t } = useI18n();
  const detailId = searchParams.get('id');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounced(search, 300);
  const [state, setState] = useState('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);

  const query = new URLSearchParams();
  if (debouncedSearch.trim()) query.set('search', debouncedSearch.trim());
  if (state) query.set('state', state);
  query.set('page', String(page));
  query.set('pageSize', '12');

  const { data, loading, error, refetch } = useApi<OrderListResponse>(`/orders?${query.toString()}`);

  if (detailId) {
    return <OrderDetailView id={Number(detailId)} onBack={() => router.push('/orders/')} />;
  }

  const totalOrders = data ? Object.values(data.stateCounts).reduce((sum, count) => sum + count, 0) : 0;
  const items = data?.items ?? [];
  const stateTabs = [
    { id: '', label: t('All') },
    { id: 'ArrangingPayment', label: t('Awaiting payment') },
    { id: 'PaymentAuthorized', label: t('Authorized') },
    { id: 'PaymentSettled', label: t('Paid') },
    { id: 'Shipped', label: t('Shipped') },
    { id: 'Delivered', label: t('Delivered') },
    { id: 'Cancelled', label: t('Cancelled') },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('Orders')}
        description={t('Track and progress every order through the pipeline.')}
        meta={<Badge tone="gray">{t('{count} orders', { count: totalOrders })}</Badge>}
        actions={
          <>
            <Button variant="primary" icon="plus" onClick={() => setCreating(true)}>
              {t('New order')}
            </Button>
            <Button variant="secondary" icon="refresh" onClick={refetch}>
              {t('Refresh')}
            </Button>
          </>
        }
      />

      <Card>
        <div className="flex gap-1 overflow-x-auto border-b border-line px-2">
          {stateTabs.map((tab) => {
            const count = tab.id ? data?.stateCounts[tab.id] ?? 0 : totalOrders;
            const active = state === tab.id;
            return (
              <button
                key={tab.id || 'all'}
                type="button"
                onClick={() => {
                  setState(tab.id);
                  setPage(1);
                }}
                className={
                  active
                    ? 'relative flex items-center gap-1.5 whitespace-nowrap px-3 py-2.5 text-[12.5px] font-medium text-ink'
                    : 'flex items-center gap-1.5 whitespace-nowrap px-3 py-2.5 text-[12.5px] text-muted transition hover:text-ink-soft'
                }
              >
                {tab.label}
                <span
                  className={
                    active
                      ? 'rounded-full bg-brand-50 px-1.5 py-0.5 text-[10px] text-brand-700'
                      : 'rounded-full bg-canvas px-1.5 py-0.5 text-[10px] text-muted'
                  }
                >
                  {count}
                </span>
                {active ? <span className="absolute inset-x-2 -bottom-px h-[2px] rounded-full bg-brand-600" /> : null}
              </button>
            );
          })}
        </div>

        <div className="border-b border-line p-3.5">
          <SearchInput
            value={search}
            onChange={(value) => {
              setSearch(value);
              setPage(1);
            }}
            placeholder={t('Search order code, customer or email…')}
            className="w-full sm:w-[340px]"
          />
        </div>

        {error ? <ErrorState message={error} onRetry={refetch} /> : null}

        {loading && !data ? (
          <TableSkeleton rows={8} columns={6} />
        ) : items.length === 0 ? (
          <EmptyState
            icon="cart"
            title={t('No orders here')}
            description={t('Try another state filter or search term.')}
          />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>{t('Order')}</Th>
                  <Th>{t('Customer')}</Th>
                  <Th align="center">{t('Items')}</Th>
                  <Th align="right">{t('Total')}</Th>
                  <Th>{t('Payment')}</Th>
                  <Th>{t('Fulfilment')}</Th>
                  <Th>{t('State')}</Th>
                  <Th className="w-8" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {items.map((order) => (
                  <tr
                    key={order.id}
                    onClick={() => router.push(`/orders/?id=${order.id}`)}
                    className="group cursor-pointer transition hover:bg-canvas/60"
                  >
                    <Td>
                      <p className="font-medium text-ink group-hover:text-brand-700">{order.code}</p>
                      <p className="text-[11px] text-faint">
                        {formatDate(order.placedAt)} · {relativeTime(order.placedAt)}
                      </p>
                    </Td>
                    <Td>
                      <p className="text-[12.5px] text-ink-soft">{order.customerName}</p>
                      <p className="text-[11px] text-faint">{order.customerEmail}</p>
                    </Td>
                    <Td align="center" className="tabular-nums">
                      {order.lineCount}
                    </Td>
                    <Td align="right" className="font-medium tabular-nums text-ink">
                      {money(order.totalCents, order.currency)}
                    </Td>
                    <Td>
                      <Badge tone={paymentTone(order.paymentState)}>{paymentLabel(order.paymentState)}</Badge>
                    </Td>
                    <Td>
                      <Badge tone={fulfillmentTone(order.fulfillmentState)}>{fulfillmentLabel(order.fulfillmentState)}</Badge>
                    </Td>
                    <Td>
                      <Badge tone={stateTone(order.state)} dot>
                        {stateLabel(order.state)}
                      </Badge>
                    </Td>
                    <Td>
                      <Icon
                        name="chevronRight"
                        size={15}
                        className="text-faint opacity-0 transition group-hover:opacity-100"
                      />
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            {data ? (
              <Pagination
                page={data.page}
                pageCount={data.pageCount}
                total={data.total}
                pageSize={data.pageSize}
                onPage={setPage}
              />
            ) : null}
          </>
        )}
      </Card>

      <OrderLinesModal
        open={creating}
        onClose={() => setCreating(false)}
        onSaved={(order) => {
          setCreating(false);
          refetch();
          router.push(`/orders/?id=${order.id}`);
        }}
      />
    </div>
  );
}

export default function OrdersPage() {
  return (
    <AppShell>
      <Suspense fallback={<div className="skeleton h-64 w-full" />}>
        <OrdersContent />
      </Suspense>
    </AppShell>
  );
}
