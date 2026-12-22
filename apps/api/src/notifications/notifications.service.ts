import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import nodemailer from 'nodemailer';
import { config } from '../config';
import { DbService } from '../db/db.service';
import { QueueService } from '../infra/queue.service';
import { PluginsService } from '../plugins/plugins.service';
import { ChannelsService } from '../channels/channels.service';
import { escapeLike, iso, num, pagination, searchTerm } from '../common/http';

export const NOTIFICATION_STATUSES = ['queued', 'sent', 'failed'] as const;

export const EMAIL_PLUGIN_KEY = 'email-notifications';
export const EMAIL_JOB_TYPE = 'email.deliver';

interface EmailTemplate {
  key: string;
  subject: string;
  heading: string;
  message: string;
}

/**
 * Mirrors the default handlers shipped with Vendure's EmailPlugin: one template
 * per order lifecycle event, with `{{code}}`-style placeholders.
 */
const TEMPLATES: Record<string, EmailTemplate> = {
  ArrangingPayment: {
    key: 'order-confirmation',
    subject: 'Order {{code}} confirmed',
    heading: 'Thanks for your order, {{name}}',
    message:
      'We have received order {{code}} and will email you again as soon as the payment is authorised.',
  },
  PaymentAuthorized: {
    key: 'payment-authorized',
    subject: 'Payment authorised for order {{code}}',
    heading: 'Payment authorised',
    message: 'The payment for order {{code}} has been authorised. We will capture it before dispatch.',
  },
  PaymentSettled: {
    key: 'payment-settled',
    subject: 'Payment received for order {{code}}',
    heading: 'Payment received',
    message: 'We have received the payment for order {{code}}. Your parcel is being prepared.',
  },
  Shipped: {
    key: 'order-shipped',
    subject: 'Order {{code}} is on its way',
    heading: 'Your order has shipped',
    message: 'Order {{code}} has left our warehouse and is on its way to you.',
  },
  Delivered: {
    key: 'order-delivered',
    subject: 'Order {{code}} delivered',
    heading: 'Delivered',
    message: 'Order {{code}} has been delivered. We would love to hear what you think.',
  },
  Cancelled: {
    key: 'order-cancelled',
    subject: 'Order {{code}} cancelled',
    heading: 'Your order was cancelled',
    message:
      'Order {{code}} has been cancelled. If a payment was captured, the refund appears on your statement shortly.',
  },
};

const FALLBACK_TEMPLATE: EmailTemplate = {
  key: 'order-update',
  subject: 'Order {{code}} updated',
  heading: 'Order update',
  message: 'There is a new update on order {{code}}.',
};

/** Administrative templates that are not tied to an order. */
const ADMIN_TEMPLATES: Record<string, EmailTemplate> = {
  'admin-invite': {
    key: 'admin-invite',
    subject: 'Your {{store}} administrator account',
    heading: 'Welcome, {{name}}',
    message:
      'An administrator account was created for {{email}}. Sign in with the temporary password you received and change it after the first login.',
  },
  'admin-password-reset': {
    key: 'admin-password-reset',
    subject: 'Reset your {{store}} password',
    heading: 'Password reset requested',
    message:
      'A password reset was requested for {{email}}. If this was not you, ignore this message and contact support.',
  },
};

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatMoney(cents: number, currency: string): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100);
}

/** Shared shell so transactional and administrative emails stay consistent. */
function renderEmail(input: {
  storeName: string;
  supportEmail: string;
  heading: string;
  message: string;
  rows: Array<[string, string]>;
}): string {
  const rows = input.rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:6px 0;color:#6b7a75">${escapeHtml(label)}</td><td style="padding:6px 0;text-align:right">${escapeHtml(value)}</td></tr>`,
    )
    .join('');
  return `<!doctype html>
<html><body style="margin:0;background:#f6f7f5;font-family:Helvetica,Arial,sans-serif;color:#1c2b27">
  <div style="max-width:520px;margin:24px auto;background:#ffffff;border-radius:12px;padding:28px">
    <p style="margin:0 0 4px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#6b7a75">${escapeHtml(input.storeName)}</p>
    <h1 style="margin:0 0 12px;font-size:20px">${input.heading}</h1>
    <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#3d4b47">${input.message}</p>
    <table style="width:100%;border-collapse:collapse;font-size:13px">${rows}</table>
    <p style="margin:18px 0 0;font-size:12px;color:#6b7a75">Questions? Reply to ${escapeHtml(input.supportEmail)}.</p>
  </div>
</body></html>`;
}

