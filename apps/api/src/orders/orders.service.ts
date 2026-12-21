import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { CacheService } from '../infra/cache.service';
import { NotificationsService } from '../notifications/notifications.service';
import { escapeLike, iso, num, pagination, searchTerm } from '../common/http';
import { AuthUser } from '../common/decorators';

interface OrderRow {
  id: number;
  code: string;
  state: string;
  payment_state: string;
  fulfillment_state: string;
  subtotal_cents: number;
  shipping_cents: number;
  tax_cents: number;
  total_cents: number;
  currency: string;
  placed_at: string | Date | null;
  created_at: string | Date;
  customer_id: number | null;
  customer_email: string | null;
  first_name: string | null;
  last_name: string | null;
}

interface Transition {
  id: string;
  label: string;
  to: string;
  payment?: string;
  fulfillment?: string;
  tone: 'primary' | 'neutral' | 'danger';
}

const FLOW: Record<string, Transition[]> = {
  Draft: [{ id: 'placeOrder', label: 'Add items and place order', to: 'ArrangingPayment', tone: 'primary' }],
  AddingItems: [{ id: 'placeOrder', label: 'Place order', to: 'ArrangingPayment', tone: 'primary' }],
  ArrangingPayment: [
    {
      id: 'authorizePayment',
      label: 'Authorize payment',
      to: 'PaymentAuthorized',
      payment: 'Authorized',
      tone: 'primary',
    },
  ],
  PaymentAuthorized: [
    { id: 'settlePayment', label: 'Settle payment', to: 'PaymentSettled', payment: 'Settled', tone: 'primary' },
  ],
  PaymentSettled: [
    { id: 'ship', label: 'Mark as shipped', to: 'Shipped', fulfillment: 'Shipped', tone: 'primary' },
  ],
  PartiallyShipped: [
    { id: 'ship', label: 'Mark as shipped', to: 'Shipped', fulfillment: 'Shipped', tone: 'primary' },
  ],
  Shipped: [
    { id: 'deliver', label: 'Mark as delivered', to: 'Delivered', fulfillment: 'Delivered', tone: 'primary' },
  ],
};

