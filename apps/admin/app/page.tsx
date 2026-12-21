'use client';

import Link from 'next/link';
import { useState } from 'react';
import { AppShell } from '@/components/shell';
import { Icon } from '@/components/icons';
import { Donut, RevenueChart, Sparkline } from '@/components/charts';
import {
  Badge,
  Button,
  Card,
  ErrorState,
  PageHeader,
  SectionHeading,
  Segmented,
  Skeleton,
  Table,
  Td,
  Th,
} from '@/components/ui';
import { useApi } from '@/lib/api';
import { compactMoney, cn, eventAuthor, eventLabel, money, relativeTime, stateLabel, stateTone } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import type { DashboardData } from '@/lib/types';

const STATE_COLORS: Record<string, string> = {
  ArrangingPayment: '#f59e0b',
  PaymentAuthorized: '#0ea5e9',
  PaymentSettled: '#14b8a6',
  PartiallyShipped: '#6366f1',
  Shipped: '#8b5cf6',
  PartiallyDelivered: '#a855f7',
  Delivered: '#10b981',
  Cancelled: '#98a2b3',
};

function MetricCard({
  label,
  value,
  delta,
  hint,
  icon,
  spark,
}: {
  label: string;
  value: string;
  delta: number | null;
  hint: string;
  icon: 'trendUp' | 'cart' | 'users' | 'card';
  spark?: number[];
}) {
  const { t } = useI18n();
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-[11.5px] font-medium text-muted">{label}</p>
          <p className="mt-1.5 text-[23px] font-semibold tracking-[-0.02em] tabular-nums text-ink">{value}</p>
        </div>
        <span className="flex size-8 items-center justify-center rounded-lg border border-line bg-elevated text-muted">
          <Icon name={icon} size={15} />
        </span>
      </div>
      <div className="mt-3 flex items-end justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px]">
          {delta === null ? (
            <span className="text-faint">{t('No prior data')}</span>
          ) : (
            <span
              className={cn(
                'inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-medium',
                delta >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700',
              )}
            >
              <Icon name={delta >= 0 ? 'arrowUpRight' : 'arrowDownRight'} size={11} />
              {Math.abs(delta)}%
            </span>
          )}
          <span className="text-faint">{hint}</span>
        </div>
        {spark ? <Sparkline values={spark} /> : null}
      </div>
    </Card>
  );
}

