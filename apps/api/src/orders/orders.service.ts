import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { CacheService } from '../infra/cache.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PricingService, type PricingLineInput } from '../pricing/pricing.service';
import { WebhooksService } from '../webhooks/webhooks.service';
import { ChannelsService } from '../channels/channels.service';
import { escapeLike, iso, num, pagination, searchTerm } from '../common/http';
import { AuthUser } from '../common/decorators';

interface OrderRow {
  id: number;
  code: string;
  state: string;
  payment_state: string;
  fulfillment_state: string;
  subtotal_cents: number;
  discount_cents: number;
  shipping_cents: number;
  tax_cents: number;
  total_cents: number;
  currency: string;
  coupon_codes: string | null;
  shipping_method_code: string | null;
  payment_method_code: string | null;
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
  Draft: [{ id: 'placeOrder', label: 'Place order', to: 'ArrangingPayment', tone: 'primary' }],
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
  // Shipping is driven by fulfilment records, so there is no manual "ship"
  // transition: `POST /orders/:id/fulfillments` moves the order forward.
  PaymentSettled: [],
  PartiallyShipped: [],
  Shipped: [
    { id: 'deliver', label: 'Mark as delivered', to: 'Delivered', fulfillment: 'Delivered', tone: 'primary' },
  ],
  PartiallyDelivered: [
    { id: 'deliver', label: 'Mark as delivered', to: 'Delivered', fulfillment: 'Delivered', tone: 'primary' },
  ],
};

export const ORDER_STATES = [
  'Draft',
  'ArrangingPayment',
  'PaymentAuthorized',
  'PaymentSettled',
  'PartiallyShipped',
  'Shipped',
  'PartiallyDelivered',
  'Delivered',
  'Cancelled',
];

/** Order edits are only allowed while nothing has been paid or shipped. */
const EDITABLE_STATES = ['Draft', 'ArrangingPayment'];

export interface LineRequest {
  sku: string;
  quantity: number;
}

interface AddressRequest {
  fullName: string;
  street: string;
  city?: string;
  province?: string;
  postalCode?: string;
  country: string;
  phone?: string;
}

export interface CreateOrderInput {
  customerId?: number;
  customerEmail?: string;
  customerFirstName?: string;
  customerLastName?: string;
  lines: LineRequest[];
  shippingMethodCode?: string;
  paymentMethodCode?: string;
  couponCodes?: string[];
  note?: string;
  address?: AddressRequest;
}