export const ORDER_STATES = [
  'ArrangingPayment',
  'PaymentAuthorized',
  'PaymentSettled',
  'PartiallyShipped',
  'Shipped',
  'Delivered',
  'Cancelled',
];

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    private readonly db: DbService,
    private readonly cache: CacheService,
    private readonly notifications: NotificationsService,
  ) {}

  private mapOrder(row: OrderRow) {
    return {
      id: num(row.id),
      code: row.code,
      state: row.state,
      paymentState: row.payment_state,
      fulfillmentState: row.fulfillment_state,
      subtotalCents: num(row.subtotal_cents),
      shippingCents: num(row.shipping_cents),
      taxCents: num(row.tax_cents),
      totalCents: num(row.total_cents),
      currency: row.currency,
      placedAt: iso(row.placed_at),
      createdAt: iso(row.created_at),
      customerId: row.customer_id ? num(row.customer_id) : null,
      customerName: row.first_name ? `${row.first_name} ${row.last_name}` : 'Guest checkout',
      customerEmail: row.customer_email,
    };
  }

  async list(raw: Record<string, unknown>) {
    const { page, pageSize, offset } = pagination(raw);
    const state = String(raw.state ?? '').trim();
    const search = searchTerm(raw.search);

    const where: string[] = [];
    const args: unknown[] = [];
    if (state) {
      args.push(state);
      where.push(`o.state = $${args.length}`);
    }
    if (search) {
      args.push(`%${escapeLike(search)}%`);
      where.push(
        `(o.code ILIKE $${args.length} OR c.email ILIKE $${args.length}
          OR c.first_name ILIKE $${args.length} OR c.last_name ILIKE $${args.length})`,
      );
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const rows = await this.db.query<OrderRow>(
      `SELECT o.*, c.email AS customer_email, c.first_name, c.last_name,
              (SELECT COUNT(*)::int FROM order_line l WHERE l.order_id = o.id) AS line_count
       FROM shop_order o
       LEFT JOIN customer c ON c.id = o.customer_id
       ${whereSql}
       ORDER BY o.placed_at DESC NULLS LAST, o.id DESC
       LIMIT $${args.length + 1} OFFSET $${args.length + 2}`,
      [...args, pageSize, offset],
    );
    const totalRow = await this.db.queryOne<{ total: number }>(
      `SELECT COUNT(*)::int AS total FROM shop_order o
       LEFT JOIN customer c ON c.id = o.customer_id ${whereSql}`,
      args,
    );
    const counts = await this.db.query<{ state: string; count: number }>(
      'SELECT state, COUNT(*)::int AS count FROM shop_order GROUP BY state',
    );

    const stateCounts: Record<string, number> = {};
    for (const item of counts) stateCounts[item.state] = num(item.count);
    const total = num(totalRow?.total);

    return {
      items: rows.map((row) => ({
        ...this.mapOrder(row),
        lineCount: num((row as unknown as Record<string, unknown>).line_count),
      })),
      total,
      page,
      pageSize,
      pageCount: Math.max(1, Math.ceil(total / pageSize)),
      stateCounts,
      states: ORDER_STATES,
    };
  }

  private async loadOrder(id: number): Promise<OrderRow> {
    const row = await this.db.queryOne<OrderRow>(
      `SELECT o.*, c.email AS customer_email, c.first_name, c.last_name
       FROM shop_order o LEFT JOIN customer c ON c.id = o.customer_id
       WHERE o.id = $1`,
      [id],
    );
    if (!row) throw new NotFoundException('Order not found');
    return row;
  }

  transitionsFor(state: string): Transition[] {
    const transitions = [...(FLOW[state] ?? [])];
    if (!['Delivered', 'Cancelled'].includes(state)) {
      transitions.push({
        id: 'cancel',
        label: 'Cancel order',
        to: 'Cancelled',
        payment: 'Cancelled',
        fulfillment: 'Cancelled',
        tone: 'danger',
      });
    }
    return transitions;
  }

  async getOrder(id: number) {
    const order = await this.loadOrder(id);
    const lines = await this.db.query<Record<string, unknown>>(
      'SELECT * FROM order_line WHERE order_id = $1 ORDER BY id ASC',
      [id],
    );
    const events = await this.db.query<Record<string, unknown>>(
      'SELECT * FROM order_event WHERE order_id = $1 ORDER BY created_at DESC, id DESC',
      [id],
    );
    const addresses = order.customer_id
      ? await this.db.query<Record<string, unknown>>(
          'SELECT * FROM customer_address WHERE customer_id = $1 ORDER BY is_default DESC, id ASC',
          [order.customer_id],
        )
      : [];

    return {
      ...this.mapOrder(order),
      lines: lines.map((line) => ({
        id: num(line.id),
        sku: line.sku,
        name: line.name,
        unitPriceCents: num(line.unit_price_cents),
        quantity: num(line.quantity),
        totalCents: num(line.unit_price_cents) * num(line.quantity),
      })),
      events: events.map((event) => ({
        id: num(event.id),
        type: event.type,
        message: event.message,
        author: event.author,
        createdAt: iso(event.created_at),
      })),
      shippingAddress: addresses[0]
        ? {
            id: num(addresses[0].id),
            fullName: addresses[0].full_name,
            street: addresses[0].street,
            city: addresses[0].city,
            province: addresses[0].province,
            postalCode: addresses[0].postal_code,
            country: addresses[0].country,
            phone: addresses[0].phone,
          }
        : null,
      transitions: this.transitionsFor(order.state),
    };
  }

  async transition(id: number, transitionId: string, note: string | undefined, user: AuthUser) {
    const order = await this.loadOrder(id);
    const transition = this.transitionsFor(order.state).find((item) => item.id === transitionId);
    if (!transition) {
      throw new BadRequestException(
        `"${transitionId}" is not available while the order is ${order.state}`,
      );
    }

    const payment = transition.payment ?? order.payment_state;
    const fulfillment = transition.fulfillment ?? order.fulfillment_state;
    const placedAt =
      order.placed_at ?? (transition.to === 'ArrangingPayment' ? new Date().toISOString() : null);
    const message = note?.trim()
      ? `${transition.label} — ${note.trim()}`
      : `${transition.label} by ${user.name}`;
    const wasPlaced = Boolean(order.placed_at);

    await this.db.transaction(async (query) => {
      // Optimistic concurrency: the state read above must still be current.
      const updated = await query(
        `UPDATE shop_order SET state = $1, payment_state = $2, fulfillment_state = $3,
           placed_at = COALESCE(placed_at, $4)
         WHERE id = $5 AND state = $6 RETURNING id`,
        [transition.to, payment, fulfillment, placedAt, id, order.state],
      );
      if (updated.length === 0) {
        throw new BadRequestException('This order changed in the meantime. Reload and try again.');
      }
      await query(
        `INSERT INTO order_event (order_id, type, message, author) VALUES ($1, $2, $3, $4)`,
        [id, `order.${transitionId}`, message, user.name],
      );
      if (transition.to === 'ArrangingPayment') {
        await query(
          `UPDATE product_variant v SET stock_on_hand = GREATEST(0, v.stock_on_hand - l.quantity)
           FROM order_line l WHERE l.order_id = $1 AND v.sku = l.sku`,
          [id],
        );
      }
      if (transition.to === 'Cancelled' && wasPlaced) {
        await query(
          `UPDATE product_variant v SET stock_on_hand = v.stock_on_hand + l.quantity
           FROM order_line l WHERE l.order_id = $1 AND v.sku = l.sku`,
          [id],
        );
      }
    });

    await this.cache.bump('dashboard');
    await this.cache.bump('catalog');
    try {
      await this.notifications.createForOrder(id, transition.to);
    } catch (error) {
      // The state change is already committed, so a mail failure must not turn
      // a successful transition into an error response.
      this.logger.warn(
        `Could not queue a notification for ${order.code}: ${(error as Error).message}`,
      );
    }
    return this.getOrder(id);
  }

  async recentActivity(limit = 6) {
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT e.*, o.code FROM order_event e
       JOIN shop_order o ON o.id = e.order_id
       ORDER BY e.created_at DESC, e.id DESC LIMIT $1`,
      [limit],
    );
    return rows.map((row) => ({
      id: num(row.id),
      type: row.type,
      message: row.message,
      author: row.author,
      createdAt: iso(row.created_at),
      orderCode: row.code,
      orderId: num(row.order_id),
    }));
  }
}
