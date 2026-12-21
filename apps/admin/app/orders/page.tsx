'use client';

import { Suspense, useState } from 'react';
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
import type { OrderDetail, OrderListResponse, OrderTransition } from '@/lib/types';

function OrderDetailView({ id, onBack }: { id: number; onBack: () => void }) {
  const { data, loading, error, refetch } = useApi<OrderDetail>(`/orders/${id}`);
  const { t } = useI18n();
  const { toast } = useToast();
  const [transition, setTransition] = useState<OrderTransition | null>(null);
  const [note, setNote] = useState('');
  const [applying, setApplying] = useState(false);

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
        </div>
      </div>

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
          <Button variant="secondary" icon="refresh" onClick={refetch}>
            {t('Refresh')}
          </Button>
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