function DashboardContent() {
  const { t } = useI18n();
  const [days, setDays] = useState('30');
  const { data, loading, error, refetch } = useApi<DashboardData>(`/dashboard?days=${days}`);

  return (
    <div className="space-y-5">
      <PageHeader
        title={t('Dashboard')}
        description={t('Trading performance for the Default Channel.')}
        actions={
          <>
            <Segmented
              value={days}
              onChange={setDays}
              options={[
                { value: '7', label: t('7 days') },
                { value: '30', label: t('30 days') },
                { value: '90', label: t('90 days') },
              ]}
            />
            <Link href="/orders/">
              <Button variant="secondary" icon="arrowRight">
                {t('View orders')}
              </Button>
            </Link>
          </>
        }
      />

      {error ? <Card><ErrorState message={error} onRetry={refetch} /></Card> : null}

      {loading && !data ? (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((item) => (
              <Card key={item} className="space-y-3 p-4">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-7 w-32" />
                <Skeleton className="h-3 w-20" />
              </Card>
            ))}
          </div>
          <div className="grid gap-4 xl:grid-cols-3">
            <Card className="p-5 xl:col-span-2">
              <Skeleton className="mb-4 h-3 w-28" />
              <Skeleton className="h-[220px] w-full" />
            </Card>
            <Card className="p-5">
              <Skeleton className="mb-6 h-3 w-24" />
              <div className="flex justify-center">
                <Skeleton className="size-[150px] rounded-full" />
              </div>
            </Card>
          </div>
        </div>
      ) : null}

      {data ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              label={t('Net revenue')}
              value={money(data.metrics.revenueCents, data.currency)}
              delta={data.metrics.revenueDelta}
              hint={t('vs prior {days}d', { days: data.range.days })}
              icon="trendUp"
              spark={data.series.map((point) => point.revenueCents)}
            />
            <MetricCard
              label={t('Orders')}
              value={String(data.metrics.orders)}
              delta={data.metrics.ordersDelta}
              hint={t('vs prior {days}d', { days: data.range.days })}
              icon="cart"
              spark={data.series.map((point) => point.orders)}
            />
            <MetricCard
              label={t('New customers')}
              value={String(data.metrics.newCustomers)}
              delta={data.metrics.customersDelta}
              hint={t('in last {days}d', { days: data.range.days })}
              icon="users"
            />
            <MetricCard
              label={t('Average order')}
              value={money(data.metrics.averageOrderCents, data.currency)}
              delta={data.metrics.averageOrderDelta}
              hint={t('per paid order')}
              icon="card"
            />
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            <Card className="xl:col-span-2">
              <SectionHeading
                title={t('Revenue')}
                description={t('Paid orders, last {days} days', { days: data.range.days })}
                action={<Badge tone="green" dot>{t('Live')}</Badge>}
              />
              <div className="px-4 pb-4">
                <RevenueChart
                  data={data.series.map((point) => ({ day: point.day, revenueCents: point.revenueCents }))}
                  currency={data.currency}
                />
              </div>
            </Card>

            <Card>
              <SectionHeading title={t('Order pipeline')} description={t('Current period by state')} />
              <div className="flex flex-col items-center gap-4 px-5 pb-5">
                <Donut
                  total={data.orderStates.reduce((sum, item) => sum + item.count, 0)}
                  segments={data.orderStates.map((item) => ({
                    value: item.count,
                    color: STATE_COLORS[item.state] ?? '#98a2b3',
                  }))}
                />
                <div className="w-full space-y-1.5">
                  {data.orderStates.slice(0, 6).map((item) => (
                    <div key={item.state} className="flex items-center gap-2 text-[12px]">
                      <span
                        className="size-1.5 rounded-full"
                        style={{ background: STATE_COLORS[item.state] ?? '#98a2b3' }}
                      />
                      <span className="text-ink-soft">{stateLabel(item.state)}</span>
                      <span className="ml-auto tabular-nums text-muted">{item.count}</span>
                    </div>
                  ))}
                </div>
              </div>
            </Card>
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            <Card className="overflow-hidden xl:col-span-2">
              <SectionHeading
                title={t('Recent orders')}
                description={t('Latest activity across the channel')}
                action={
                  <Link href="/orders/" className="text-[12px] font-medium text-brand-700 hover:underline">
                    {t('View all')}
                  </Link>
                }
              />
              <Table className="min-w-0">
                <thead>
                  <tr>
                    <Th>{t('Order')}</Th>
                    <Th>{t('Customer')}</Th>
                    <Th align="right">{t('Total')}</Th>
                    <Th>{t('State')}</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {data.recentOrders.map((order) => (
                    <tr key={order.id} className="transition hover:bg-canvas/60">
                      <Td>
                        <Link href={`/orders/?id=${order.id}`} className="font-medium text-ink hover:text-brand-700">
                          {order.code}
                        </Link>
                        <p className="mt-0.5 text-[11px] text-faint">{relativeTime(order.placedAt)}</p>
                      </Td>
                      <Td>
                        <p className="text-[12.5px] text-ink-soft">{order.customerName}</p>
                        <p className="text-[11px] text-faint">{order.customerEmail}</p>
                      </Td>
                      <Td align="right" className="font-medium tabular-nums text-ink">
                        {money(order.totalCents, data.currency)}
                      </Td>
                      <Td>
                        <Badge tone={stateTone(order.state)} dot>
                          {stateLabel(order.state)}
                        </Badge>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </Card>

            <Card>
              <SectionHeading title={t('Top products')} description={t('By revenue this period')} />
              <div className="divide-y divide-line px-5 pb-2">
                {data.topProducts.map((product, index) => (
                  <div key={`${product.variantId}-${index}`} className="flex items-center gap-3 py-2.5">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-canvas text-[11px] font-medium text-muted">
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12.5px] font-medium text-ink">{product.name}</p>
                      <p className="text-[10.5px] text-faint">
                        {product.sku} · {t('{count} sold', { count: product.quantity })}
                      </p>
                    </div>
                    <span className="text-[12px] font-medium tabular-nums text-ink-soft">
                      {compactMoney(product.revenueCents, data.currency)}
                    </span>
                  </div>
                ))}
                {data.topProducts.length === 0 ? (
                  <p className="py-8 text-center text-[12px] text-muted">{t('No sales in this period')}</p>
                ) : null}
              </div>
            </Card>
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <Card>
              <SectionHeading
                title={t('Low stock')}
                description={t('Variants at or below 8 units')}
                action={
                  <Link href="/products/" className="text-[12px] font-medium text-brand-700 hover:underline">
                    {t('Manage catalog')}
                  </Link>
                }
              />
              <div className="divide-y divide-line px-5 pb-2">
                {data.lowStock.map((variant) => (
                  <Link
                    key={variant.id}
                    href={`/products/?id=${variant.productId}`}
                    className="flex items-center gap-3 py-2.5 transition hover:opacity-80"
                  >
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-amber-50 text-amber-600">
                      <Icon name="archive" size={14} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12.5px] font-medium text-ink">{variant.productName}</p>
                      <p className="text-[10.5px] text-faint">{variant.sku}</p>
                    </div>
                    <Badge tone={variant.stockOnHand <= 3 ? 'red' : 'amber'}>
                      {t('{count} left', { count: variant.stockOnHand })}
                    </Badge>
                  </Link>
                ))}
                {data.lowStock.length === 0 ? (
                  <p className="py-8 text-center text-[12px] text-muted">{t('Stock levels look healthy')}</p>
                ) : null}
              </div>
            </Card>

            <Card>
              <SectionHeading title={t('Activity')} description={t('Auditable order events')} />
              <div className="px-5 pb-5">
                <ol className="relative space-y-3.5 border-l border-line pl-4">
                  {data.activity.map((event) => (
                    <li key={event.id} className="relative">
                      <span className="absolute -left-[21px] top-1 size-2 rounded-full border-2 border-white bg-brand-500" />
                      <p className="text-[12px] leading-5 text-ink-soft">
                        <span className="font-medium text-ink">{event.orderCode}</span> — {eventLabel(event.type, event.message)}
                      </p>
                      <p className="mt-0.5 text-[10.5px] text-faint">
                        {eventAuthor(event.author)} · {relativeTime(event.createdAt)}
                      </p>
                    </li>
                  ))}
                </ol>
                {data.activity.length === 0 ? (
                  <p className="py-6 text-center text-[12px] text-muted">{t('No events yet')}</p>
                ) : null}
              </div>
            </Card>
          </div>
        </>
      ) : null}
    </div>
  );
}

export default function DashboardPage() {
  return (
    <AppShell>
      <DashboardContent />
    </AppShell>
  );
}