interface VariantRow {
  id: number;
  sku: string;
  name: string;
  price_cents: number;
  stock_on_hand: number;
  enabled: boolean;
  product_id: number;
}

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    private readonly db: DbService,
    private readonly cache: CacheService,
    private readonly notifications: NotificationsService,
    private readonly pricing: PricingService,
    private readonly webhooks: WebhooksService,
    private readonly channels: ChannelsService,
  ) {}

  private mapOrder(row: OrderRow) {
    return {
      id: num(row.id),
      code: row.code,
      state: row.state,
      paymentState: row.payment_state,
      fulfillmentState: row.fulfillment_state,
      subtotalCents: num(row.subtotal_cents),
      discountCents: num(row.discount_cents),
      shippingCents: num(row.shipping_cents),
      taxCents: num(row.tax_cents),
      totalCents: num(row.total_cents),
      currency: row.currency,
      couponCodes: row.coupon_codes ? String(row.coupon_codes).split(',').filter(Boolean) : [],
      shippingMethodCode: row.shipping_method_code,
      paymentMethodCode: row.payment_method_code,
      placedAt: iso(row.placed_at),
      createdAt: iso(row.created_at),
      customerId: row.customer_id ? num(row.customer_id) : null,
      customerName: row.first_name ? `${row.first_name} ${row.last_name}` : 'Guest checkout',
      customerEmail: row.customer_email,
    };
  }

  async list(raw: Record<string, unknown>) {
    const { page, pageSize, offset } = pagination(raw);
    const channelId = await this.channels.activeId();
    const state = String(raw.state ?? '').trim();
    const search = searchTerm(raw.search);

    const where: string[] = ['o.channel_id = $1'];
    const args: unknown[] = [channelId];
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
      'SELECT state, COUNT(*)::int AS count FROM shop_order WHERE channel_id = $1 GROUP BY state',
      [channelId],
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
    const channelId = await this.channels.activeId();
    const row = await this.db.queryOne<OrderRow>(
      `SELECT o.*, c.email AS customer_email, c.first_name, c.last_name
       FROM shop_order o LEFT JOIN customer c ON c.id = o.customer_id
       WHERE o.id = $1 AND o.channel_id = $2`,
      [id, channelId],
    );
    if (!row) throw new NotFoundException('Order not found');
    return row;
  }

  /**
   * Resolves an order for a signed payment callback. The lookup is deliberately
   * not channel-scoped: the callback authenticates with a shared secret and must
   * be able to reach orders from any storefront.
   */
  async findForPayment(reference: { orderId?: number; orderCode?: string }) {
    const row = reference.orderId
      ? await this.db.queryOne<{
          id: number;
          code: string;
          channel_id: number;
          state: string;
          payment_state: string;
        }>(
          'SELECT id, code, channel_id, state, payment_state FROM shop_order WHERE id = $1',
          [reference.orderId],
        )
      : reference.orderCode
        ? await this.db.queryOne<{
            id: number;
            code: string;
            channel_id: number;
            state: string;
            payment_state: string;
          }>(
            'SELECT id, code, channel_id, state, payment_state FROM shop_order WHERE code = $1',
            [reference.orderCode],
          )
        : null;
    if (!row) return null;
    return {
      id: num(row.id),
      code: row.code,
      channelId: num(row.channel_id),
      state: row.state,
      paymentState: row.payment_state,
    };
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
    const [lines, events, addresses, fulfillments, refunds, redemptions] = await Promise.all([
      this.db.query<Record<string, unknown>>(
        'SELECT * FROM order_line WHERE order_id = $1 ORDER BY id ASC',
        [id],
      ),
      this.db.query<Record<string, unknown>>(
        'SELECT * FROM order_event WHERE order_id = $1 ORDER BY created_at DESC, id DESC',
        [id],
      ),
      order.customer_id
        ? this.db.query<Record<string, unknown>>(
            'SELECT * FROM customer_address WHERE customer_id = $1 ORDER BY is_default DESC, id ASC',
            [order.customer_id],
          )
        : Promise.resolve([] as Record<string, unknown>[]),
      this.db.query<Record<string, unknown>>(
        'SELECT * FROM fulfillment WHERE order_id = $1 ORDER BY created_at ASC, id ASC',
        [id],
      ),
      this.db.query<Record<string, unknown>>(
        'SELECT * FROM refund WHERE order_id = $1 ORDER BY created_at DESC, id DESC',
        [id],
      ),
      this.db.query<Record<string, unknown>>(
        `SELECT r.*, p.name AS promotion_name FROM promotion_redemption r
         JOIN promotion p ON p.id = r.promotion_id
         WHERE r.order_id = $1 ORDER BY r.id ASC`,
        [id],
      ),
    ]);

    const fulfillmentIds = fulfillments.map((row) => num(row.id));
    const fulfillmentLines = fulfillmentIds.length
      ? await this.db.query<Record<string, unknown>>(
          `SELECT fl.*, l.sku, l.name FROM fulfillment_line fl
           JOIN order_line l ON l.id = fl.order_line_id
           WHERE fl.fulfillment_id IN (${fulfillmentIds.map((_, index) => `$${index + 1}`).join(', ')})`,
          fulfillmentIds,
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
        discountCents: num(line.discount_cents),
        fulfilledQuantity: num(line.fulfilled_quantity),
        refundedQuantity: num(line.refunded_quantity),
        totalCents: num(line.unit_price_cents) * num(line.quantity) - num(line.discount_cents),
      })),
      events: events.map((event) => ({
        id: num(event.id),
        type: event.type,
        message: event.message,
        author: event.author,
        createdAt: iso(event.created_at),
      })),
      fulfillments: fulfillments.map((row) => ({
        id: num(row.id),
        code: row.code,
        state: row.state,
        carrier: row.carrier,
        trackingNumber: row.tracking_number,
        createdBy: row.created_by,
        createdAt: iso(row.created_at),
        lines: fulfillmentLines
          .filter((line) => num(line.fulfillment_id) === num(row.id))
          .map((line) => ({
            orderLineId: num(line.order_line_id),
            sku: line.sku,
            name: line.name,
            quantity: num(line.quantity),
          })),
      })),
      refunds: refunds.map((row) => ({
        id: num(row.id),
        amountCents: num(row.amount_cents),
        reason: row.reason,
        state: row.state,
        createdBy: row.created_by,
        createdAt: iso(row.created_at),
        updatedAt: iso(row.updated_at),
      })),
      promotions: redemptions.map((row) => ({
        id: num(row.id),
        promotionId: num(row.promotion_id),
        name: row.promotion_name,
        code: row.code,
        discountCents: num(row.discount_cents),
        reversedAt: iso(row.reversed_at),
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

  async formOptions() {
    const channel = await this.channels.active();
    const channelId = channel.id;
    const [customers, variants, shippingMethods, paymentMethods, taxRate] =
      await Promise.all([
        this.db.query<Record<string, unknown>>(
          `SELECT id, email, first_name, last_name FROM customer ORDER BY created_at DESC LIMIT 100`,
        ),
        this.db.query<Record<string, unknown>>(
          `SELECT v.id, v.sku, v.name, v.price_cents, v.stock_on_hand, p.name AS product_name
           FROM product_variant v JOIN product p ON p.id = v.product_id
           WHERE v.enabled = true AND p.enabled = true AND v.channel_id = $1
           ORDER BY p.name ASC, v.sku ASC LIMIT 500`,
          [channelId],
        ),
        this.db.query<Record<string, unknown>>(
          `SELECT code, name, calculator, rate_cents, min_order_cents
           FROM shipping_method WHERE enabled = true AND channel_id = $1 ORDER BY id ASC`,
          [channelId],
        ),
        this.db.query<Record<string, unknown>>(
          `SELECT code, name FROM payment_method WHERE enabled = true ORDER BY id ASC`,
        ),
        this.taxRate(),
      ]);
    return {
      customers: customers.map((row) => ({
        id: num(row.id),
        email: row.email,
        name: [row.first_name, row.last_name].filter(Boolean).join(' '),
      })),
      variants: variants.map((row) => ({
        id: num(row.id),
        sku: row.sku,
        name: `${row.product_name} — ${row.name}`,
        priceCents: num(row.price_cents),
        stockOnHand: num(row.stock_on_hand),
      })),
      shippingMethods: shippingMethods.map((row) => ({
        code: row.code,
        name: row.name,
        calculator: row.calculator,
        rateCents: num(row.rate_cents),
        minOrderCents: num(row.min_order_cents),
      })),
      paymentMethods: paymentMethods.map((row) => ({ code: row.code, name: row.name })),
      taxRate,
      currency: channel.currency || 'USD',
    };
  }

  private async taxRate(): Promise<number> {
    const channelId = await this.channels.activeId();
    const row = await this.db.queryOne<{ rate: string | number }>(
      `SELECT tr.rate FROM tax_rate tr JOIN tax_category tc ON tc.id = tr.category_id
       WHERE tc.is_default = true AND tr.enabled = true AND tr.channel_id = $1
       ORDER BY tr.id ASC LIMIT 1`,
      [channelId],
    );
    return row ? num(row.rate) : 0;
  }

  private async variantRows(skus: string[]): Promise<Map<string, VariantRow>> {
    if (skus.length === 0) return new Map();
    const channelId = await this.channels.activeId();
    const placeholders = skus.map((_, index) => `$${index + 1}`).join(', ');
    const rows = await this.db.query<VariantRow>(
      `SELECT id, sku, name, price_cents, stock_on_hand, enabled, product_id
       FROM product_variant WHERE sku IN (${placeholders}) AND channel_id = $${skus.length + 1}`,
      [...skus, channelId],
    );
    return new Map(rows.map((row) => [row.sku, row]));
  }

  private async facetValuesFor(productIds: number[]): Promise<Map<number, number[]>> {
    const unique = [...new Set(productIds)];
    if (unique.length === 0) return new Map();
    const placeholders = unique.map((_, index) => `$${index + 1}`).join(', ');
    const rows = await this.db.query<{ product_id: number; facet_value_id: number }>(
      `SELECT product_id, facet_value_id FROM product_facet_value
       WHERE product_id IN (${placeholders})`,
      unique,
    );
    const map = new Map<number, number[]>();
    for (const row of rows) {
      const list = map.get(num(row.product_id)) ?? [];
      list.push(num(row.facet_value_id));
      map.set(num(row.product_id), list);
    }
    return map;
  }

  /** Validates SKUs, merges duplicates and resolves prices and facet values. */
  private async buildPricingLines(requests: LineRequest[]): Promise<PricingLineInput[]> {
    if (!requests || requests.length === 0) {
      throw new BadRequestException('An order needs at least one line item');
    }
    const merged = new Map<string, number>();
    for (const request of requests) {
      const sku = String(request.sku ?? '').trim();
      const quantity = Math.floor(num(request.quantity));
      if (!sku) throw new BadRequestException('Every line needs a SKU');
      if (quantity <= 0) throw new BadRequestException(`Quantity for ${sku} must be at least 1`);
      merged.set(sku, (merged.get(sku) ?? 0) + quantity);
    }

    const variants = await this.variantRows([...merged.keys()]);
    const missing = [...merged.keys()].filter((sku) => !variants.has(sku));
    if (missing.length > 0) {
      throw new BadRequestException(`Unknown SKU: ${missing.join(', ')}`);
    }
    const disabled = [...variants.values()].filter((variant) => !variant.enabled);
    if (disabled.length > 0) {
      throw new BadRequestException(`Variant is disabled: ${disabled.map((item) => item.sku).join(', ')}`);
    }
    const facets = await this.facetValuesFor([...variants.values()].map((variant) => num(variant.product_id)));

    return [...merged.entries()].map(([sku, quantity]) => {
      const variant = variants.get(sku)!;
      return {
        sku,
        name: variant.name,
        quantity,
        unitPriceCents: num(variant.price_cents),
        productId: num(variant.product_id),
        facetValueIds: facets.get(num(variant.product_id)) ?? [],
      };
    });
  }

  private async shippingFor(code: string | undefined) {
    if (!code) return null;
    const channelId = await this.channels.activeId();
    const row = await this.db.queryOne<Record<string, unknown>>(
      'SELECT * FROM shipping_method WHERE code = $1 AND enabled = true AND channel_id = $2',
      [code, channelId],
    );
    return row;
  }

  private async priceLines(
    lines: PricingLineInput[],
    options: {
      customerId: number | null;
      shippingMethodCode?: string | null;
      couponCodes?: string[];
    },
  ) {
    const method = await this.shippingFor(options.shippingMethodCode ?? undefined);
    const shippingCents =
      method && String(method.calculator) !== 'free' ? num(method.rate_cents) : 0;
    const taxRate = await this.taxRate();
    return this.pricing.price({
      customerId: options.customerId,
      lines,
      shippingCents,
      taxRate,
      couponCodes: options.couponCodes ?? [],
    });
  }

  /**
   * Price-only entry point for the public storefront. It runs the exact same
   * validation and promotion engine as order creation but persists nothing.
   */
  async quote(input: {
    lines: LineRequest[];
    customerEmail?: string;
    shippingMethodCode?: string;
    couponCodes?: string[];
  }) {
    const lines = await this.buildPricingLines(input.lines);
    const customerId = input.customerEmail
      ? await this.customerIdByEmail(input.customerEmail)
      : null;
    const priced = await this.priceLines(lines, {
      customerId,
      shippingMethodCode: input.shippingMethodCode,
      couponCodes: input.couponCodes,
    });
    const channel = await this.channels.active();
    return { ...priced, currency: channel.currency || 'USD' };
  }

  private async customerIdByEmail(email?: string): Promise<number | null> {
    const normalized = email?.trim().toLowerCase();
    if (!normalized) return null;
    const row = await this.db.queryOne<{ id: number }>(
      'SELECT id FROM customer WHERE lower(email) = $1',
      [normalized],
    );
    return row ? num(row.id) : null;
  }

  private async resolveCustomer(input: CreateOrderInput): Promise<number> {
    if (input.customerId) {
      const existing = await this.db.queryOne<{ id: number }>(
        'SELECT id FROM customer WHERE id = $1',
        [input.customerId],
      );
      if (!existing) throw new BadRequestException('Customer not found');
      return num(existing.id);
    }
    const email = input.customerEmail?.trim().toLowerCase();
    if (!email) throw new BadRequestException('Select a customer or provide an email address');

    const existing = await this.db.queryOne<{ id: number }>(
      'SELECT id FROM customer WHERE lower(email) = $1',
      [email],
    );
    if (existing) return num(existing.id);

    const fullName = input.address?.fullName?.trim();
    const fallback = `${input.customerFirstName ?? ''} ${input.customerLastName ?? ''}`.trim();
    const [firstName, ...rest] = (fullName || fallback || 'Guest Customer').split(/\s+/);
    const row = await this.db.queryOne<{ id: number }>(
      `INSERT INTO customer (email, first_name, last_name) VALUES ($1, $2, $3) RETURNING id`,
      [email, input.customerFirstName ?? firstName, input.customerLastName ?? (rest.join(' ') || 'Customer')],
    );
    return num(row!.id);
  }

  private async orderCodePrefix(): Promise<string> {
    const row = await this.db.queryOne<{ value: string }>(
      `SELECT value FROM global_setting WHERE key = 'orderCodePrefix'`,
    );
    return (row?.value || 'ARC').toUpperCase();
  }

  private async redeem(
    query: (sql: string, params?: unknown[]) => Promise<Record<string, unknown>[]>,
    orderId: number,
    promotions: Array<{ id: number; code: string; discountCents: number }>,
  ): Promise<void> {
    for (const promotion of promotions) {
      await query(
        `INSERT INTO promotion_redemption (promotion_id, order_id, code, discount_cents)
         VALUES ($1, $2, $3, $4)`,
        [promotion.id, orderId, promotion.code, promotion.discountCents],
      );
      await query('UPDATE promotion SET usage_count = usage_count + 1 WHERE id = $1', [promotion.id]);
    }
  }

  private async reverseRedemptions(
    query: (sql: string, params?: unknown[]) => Promise<Record<string, unknown>[]>,
    orderId: number,
  ): Promise<void> {
    const rows = await query(
      `SELECT promotion_id, COUNT(*)::int AS count FROM promotion_redemption
       WHERE order_id = $1 AND reversed_at IS NULL GROUP BY promotion_id`,
      [orderId],
    );
    for (const row of rows) {
      await query(
        'UPDATE promotion SET usage_count = GREATEST(0, usage_count - $2) WHERE id = $1',
        [num(row.promotion_id), num(row.count)],
      );
    }
    await query(
      'UPDATE promotion_redemption SET reversed_at = now() WHERE order_id = $1 AND reversed_at IS NULL',
      [orderId],
    );
  }

  async createOrder(input: CreateOrderInput, user: Pick<AuthUser, 'name'>) {
    const lines = await this.buildPricingLines(input.lines);
    const customerId = await this.resolveCustomer(input);
    const priced = await this.priceLines(lines, {
      customerId,
      shippingMethodCode: input.shippingMethodCode,
      couponCodes: input.couponCodes,
    });
    const prefix = await this.orderCodePrefix();
    const activeChannel = await this.channels.active();
    const paymentMethod = input.paymentMethodCode
      ? await this.db.queryOne<{ code: string }>(
          'SELECT code FROM payment_method WHERE code = $1 AND enabled = true',
          [input.paymentMethodCode],
        )
      : null;

    const created = await this.db.transaction(async (query) => {
      const inserted = await query(
        `INSERT INTO shop_order (code, customer_id, channel_id, state, payment_state, fulfillment_state,
           subtotal_cents, discount_cents, shipping_cents, tax_cents, total_cents, currency,
           coupon_codes, shipping_method_code, payment_method_code)
         VALUES ($1, $2, $3, 'Draft', 'Pending', 'Pending', $4, $5, $6, $7, $8, $9, $10, $11, $12)
         RETURNING id`,
        [
          `TMP-${Date.now()}`,
          customerId,
          activeChannel.id,
          priced.subtotalCents,
          priced.discountCents,
          priced.shippingCents,
          priced.taxCents,
          priced.totalCents,
          activeChannel.currency || 'USD',
          (input.couponCodes ?? []).join(',') || null,
          input.shippingMethodCode ?? null,
          paymentMethod?.code ?? null,
        ],
      );
      const orderId = num(inserted[0]?.id);
      const code = `${prefix}-${100000 + orderId}`;
      await query('UPDATE shop_order SET code = $2 WHERE id = $1', [orderId, code]);

      for (const line of priced.lines) {
        await query(
          `INSERT INTO order_line (order_id, variant_id, sku, name, unit_price_cents, quantity, discount_cents)
           VALUES ($1, NULL, $2, $3, $4, $5, $6)`,
          [orderId, line.sku, line.name, line.unitPriceCents, line.quantity, line.discountCents],
        );
      }
      await this.redeem(
        query,
        orderId,
        priced.promotions.map((promotion) => ({
          id: promotion.id,
          code: promotion.code,
          discountCents: promotion.discountCents,
        })),
      );
      if (input.address) {
        await query(
          `INSERT INTO customer_address (customer_id, full_name, street, city, province, postal_code, country, phone, is_default)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8,
             NOT EXISTS (SELECT 1 FROM customer_address WHERE customer_id = $1))`,
          [
            customerId,
            input.address.fullName,
            input.address.street,
            input.address.city ?? '',
            input.address.province ?? null,
            input.address.postalCode ?? null,
            input.address.country,
            input.address.phone ?? null,
          ],
        );
      }
      const summary = priced.promotions.length
        ? ` Applied: ${priced.promotions.map((item) => item.code).join(', ')}.`
        : '';
      await query(
        `INSERT INTO order_event (order_id, type, message, author) VALUES ($1, $2, $3, $4)`,
        [
          orderId,
          'order.created',
          `Order ${code} created by ${user.name}.${summary}${input.note ? ` ${input.note}` : ''}`,
          user.name,
        ],
      );
      return orderId;
    });

    await this.cache.bump('dashboard');
    await this.webhooks.dispatch('order.created', { orderId: created });
    return this.getOrder(created);
  }

  async updateLines(
    id: number,
    input: { lines: LineRequest[]; couponCodes?: string[]; note?: string },
    user: AuthUser,
  ) {
    const order = await this.loadOrder(id);
    if (!EDITABLE_STATES.includes(order.state)) {
      throw new BadRequestException('Line items can only change before the payment is authorised');
    }
    const lines = await this.buildPricingLines(input.lines);
    const couponCodes =
      input.couponCodes ?? (order.coupon_codes ? String(order.coupon_codes).split(',') : []);
    const priced = await this.priceLines(lines, {
      customerId: order.customer_id,
      shippingMethodCode: order.shipping_method_code,
      couponCodes,
    });

    await this.db.transaction(async (query) => {
      await query('DELETE FROM order_line WHERE order_id = $1', [id]);
      for (const line of priced.lines) {
        await query(
          `INSERT INTO order_line (order_id, variant_id, sku, name, unit_price_cents, quantity, discount_cents)
           VALUES ($1, NULL, $2, $3, $4, $5, $6)`,
          [id, line.sku, line.name, line.unitPriceCents, line.quantity, line.discountCents],
        );
      }
      // Redemptions are rebuilt from scratch so usage counts stay accurate.
      await this.reverseRedemptions(query, id);
      await query('DELETE FROM promotion_redemption WHERE order_id = $1', [id]);
      await this.redeem(
        query,
        id,
        priced.promotions.map((promotion) => ({
          id: promotion.id,
          code: promotion.code,
          discountCents: promotion.discountCents,
        })),
      );
      await query(
        `UPDATE shop_order SET subtotal_cents = $2, discount_cents = $3, shipping_cents = $4,
           tax_cents = $5, total_cents = $6, coupon_codes = $7 WHERE id = $1`,
        [
          id,
          priced.subtotalCents,
          priced.discountCents,
          priced.shippingCents,
          priced.taxCents,
          priced.totalCents,
          couponCodes.join(',') || null,
        ],
      );
      await query(
        `INSERT INTO order_event (order_id, type, message, author) VALUES ($1, $2, $3, $4)`,
        [id, 'order.lines-updated', `Line items updated by ${user.name}.`, user.name],
      );
    });

    await this.cache.bump('dashboard');
    return this.getOrder(id);
  }

  async transition(
    id: number,
    transitionId: string,
    note: string | undefined,
    user: Pick<AuthUser, 'name'>,
  ) {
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
           FROM order_line l JOIN shop_order o ON o.id = l.order_id
           WHERE l.order_id = $1 AND v.sku = l.sku AND v.channel_id = o.channel_id`,
          [id],
        );
      }
      if (transition.to === 'Cancelled') {
        if (wasPlaced) {
          await query(
            `UPDATE product_variant v SET stock_on_hand = v.stock_on_hand + l.quantity
             FROM order_line l JOIN shop_order o ON o.id = l.order_id
             WHERE l.order_id = $1 AND v.sku = l.sku AND v.channel_id = o.channel_id`,
            [id],
          );
        }
        await this.reverseRedemptions(query, id);
        // A paid order that is cancelled always leaves a refund to settle.
        if (order.payment_state === 'Settled') {
          const existing = await query(
            `SELECT COUNT(*)::int AS count FROM refund WHERE order_id = $1 AND state IN ('Pending', 'Refunded')`,
            [id],
          );
          if (num(existing[0]?.count) === 0) {
            await query(
              `INSERT INTO refund (order_id, amount_cents, reason, state, created_by)
               VALUES ($1, $2, 'Order cancelled', 'Pending', $3)`,
              [id, order.total_cents, user.name],
            );
          }
        }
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
    await this.webhooks.dispatch('order.state-changed', { orderId: id, state: transition.to });
    return this.getOrder(id);
  }

  async fulfill(
    id: number,
    input: { lines?: Array<{ lineId: number; quantity: number }>; carrier?: string; trackingNumber?: string },
    user: AuthUser,
  ) {
    const order = await this.loadOrder(id);
    if (order.state === 'Cancelled') throw new BadRequestException('A cancelled order cannot be fulfilled');
    if (order.payment_state !== 'Settled') {
      throw new BadRequestException('Settle the payment before fulfilling items');
    }
    const lines = await this.db.query<Record<string, unknown>>(
      'SELECT * FROM order_line WHERE order_id = $1 ORDER BY id ASC',
      [id],
    );
    const remaining = new Map<number, number>();
    for (const line of lines) {
      remaining.set(num(line.id), num(line.quantity) - num(line.fulfilled_quantity));
    }

    const requested = input.lines?.length
      ? input.lines.map((line) => ({ lineId: Number(line.lineId), quantity: Math.floor(num(line.quantity)) }))
      : [...remaining.entries()]
          .map(([lineId, quantity]) => ({ lineId, quantity }))
          .filter((line) => line.quantity > 0);

    if (requested.length === 0) throw new BadRequestException('Every item is already fulfilled');
    for (const line of requested) {
      const available = remaining.get(line.lineId);
      if (available === undefined) {
        throw new BadRequestException(`Order line ${line.lineId} does not belong to this order`);
      }
      if (line.quantity <= 0) throw new BadRequestException('Fulfilled quantity must be at least 1');
      if (line.quantity > available) {
        throw new BadRequestException(`Only ${available} item(s) left to fulfil on line ${line.lineId}`);
      }
    }

    await this.db.transaction(async (query) => {
      const countRow = await query('SELECT COUNT(*)::int AS count FROM fulfillment WHERE order_id = $1', [id]);
      const code = `${order.code}-F${num(countRow[0]?.count) + 1}`;
      const inserted = await query(
        `INSERT INTO fulfillment (order_id, code, state, carrier, tracking_number, created_by)
         VALUES ($1, $2, 'Shipped', $3, $4, $5) RETURNING id`,
        [id, code, input.carrier ?? null, input.trackingNumber ?? null, user.name],
      );
      const fulfillmentId = num(inserted[0]?.id);
      for (const line of requested) {
        await query(
          `INSERT INTO fulfillment_line (fulfillment_id, order_line_id, quantity) VALUES ($1, $2, $3)`,
          [fulfillmentId, line.lineId, line.quantity],
        );
        await query(
          `UPDATE order_line SET fulfilled_quantity = fulfilled_quantity + $2 WHERE id = $1`,
          [line.lineId, line.quantity],
        );
      }
      const refreshed = await query(
        'SELECT quantity, fulfilled_quantity FROM order_line WHERE order_id = $1',
        [id],
      );
      const allFulfilled = refreshed.every(
        (line) => num(line.fulfilled_quantity) >= num(line.quantity),
      );
      await query(
        `UPDATE shop_order SET fulfillment_state = $2, state = $3 WHERE id = $1`,
        [id, allFulfilled ? 'Shipped' : 'PartiallyShipped', allFulfilled ? 'Shipped' : 'PartiallyShipped'],
      );
      await query(
        `INSERT INTO order_event (order_id, type, message, author) VALUES ($1, $2, $3, $4)`,
        [
          id,
          'order.fulfilled',
          `Fulfilment ${code} created by ${user.name}${input.trackingNumber ? ` · tracking ${input.trackingNumber}` : ''}.`,
          user.name,
        ],
      );
    });

    await this.cache.bump('dashboard');
    await this.webhooks.dispatch('order.fulfilled', { orderId: id });
    return this.getOrder(id);
  }

  async updateFulfillment(
    id: number,
    fulfillmentId: number,
    input: { state: string },
    user: AuthUser,
  ) {
    const order = await this.loadOrder(id);
    if (input.state !== 'Delivered') {
      throw new BadRequestException('Only the Delivered state can be applied manually');
    }
    const fulfillment = await this.db.queryOne<Record<string, unknown>>(
      'SELECT * FROM fulfillment WHERE id = $1 AND order_id = $2',
      [fulfillmentId, id],
    );
    if (!fulfillment) throw new NotFoundException('Fulfilment not found');

    await this.db.transaction(async (query) => {
      await query(
        `UPDATE fulfillment SET state = 'Delivered', updated_at = now() WHERE id = $1`,
        [fulfillmentId],
      );
      const fulfillments = await query(
        'SELECT state FROM fulfillment WHERE order_id = $1',
        [id],
      );
      const lines = await query(
        'SELECT quantity, fulfilled_quantity FROM order_line WHERE order_id = $1',
        [id],
      );
      const allDelivered = fulfillments.every((row) => row.state === 'Delivered');
      const allFulfilled = lines.every((line) => num(line.fulfilled_quantity) >= num(line.quantity));
      const state = allDelivered && allFulfilled ? 'Delivered' : 'PartiallyDelivered';
      // Never downgrade an order that was already marked as delivered.
      await query(
        `UPDATE shop_order SET fulfillment_state = $2,
           state = CASE WHEN state = 'Delivered' THEN state ELSE $3 END
         WHERE id = $1`,
        [id, state, state],
      );
      await query(
        `INSERT INTO order_event (order_id, type, message, author) VALUES ($1, $2, $3, $4)`,
        [id, 'order.delivery-updated', `Fulfilment marked as delivered by ${user.name}.`, user.name],
      );
    });

    await this.cache.bump('dashboard');
    await this.webhooks.dispatch('order.delivered', { orderId: id });
    return this.getOrder(id);
  }

  async refund(
    id: number,
    input: { amountCents: number; reason?: string },
    user: AuthUser,
  ) {
    const order = await this.loadOrder(id);
    if (order.payment_state === 'Pending' || order.payment_state === 'Cancelled') {
      throw new BadRequestException('There is no captured payment to refund');
    }
    const amount = Math.floor(num(input.amountCents));
    if (amount <= 0) throw new BadRequestException('Refund amount must be greater than zero');
    const refundedRow = await this.db.queryOne<{ total: number }>(
      `SELECT COALESCE(SUM(amount_cents), 0)::int AS total FROM refund
       WHERE order_id = $1 AND state IN ('Pending', 'Refunded')`,
      [id],
    );
    const alreadyRefunded = num(refundedRow?.total);
    if (alreadyRefunded + amount > order.total_cents) {
      throw new BadRequestException(
        `Refund exceeds the captured amount (${(order.total_cents - alreadyRefunded) / 100} left)`,
      );
    }

    await this.db.transaction(async (query) => {
      await query(
        `INSERT INTO refund (order_id, amount_cents, reason, state, created_by)
         VALUES ($1, $2, $3, 'Pending', $4)`,
        [id, amount, input.reason ?? null, user.name],
      );
      await query(
        `INSERT INTO order_event (order_id, type, message, author) VALUES ($1, $2, $3, $4)`,
        [id, 'order.refund-requested', `Refund of ${(amount / 100).toFixed(2)} requested by ${user.name}.`, user.name],
      );
    });

    await this.cache.bump('dashboard');
    await this.webhooks.dispatch('order.refund-requested', { orderId: id, amountCents: amount });
    return this.getOrder(id);
  }

  async updateRefund(
    id: number,
    refundId: number,
    input: { state: string },
    user: AuthUser,
  ) {
    const order = await this.loadOrder(id);
    if (!['Refunded', 'Cancelled'].includes(input.state)) {
      throw new BadRequestException('Refund state must be Refunded or Cancelled');
    }
    const refund = await this.db.queryOne<{ amount_cents: number }>(
      'SELECT * FROM refund WHERE id = $1 AND order_id = $2',
      [refundId, id],
    );
    if (!refund) throw new NotFoundException('Refund not found');

    await this.db.transaction(async (query) => {
      await query(`UPDATE refund SET state = $2, updated_at = now() WHERE id = $1`, [
        refundId,
        input.state,
      ]);
      if (input.state === 'Refunded') {
        const total = await query(
          `SELECT COALESCE(SUM(amount_cents), 0)::int AS total FROM refund
           WHERE order_id = $1 AND state = 'Refunded'`,
          [id],
        );
        if (num(total[0]?.total) >= order.total_cents) {
          await query(`UPDATE shop_order SET payment_state = 'Refunded' WHERE id = $1`, [id]);
        }
      }
      await query(
        `INSERT INTO order_event (order_id, type, message, author) VALUES ($1, $2, $3, $4)`,
        [id, 'order.refund-updated', `Refund marked as ${input.state} by ${user.name}.`, user.name],
      );
    });

    await this.cache.bump('dashboard');
    await this.webhooks.dispatch('order.refund-updated', { orderId: id, state: input.state });
    return this.getOrder(id);
  }

  async recentActivity(limit = 6) {
    const channelId = await this.channels.activeId();
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT e.*, o.code FROM order_event e
       JOIN shop_order o ON o.id = e.order_id
       WHERE o.channel_id = $1
       ORDER BY e.created_at DESC, e.id DESC LIMIT $2`,
      [channelId, limit],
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