@Injectable()
export class NotificationsService implements OnModuleInit {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly db: DbService,
    private readonly queue: QueueService,
    private readonly plugins: PluginsService,
    private readonly channels: ChannelsService,
  ) {}

  onModuleInit(): void {
    this.queue.registerHandler(EMAIL_JOB_TYPE, async (payload) => {
      await this.deliver(num(payload.notificationId));
    });
  }

  async isEnabled(): Promise<boolean> {
    return this.plugins.isEnabled(EMAIL_PLUGIN_KEY);
  }

  private map(row: Record<string, unknown>) {
    return {
      id: num(row.id),
      orderId: row.order_id ? num(row.order_id) : null,
      orderCode: row.order_code,
      recipient: row.recipient,
      template: row.template,
      subject: row.subject,
      status: row.status,
      error: row.error,
      attempts: num(row.attempts),
      createdAt: iso(row.created_at),
      sentAt: iso(row.sent_at),
    };
  }

  async list(raw: Record<string, unknown>) {
    const { page, pageSize, offset } = pagination(raw);
    const channelId = await this.channels.activeId();
    const status = String(raw.status ?? '').trim();
    const search = searchTerm(raw.search);

    // Administrative mails have no order and stay visible in every channel;
    // order notifications follow the order's channel.
    const where: string[] = [
      `(order_id IS NULL OR order_id IN (SELECT id FROM shop_order WHERE channel_id = $1))`,
    ];
    const args: unknown[] = [channelId];
    if (status && (NOTIFICATION_STATUSES as readonly string[]).includes(status)) {
      args.push(status);
      where.push(`status = $${args.length}`);
    }
    if (search) {
      args.push(`%${escapeLike(search)}%`);
      where.push(
        `(recipient ILIKE $${args.length} OR subject ILIKE $${args.length}
          OR order_code ILIKE $${args.length} OR template ILIKE $${args.length})`,
      );
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT id, order_id, order_code, recipient, template, subject, status, error,
              attempts, created_at, sent_at
       FROM email_outbox ${whereSql}
       ORDER BY created_at DESC, id DESC
       LIMIT $${args.length + 1} OFFSET $${args.length + 2}`,
      [...args, pageSize, offset],
    );
    const totalRow = await this.db.queryOne<{ total: number }>(
      `SELECT COUNT(*)::int AS total FROM email_outbox ${whereSql}`,
      args,
    );
    const counts = await this.db.query<{ status: string; count: number }>(
      `SELECT status, COUNT(*)::int AS count FROM email_outbox ${whereSql} GROUP BY status`,
      args,
    );
    const statusCounts: Record<string, number> = {};
    for (const item of counts) statusCounts[item.status] = num(item.count);
    const total = num(totalRow?.total);

    return {
      items: rows.map((row) => this.map(row)),
      total,
      page,
      pageSize,
      pageCount: Math.max(1, Math.ceil(total / pageSize)),
      statusCounts,
      statuses: NOTIFICATION_STATUSES,
      enabled: await this.isEnabled(),
    };
  }

  async detail(id: number) {
    const channelId = await this.channels.activeId();
    const row = await this.db.queryOne<Record<string, unknown>>(
      `SELECT * FROM email_outbox WHERE id = $1
         AND (order_id IS NULL OR order_id IN (SELECT id FROM shop_order WHERE channel_id = $2))`,
      [id, channelId],
    );
    if (!row) throw new NotFoundException('Notification not found');
    return { ...this.map(row), bodyHtml: row.body_html };
  }

  /**
   * Called after an order transition commits. Returns `null` when the plugin is
   * disabled or the order has no email address, so callers never need to branch.
   */
  async createForOrder(orderId: number, event: string): Promise<number | null> {
    if (!(await this.isEnabled())) return null;

    const order = await this.db.queryOne<Record<string, unknown>>(
      `SELECT o.id, o.code, o.state, o.total_cents, o.currency,
              c.email, c.first_name, c.last_name
       FROM shop_order o LEFT JOIN customer c ON c.id = o.customer_id
       WHERE o.id = $1`,
      [orderId],
    );
    if (!order?.email) return null;

    const template = TEMPLATES[event] ?? FALLBACK_TEMPLATE;
    const store = await this.db.queryOne<{ value: string }>(
      `SELECT value FROM global_setting WHERE key = 'storeName'`,
    );
    const support = await this.db.queryOne<{ value: string }>(
      `SELECT value FROM global_setting WHERE key = 'supportEmail'`,
    );

    const storeName = store?.value || 'Arclight Store';
    const supportEmail = support?.value || 'support@arclight.dev';
    const customerName = [order.first_name, order.last_name].filter(Boolean).join(' ') || 'there';
    const code = String(order.code);

    const fill = (input: string) =>
      input.replace(/\{\{code\}\}/g, escapeHtml(code)).replace(/\{\{name\}\}/g, escapeHtml(customerName));

    const body = renderEmail({
      storeName,
      supportEmail,
      heading: fill(template.heading),
      message: fill(template.message),
      rows: [
        ['Order', code],
        ['Status', String(order.state)],
        ['Total', formatMoney(num(order.total_cents), String(order.currency || 'USD'))],
      ],
    });

    const row = await this.db.queryOne<Record<string, unknown>>(
      `INSERT INTO email_outbox (order_id, order_code, recipient, template, subject, body_html, status)
       VALUES ($1, $2, $3, $4, $5, $6, 'queued') RETURNING id`,
      [orderId, code, String(order.email), template.key, fill(template.subject), body],
    );
    const notificationId = num(row?.id);
    await this.queue.enqueue(EMAIL_JOB_TYPE, { notificationId });
    return notificationId;
  }

  /**
   * Queues a non-order email (administrator invite, password reset, ...).
   * Returns `null` when the plugin is disabled so settings never break.
   */
  async sendTemplate(
    templateKey: string,
    recipient: string,
    variables: Record<string, string>,
  ): Promise<number | null> {
    if (!(await this.isEnabled())) return null;
    const template = ADMIN_TEMPLATES[templateKey];
    if (!template) throw new BadRequestException(`Unknown email template "${templateKey}"`);

    const store = await this.db.queryOne<{ value: string }>(
      `SELECT value FROM global_setting WHERE key = 'storeName'`,
    );
    const support = await this.db.queryOne<{ value: string }>(
      `SELECT value FROM global_setting WHERE key = 'supportEmail'`,
    );
    const storeName = store?.value || 'Arclight Store';
    const supportEmail = support?.value || 'support@arclight.dev';

    const fill = (input: string) =>
      input.replace(/\{\{(\w+)\}\}/g, (_match, key: string) =>
        escapeHtml(variables[key] ?? ''),
      );

    const body = renderEmail({
      storeName,
      supportEmail,
      heading: fill(template.heading),
      message: fill(template.message),
      rows: [['Account', recipient]],
    });

    const row = await this.db.queryOne<Record<string, unknown>>(
      `INSERT INTO email_outbox (recipient, template, subject, body_html, status)
       VALUES ($1, $2, $3, $4, 'queued') RETURNING id`,
      [recipient, template.key, fill(template.subject), body],
    );
    const notificationId = num(row?.id);
    await this.queue.enqueue(EMAIL_JOB_TYPE, { notificationId });
    return notificationId;
  }

  /**
   * Sends through SMTP when configured, otherwise records the delivery so the
   * outbox stays inspectable without an external server.
   */
  async deliver(id: number): Promise<void> {
    const row = await this.db.queryOne<{
      id: number;
      recipient: string;
      subject: string;
      body_html: string;
      status: string;
    }>('SELECT id, recipient, subject, body_html, status FROM email_outbox WHERE id = $1', [id]);
    if (!row || row.status === 'sent') return;

    try {
      if (config.smtp.host) {
        const transporter = nodemailer.createTransport({
          host: config.smtp.host,
          port: config.smtp.port,
          secure: config.smtp.secure,
          auth: config.smtp.user
            ? { user: config.smtp.user, pass: config.smtp.pass }
            : undefined,
          connectionTimeout: 10_000,
          socketTimeout: 20_000,
        });
        await transporter.sendMail({
          from: config.smtp.from,
          to: row.recipient,
          replyTo: (await this.plugins.configValues('email-notifications')).replyTo || undefined,
          subject: row.subject,
          html: row.body_html,
        });
      } else {
        this.logger.log(`[mail:simulated] ${row.subject} → ${row.recipient}`);
      }
    } catch (error) {
      const message = (error as Error).message.slice(0, 500);
      await this.db.query(
        `UPDATE email_outbox SET status = 'failed', error = $2, attempts = attempts + 1 WHERE id = $1`,
        [id, message],
      );
      // Rethrowing lets the durable queue retry with backoff.
      throw error;
    }

    await this.db.query(
      `UPDATE email_outbox
       SET status = 'sent', error = NULL, attempts = attempts + 1, sent_at = now()
       WHERE id = $1`,
      [id],
    );
  }

  async resend(id: number) {
    if (!(await this.isEnabled())) {
      throw new BadRequestException(
        'The email notifications plugin is disabled. Enable it on the Plugins page.',
      );
    }
    const existing = await this.db.queryOne<{ status: string }>(
      'SELECT status FROM email_outbox WHERE id = $1',
      [id],
    );
    if (!existing) throw new NotFoundException('Notification not found');

    await this.db.query(
      `UPDATE email_outbox SET status = 'queued', error = NULL, sent_at = NULL WHERE id = $1`,
      [id],
    );
    await this.queue.enqueue(EMAIL_JOB_TYPE, { notificationId: id });
    this.logger.log(`Requeued notification ${id}`);
    return this.detail(id);
  }
}
