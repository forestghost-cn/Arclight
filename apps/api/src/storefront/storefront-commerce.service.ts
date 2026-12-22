import {
  BadRequestException,
  HttpException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { DbService } from '../db/db.service';
import { ChannelsService } from '../channels/channels.service';
import { OrdersService, type LineRequest } from '../orders/orders.service';
import { config } from '../config';
import { iso, num } from '../common/http';
import { MAX_LINE_QUANTITY, type PaymentCallbackDto } from './storefront.dto';

interface CartRow {
  token: string;
  channel_id: number;
  customer_email: string | null;
  coupon_codes: string | null;
  created_at: string | Date;
  updated_at: string | Date;
}

/** Event author used for every storefront-driven order change. */
const STOREFRONT_ACTOR = { name: 'Storefront' };

/**
 * Cart, checkout and payment-callback flows. The heavy lifting stays in the
 * order domain: carts are only a persisted list of SKUs, and every price shown
 * to a shopper comes from `OrdersService.quote`, the same engine the admin uses.
 */
@Injectable()
export class StorefrontCommerceService {
  constructor(
    private readonly db: DbService,
    private readonly channels: ChannelsService,
    private readonly orders: OrdersService,
  ) {}

  private parseCoupons(raw: unknown): string[] {
    const list = Array.isArray(raw) ? raw : String(raw ?? '').split(',');
    return [
      ...new Set(
        list
          .map((code) => String(code).trim().toUpperCase())
          .filter(Boolean)
          .slice(0, 20),
      ),
    ];
  }

  private async loadCart(token: string): Promise<CartRow> {
    const channel = await this.channels.active();
    const row = await this.db.queryOne<CartRow>(
      'SELECT * FROM storefront_cart WHERE token = $1 AND channel_id = $2',
      [token, channel.id],
    );
    if (!row) throw new NotFoundException('Cart not found');
    return row;
  }

  private async cartLines(token: string): Promise<LineRequest[]> {
    const rows = await this.db.query<{ sku: string; quantity: number }>(
      `SELECT sku, quantity FROM storefront_cart_line
       WHERE cart_token = $1 ORDER BY created_at ASC, id ASC`,
      [token],
    );
    return rows.map((row) => ({ sku: String(row.sku), quantity: num(row.quantity) }));
  }

  /** Rejects unknown or disabled SKUs before they reach the cart. */
  private async assertVariant(sku: string, channelId: number): Promise<void> {
    const row = await this.db.queryOne<{ enabled: boolean }>(
      'SELECT enabled FROM product_variant WHERE channel_id = $1 AND sku = $2',
      [channelId, sku],
    );
    if (!row) throw new BadRequestException(`Unknown SKU: ${sku}`);
    if (!row.enabled) throw new BadRequestException(`Variant is disabled: ${sku}`);
  }

  private async view(token: string) {
    const cart = await this.loadCart(token);
    const channel = await this.channels.active();
    const lines = await this.cartLines(token);
    const couponCodes = this.parseCoupons(cart.coupon_codes);
    const quote = lines.length
      ? await this.orders.quote({
          lines,
          customerEmail: cart.customer_email ?? undefined,
          couponCodes,
        })
      : null;

    return {
      token: cart.token,
      channel: channel.code,
      currency: channel.currency,
      customerEmail: cart.customer_email,
      couponCodes,
      lines:
        quote?.lines.map((line) => ({
          sku: line.sku,
          name: line.name,
          quantity: line.quantity,
          unitPriceCents: line.unitPriceCents,
          discountCents: line.discountCents,
          totalCents: line.totalCents,
        })) ?? [],
      totals: quote
        ? {
            subtotalCents: quote.subtotalCents,
            discountCents: quote.discountCents,
            shippingCents: quote.shippingCents,
            taxCents: quote.taxCents,
            totalCents: quote.totalCents,
          }
        : { subtotalCents: 0, discountCents: 0, shippingCents: 0, taxCents: 0, totalCents: 0 },
      promotions:
        quote?.promotions.map((promotion) => ({
          code: promotion.code,
          name: promotion.name,
          discountCents: promotion.discountCents,
          freeShipping: promotion.freeShipping,
        })) ?? [],
      rejected: quote?.rejected ?? [],
      createdAt: iso(cart.created_at),
      updatedAt: iso(cart.updated_at),
    };
  }

  private async touch(token: string): Promise<void> {
    await this.db.query('UPDATE storefront_cart SET updated_at = now() WHERE token = $1', [token]);
  }

  async createCart(input: { customerEmail?: string; couponCodes?: string[] }) {
    const channel = await this.channels.active();
    const token = randomBytes(24).toString('hex');
    const coupons = this.parseCoupons(input.couponCodes);
    // Opportunistic cleanup; carts are disposable and nobody wants to run a cron
    // job just to keep the embedded demo database small.
    await this.db.query(
      `DELETE FROM storefront_cart WHERE created_at < now() - interval '30 days'`,
    );
    await this.db.query(
      `INSERT INTO storefront_cart (token, channel_id, customer_email, coupon_codes)
       VALUES ($1, $2, $3, $4)`,
      [token, channel.id, input.customerEmail?.trim().toLowerCase() ?? null, coupons.join(',') || null],
    );
    return this.view(token);
  }

  async getCart(token: string) {
    return this.view(token);
  }

  async updateCart(
    token: string,
    input: { customerEmail?: string; couponCodes?: string[] },
  ) {
    await this.loadCart(token);
    if (input.customerEmail !== undefined) {
      await this.db.query('UPDATE storefront_cart SET customer_email = $2 WHERE token = $1', [
        token,
        input.customerEmail.trim().toLowerCase() || null,
      ]);
    }
    if (input.couponCodes !== undefined) {
      await this.db.query('UPDATE storefront_cart SET coupon_codes = $2 WHERE token = $1', [
        token,
        this.parseCoupons(input.couponCodes).join(',') || null,
      ]);
    }
    await this.touch(token);
    return this.view(token);
  }

  async addLine(token: string, input: { sku: string; quantity: number }) {
    const cart = await this.loadCart(token);
    const sku = String(input.sku ?? '').trim().toUpperCase();
    const quantity = Math.floor(num(input.quantity));
    if (!sku) throw new BadRequestException('A SKU is required');
    if (quantity < 1 || quantity > MAX_LINE_QUANTITY) {
      throw new BadRequestException(`Quantity must be between 1 and ${MAX_LINE_QUANTITY}`);
    }
    await this.assertVariant(sku, cart.channel_id);
    await this.db.query(
      `INSERT INTO storefront_cart_line (cart_token, sku, quantity)
       VALUES ($1, $2, $3)
       ON CONFLICT (cart_token, sku) DO UPDATE SET
         quantity = LEAST(storefront_cart_line.quantity + EXCLUDED.quantity, $4),
         updated_at = now()`,
      [token, sku, quantity, MAX_LINE_QUANTITY],
    );
    await this.touch(token);
    return this.view(token);
  }

  async updateLine(token: string, sku: string, quantity: number) {
    const cart = await this.loadCart(token);
    const normalized = String(sku ?? '').trim().toUpperCase();
    const value = Math.floor(num(quantity));
    if (value < 0 || value > MAX_LINE_QUANTITY) {
      throw new BadRequestException(`Quantity must be between 0 and ${MAX_LINE_QUANTITY}`);
    }
    const existing = await this.db.queryOne<{ id: number }>(
      'SELECT id FROM storefront_cart_line WHERE cart_token = $1 AND sku = $2',
      [token, normalized],
    );
    if (!existing) throw new NotFoundException(`The cart has no line for ${normalized}`);
    if (value === 0) {
      await this.db.query('DELETE FROM storefront_cart_line WHERE cart_token = $1 AND sku = $2', [
        token,
        normalized,
      ]);
    } else {
      await this.assertVariant(normalized, cart.channel_id);
      await this.db.query(
        'UPDATE storefront_cart_line SET quantity = $3, updated_at = now() WHERE cart_token = $1 AND sku = $2',
        [token, normalized, value],
      );
    }
    await this.touch(token);
    return this.view(token);
  }

  async removeLine(token: string, sku: string) {
    await this.loadCart(token);
    const normalized = String(sku ?? '').trim().toUpperCase();
    const removed = await this.db.query(
      'DELETE FROM storefront_cart_line WHERE cart_token = $1 AND sku = $2 RETURNING id',
      [token, normalized],
    );
    if (removed.length === 0) throw new NotFoundException(`The cart has no line for ${normalized}`);
    await this.touch(token);
    return this.view(token);
  }

  async checkout(input: {
    cartToken?: string;
    email?: string;
    firstName?: string;
    lastName?: string;
    lines?: LineRequest[];
    shippingMethodCode?: string;
    paymentMethodCode?: string;
    couponCodes?: string[];
    note?: string;
    address?: {
      fullName: string;
      street: string;
      city?: string;
      province?: string;
      postalCode?: string;
      country: string;
      phone?: string;
    };
  }) {
    const channel = await this.channels.active();
    let lines = input.lines ?? [];
    let couponCodes = this.parseCoupons(input.couponCodes);
    let email = input.email?.trim().toLowerCase() || null;
    let cartToken: string | null = null;

    if (input.cartToken) {
      const cart = await this.loadCart(input.cartToken);
      cartToken = cart.token;
      lines = await this.cartLines(cart.token);
      couponCodes = [
        ...new Set([...couponCodes, ...this.parseCoupons(cart.coupon_codes)]),
      ];
      if (!email && cart.customer_email) email = String(cart.customer_email).toLowerCase();
    }

    if (lines.length === 0) {
      throw new BadRequestException('A checkout needs at least one line item');
    }
    if (!email) {
      throw new BadRequestException('An email address is required to place an order');
    }

    const order = await this.orders.createOrder(
      {
        customerEmail: email,
        customerFirstName: input.firstName,
        customerLastName: input.lastName,
        lines,
        shippingMethodCode: input.shippingMethodCode,
        paymentMethodCode: input.paymentMethodCode,
        couponCodes,
        note: input.note ?? 'Placed from the storefront',
        address: input.address,
      },
      STOREFRONT_ACTOR,
    );

    // Orders start as drafts; placing one reserves stock and makes it visible in
    // the admin order list, exactly like an operator would do manually.
    const placed =
      order.state === 'Draft'
        ? await this.orders.transition(
            order.id,
            'placeOrder',
            'Placed from the storefront',
            STOREFRONT_ACTOR,
          )
        : order;

    if (cartToken) {
      await this.db.query('DELETE FROM storefront_cart WHERE token = $1 AND channel_id = $2', [
        cartToken,
        channel.id,
      ]);
    }

    return {
      order: {
        id: placed.id,
        code: placed.code,
        state: placed.state,
        paymentState: placed.paymentState,
        totalCents: placed.totalCents,
        currency: placed.currency,
      },
      cartToken,
    };
  }

  /** Applies one provider event inside the order's own channel context. */
  private async applyPaymentEvent(
    order: { id: number; channelId: number },
    type: PaymentCallbackDto['type'],
  ): Promise<string> {
    const channel = await this.channels.resolve(String(order.channelId));
    return this.channels.runWith(channel, async () => {
      let current = await this.orders.getOrder(order.id);
      if (type === 'authorized') {
        if (current.paymentState === 'Pending') {
          current = await this.orders.transition(
            order.id,
            'authorizePayment',
            'Payment authorized by the provider',
            STOREFRONT_ACTOR,
          );
        }
        return current.state;
      }
      if (type === 'settled') {
        if (current.paymentState === 'Pending') {
          current = await this.orders.transition(
            order.id,
            'authorizePayment',
            'Payment authorized by the provider',
            STOREFRONT_ACTOR,
          );
        }
        if (current.paymentState === 'Authorized') {
          current = await this.orders.transition(
            order.id,
            'settlePayment',
            'Payment settled by the provider',
            STOREFRONT_ACTOR,
          );
        }
        return current.state;
      }
      if (current.state !== 'Cancelled') {
        current = await this.orders.transition(
          order.id,
          'cancel',
          'Payment failed at the provider',
          STOREFRONT_ACTOR,
        );
      }
      return current.state;
    });
  }

  /**
   * Verifies the HMAC signature over the raw body, then records the event id so
   * a retried delivery is acknowledged without being applied twice.
   */
  async handlePaymentCallback(
    rawBody: Buffer | undefined,
    signature: string | undefined,
    dto: PaymentCallbackDto,
  ) {
    const secret = config.storefront.paymentSecret;
    if (!secret) {
      throw new HttpException('Storefront payments are not configured', 503);
    }
    if (!rawBody || rawBody.length === 0) {
      throw new UnauthorizedException('A raw request body is required to verify the signature');
    }
    const provided = String(signature ?? '').replace(/^sha256=/i, '').trim().toLowerCase();
    const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
    const valid =
      provided.length === expected.length &&
      timingSafeEqual(Buffer.from(provided, 'utf8'), Buffer.from(expected, 'utf8'));
    if (!valid) throw new UnauthorizedException('Invalid payment signature');

    const provider = String(dto.provider ?? 'arclight').trim().toLowerCase() || 'arclight';
    const order = await this.orders.findForPayment({
      orderId: dto.orderId,
      orderCode: dto.orderCode,
    });
    if (!order) throw new NotFoundException('Order not found');

    const inserted = await this.db.queryOne<{ id: number }>(
      `INSERT INTO payment_event (provider, event_id, order_id, type, status, payload)
       VALUES ($1, $2, $3, $4, 'processing', $5::jsonb)
       ON CONFLICT (event_id) DO NOTHING
       RETURNING id`,
      [provider, dto.eventId.trim(), order.id, dto.type, JSON.stringify(dto)],
    );
    if (!inserted) {
      const existing = await this.db.queryOne<{ status: string }>(
        'SELECT status FROM payment_event WHERE event_id = $1',
        [dto.eventId.trim()],
      );
      return {
        ok: true,
        alreadyProcessed: true,
        eventId: dto.eventId,
        status: existing?.status ?? 'processed',
      };
    }

    try {
      const state = await this.applyPaymentEvent(order, dto.type);
      await this.db.query(`UPDATE payment_event SET status = 'processed' WHERE id = $1`, [
        inserted.id,
      ]);
      return {
        ok: true,
        eventId: dto.eventId,
        orderId: order.id,
        orderCode: order.code,
        state,
      };
    } catch (error) {
      await this.db.query(`UPDATE payment_event SET status = 'failed' WHERE id = $1`, [
        inserted.id,
      ]);
      throw error;
    }
  }
}
