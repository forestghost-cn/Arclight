import {
  BadRequestException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { createHmac, randomBytes } from 'node:crypto';
import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
} from 'class-validator';
import { DbService } from '../db/db.service';
import { QueueService } from '../infra/queue.service';
import { iso, num } from '../common/http';

export const WEBHOOK_JOB_TYPE = 'webhook.deliver';

export class CreateWebhookDto {
  @IsUrl({ require_tld: false })
  url!: string;

  @IsOptional()
  @IsString()
  secret?: string;

  @IsOptional()
  @IsString()
  events?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class UpdateWebhookDto {
  @IsOptional()
  @IsUrl({ require_tld: false })
  url?: string;

  @IsOptional()
  @IsString()
  secret?: string;

  @IsOptional()
  @IsString()
  events?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

/**
 * Signs and posts order events to registered endpoints. Delivery records are
 * persisted before the HTTP call so retries and response codes stay visible.
 */
@Injectable()
export class WebhooksService implements OnModuleInit {
  constructor(
    private readonly db: DbService,
    private readonly queue: QueueService,
  ) {}

  onModuleInit(): void {
    this.queue.registerHandler(WEBHOOK_JOB_TYPE, async (payload) => {
      await this.deliver(num(payload.deliveryId));
    });
  }

  private mapEndpoint(row: Record<string, unknown>) {
    return {
      id: num(row.id),
      url: row.url,
      events: String(row.events ?? '*'),
      description: row.description,
      enabled: Boolean(row.enabled),
      createdAt: iso(row.created_at),
      updatedAt: iso(row.updated_at),
    };
  }

  async list() {
    const endpoints = await this.db.query<Record<string, unknown>>(
      `SELECT * FROM webhook_endpoint ORDER BY created_at DESC, id DESC`,
    );
    const deliveries = await this.db.query<Record<string, unknown>>(
      `SELECT d.*, e.url FROM webhook_delivery d
       JOIN webhook_endpoint e ON e.id = d.endpoint_id
       ORDER BY d.created_at DESC, d.id DESC LIMIT 20`,
    );
    return {
      items: endpoints.map((row) => this.mapEndpoint(row)),
      deliveries: deliveries.map((row) => ({
        id: num(row.id),
        endpointId: num(row.endpoint_id),
        url: row.url,
        event: row.event,
        status: row.status,
        attempts: num(row.attempts),
        responseCode: row.response_code === null ? null : num(row.response_code),
        error: row.error,
        createdAt: iso(row.created_at),
        deliveredAt: iso(row.delivered_at),
      })),
    };
  }

  async create(dto: CreateWebhookDto) {
    const secret = dto.secret?.trim() || `whsec_${randomBytes(18).toString('hex')}`;
    const row = await this.db.queryOne<Record<string, unknown>>(
      `INSERT INTO webhook_endpoint (url, secret, events, description, enabled)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [
        dto.url.trim(),
        secret,
        dto.events?.trim() || '*',
        dto.description ?? '',
        dto.enabled ?? true,
      ],
    );
    // The signing secret is returned once so it can be stored by the receiver.
    return { item: this.mapEndpoint(row!), secret };
  }

  async update(id: number, dto: UpdateWebhookDto) {
    const existing = await this.db.queryOne('SELECT id FROM webhook_endpoint WHERE id = $1', [id]);
    if (!existing) throw new NotFoundException('Webhook endpoint not found');
    const sets: string[] = [];
    const args: unknown[] = [];
    const assign = (column: string, value: unknown) => {
      args.push(value);
      sets.push(`${column} = $${args.length}`);
    };
    if (dto.url !== undefined) assign('url', dto.url.trim());
    if (dto.secret !== undefined && dto.secret.trim()) assign('secret', dto.secret.trim());
    if (dto.events !== undefined) assign('events', dto.events.trim() || '*');
    if (dto.description !== undefined) assign('description', dto.description);
    if (dto.enabled !== undefined) assign('enabled', dto.enabled);
    if (sets.length === 0) throw new BadRequestException('Nothing to update');
    args.push(id);
    const row = await this.db.queryOne<Record<string, unknown>>(
      `UPDATE webhook_endpoint SET ${sets.join(', ')}, updated_at = now()
       WHERE id = $${args.length} RETURNING *`,
      args,
    );
    return this.mapEndpoint(row!);
  }

  async remove(id: number) {
    const rows = await this.db.query('DELETE FROM webhook_endpoint WHERE id = $1 RETURNING id', [id]);
    if (rows.length === 0) throw new NotFoundException('Webhook endpoint not found');
    return { ok: true };
  }

  /** Queues one delivery per subscribed endpoint. Never throws. */
  async dispatch(event: string, payload: Record<string, unknown>): Promise<void> {
    try {
      const endpoints = await this.db.query<Record<string, unknown>>(
        'SELECT id, events FROM webhook_endpoint WHERE enabled = true',
      );
      const body = JSON.stringify({ event, occurredAt: new Date().toISOString(), data: payload });
      for (const endpoint of endpoints) {
        const events = String(endpoint.events || '*')
          .split(',')
          .map((value) => value.trim())
          .filter(Boolean);
        if (!events.includes('*') && !events.includes(event)) continue;
        const delivery = await this.db.queryOne<{ id: number }>(
          `INSERT INTO webhook_delivery (endpoint_id, event, payload, status)
           VALUES ($1, $2, $3, 'pending') RETURNING id`,
          [num(endpoint.id), event, body],
        );
        await this.queue.enqueue(WEBHOOK_JOB_TYPE, { deliveryId: num(delivery?.id) });
      }
    } catch {
      // Webhooks are best effort and must never fail the caller's transaction.
    }
  }

  private async deliver(id: number): Promise<void> {
    const row = await this.db.queryOne<Record<string, unknown>>(
      `SELECT d.id, d.payload, d.status, d.event, e.url, e.secret
       FROM webhook_delivery d JOIN webhook_endpoint e ON e.id = d.endpoint_id
       WHERE d.id = $1`,
      [id],
    );
    if (!row || row.status === 'delivered') return;

    const body = String(row.payload);
    const signature = createHmac('sha256', String(row.secret)).update(body).digest('hex');
    let status = 0;
    try {
      const response = await fetch(String(row.url), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Arclight-Event': String(row.event),
          'X-Arclight-Delivery': String(row.id),
          'X-Arclight-Signature': `sha256=${signature}`,
        },
        body,
        signal: AbortSignal.timeout(5000),
      });
      status = response.status;
      const ok = response.ok;
      await this.db.query(
        `UPDATE webhook_delivery SET status = $2, attempts = attempts + 1,
           response_code = $3, error = $4, delivered_at = CASE WHEN $2 = 'delivered' THEN now() ELSE NULL END
         WHERE id = $1`,
        [id, ok ? 'delivered' : 'failed', status, ok ? null : `Endpoint responded ${status}`],
      );
      if (!ok) throw new Error(`Endpoint responded ${status}`);
    } catch (error) {
      await this.db.query(
        `UPDATE webhook_delivery SET status = 'failed', attempts = attempts + 1,
           response_code = COALESCE($2, response_code), error = $3
         WHERE id = $1`,
        [id, status || null, (error as Error).message.slice(0, 300)],
      );
      // Rethrow so the durable queue retries with backoff.
      throw error;
    }
  }
}
