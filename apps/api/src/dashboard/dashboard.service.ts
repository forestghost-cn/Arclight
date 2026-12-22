import { Injectable } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { CacheService } from '../infra/cache.service';
import { ChannelsService } from '../channels/channels.service';
import { OrdersService } from '../orders/orders.service';
import { iso, num } from '../common/http';

function delta(current: number, previous: number): number | null {
  if (!previous) return current > 0 ? 100 : null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

@Injectable()
export class DashboardService {
  constructor(
    private readonly db: DbService,
    private readonly cache: CacheService,
    private readonly channels: ChannelsService,
    private readonly orders: OrdersService,
  ) {}

  async summary(rawDays: unknown) {
    const days = Math.min(180, Math.max(7, Math.floor(num(rawDays, 30))));
    const channel = await this.channels.active();
    const channelId = channel.id;
    const key = `va:dashboard:${await this.cache.version('dashboard')}:${channelId}:${days}`;
    const cached = await this.cache.get<unknown>(key);
    if (cached) return cached;

    const now = new Date();
    const from = new Date(now.getTime() - (days - 1) * 86400000);
    const prevFrom = new Date(now.getTime() - (days * 2 - 1) * 86400000);
    const fromIso = from.toISOString();
    const prevIso = prevFrom.toISOString();

    const totals = await this.db.queryOne<Record<string, unknown>>(
      `SELECT
         COALESCE(SUM(total_cents) FILTER (WHERE placed_at >= $1 AND state <> 'Cancelled'), 0)::bigint AS revenue,
         COUNT(*) FILTER (WHERE placed_at >= $1 AND state <> 'Cancelled')::int AS orders,
         COALESCE(AVG(total_cents) FILTER (WHERE placed_at >= $1 AND state <> 'Cancelled'), 0)::int AS aov,
         COALESCE(SUM(total_cents) FILTER (WHERE placed_at >= $2 AND placed_at < $1 AND state <> 'Cancelled'), 0)::bigint AS prev_revenue,
         COUNT(*) FILTER (WHERE placed_at >= $2 AND placed_at < $1 AND state <> 'Cancelled')::int AS prev_orders,
         COALESCE(AVG(total_cents) FILTER (WHERE placed_at >= $2 AND placed_at < $1 AND state <> 'Cancelled'), 0)::int AS prev_aov
       FROM shop_order WHERE channel_id = $3`,
      [fromIso, prevIso, channelId],
    );

    const newCustomers = await this.db.queryOne<{ count: number }>(
      'SELECT COUNT(*)::int AS count FROM customer WHERE created_at >= $1',
      [fromIso],
    );
    const prevCustomers = await this.db.queryOne<{ count: number }>(
      'SELECT COUNT(*)::int AS count FROM customer WHERE created_at >= $1 AND created_at < $2',
      [prevIso, fromIso],
    );

    const seriesRows = await this.db.query<Record<string, unknown>>(
      `SELECT to_char(d, 'YYYY-MM-DD') AS day,
              COALESCE((SELECT SUM(o.total_cents) FROM shop_order o
                WHERE o.state <> 'Cancelled' AND o.channel_id = $2
                  AND o.placed_at >= d AND o.placed_at < d + interval '1 day'), 0)::bigint AS revenue,
              COALESCE((SELECT COUNT(*) FROM shop_order o
                WHERE o.state <> 'Cancelled' AND o.channel_id = $2
                  AND o.placed_at >= d AND o.placed_at < d + interval '1 day'), 0)::int AS orders
       FROM generate_series(date_trunc('day', now()) - ($1::int - 1) * interval '1 day',
                            date_trunc('day', now()), interval '1 day') AS d
       ORDER BY d ASC`,
      [days, channelId],
    );

    const topRows = await this.db.query<Record<string, unknown>>(
      `SELECT l.variant_id, l.name, l.sku, SUM(l.quantity)::int AS quantity,
              SUM(l.quantity * l.unit_price_cents)::int AS revenue
       FROM order_line l JOIN shop_order o ON o.id = l.order_id
       WHERE o.state <> 'Cancelled' AND o.placed_at >= $1 AND o.channel_id = $2
       GROUP BY l.variant_id, l.name, l.sku
       ORDER BY revenue DESC LIMIT 5`,
      [fromIso, channelId],
    );

    const stateRows = await this.db.query<{ state: string; count: number }>(
      `SELECT state, COUNT(*)::int AS count FROM shop_order
       WHERE placed_at >= $1 AND channel_id = $2 GROUP BY state ORDER BY count DESC`,
      [fromIso, channelId],
    );

    const lowStock = await this.db.query<Record<string, unknown>>(
      `SELECT v.id, v.name, v.sku, v.stock_on_hand, p.id AS product_id, p.name AS product_name
       FROM product_variant v JOIN product p ON p.id = v.product_id
       WHERE v.enabled AND p.enabled AND v.stock_on_hand <= 8 AND v.channel_id = $1
       ORDER BY v.stock_on_hand ASC LIMIT 6`,
      [channelId],
    );

    const recent = await this.db.query<Record<string, unknown>>(
      `SELECT o.id, o.code, o.state, o.total_cents, o.placed_at,
              c.first_name, c.last_name, c.email
       FROM shop_order o LEFT JOIN customer c ON c.id = o.customer_id
       WHERE o.channel_id = $1
       ORDER BY o.placed_at DESC NULLS LAST, o.id DESC LIMIT 6`,
      [channelId],
    );

    const revenue = num(totals?.revenue);
    const orders = num(totals?.orders);
    const aov = num(totals?.aov);
    const prevRevenue = num(totals?.prev_revenue);
    const prevOrders = num(totals?.prev_orders);
    const prevAov = num(totals?.prev_aov);
    const customers = num(newCustomers?.count);
    const prevNewCustomers = num(prevCustomers?.count);

    const payload = {
      currency: channel.currency || 'USD',
      channel: { id: channel.id, code: channel.code, name: channel.name },
      range: { days, from: fromIso, to: now.toISOString() },
      metrics: {
        revenueCents: revenue,
        orders,
        newCustomers: customers,
        averageOrderCents: aov,
        revenueDelta: delta(revenue, prevRevenue),
        ordersDelta: delta(orders, prevOrders),
        customersDelta: delta(customers, prevNewCustomers),
        averageOrderDelta: delta(aov, prevAov),
      },
      series: seriesRows.map((row) => ({
        day: row.day,
        revenueCents: num(row.revenue),
        orders: num(row.orders),
      })),
      topProducts: topRows.map((row) => ({
        variantId: num(row.variant_id),
        name: row.name,
        sku: row.sku,
        quantity: num(row.quantity),
        revenueCents: num(row.revenue),
      })),
      orderStates: stateRows.map((row) => ({ state: row.state, count: num(row.count) })),
      lowStock: lowStock.map((row) => ({
        id: num(row.id),
        name: row.name,
        sku: row.sku,
        stockOnHand: num(row.stock_on_hand),
        productId: num(row.product_id),
        productName: row.product_name,
      })),
      recentOrders: recent.map((row) => ({
        id: num(row.id),
        code: row.code,
        state: row.state,
        totalCents: num(row.total_cents),
        placedAt: iso(row.placed_at),
        customerName: row.first_name ? `${row.first_name} ${row.last_name}` : 'Guest checkout',
        customerEmail: row.email,
      })),
      activity: await this.orders.recentActivity(6),
    };

    await this.cache.set(key, payload, 30);
    return payload;
  }
}
