import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AsyncLocalStorage } from 'node:async_hooks';
import { DbService } from '../db/db.service';
import { iso, num } from '../common/http';

export interface ChannelContext {
  id: number;
  code: string;
  name: string;
  currency: string;
  defaultLanguage: string;
  taxIncluded: boolean;
  isDefault: boolean;
}

interface ChannelRow {
  id: number;
  code: string;
  name: string;
  currency: string;
  default_language: string;
  tax_included: boolean;
  is_default: boolean;
  support_email: string | null;
  description: string | null;
  created_at: string | Date;
  product_count?: number;
  order_count?: number;
}

export interface ChannelInput {
  code?: string;
  name?: string;
  currency?: string;
  defaultLanguage?: string;
  taxIncluded?: boolean;
  supportEmail?: string;
  description?: string;
}

/**
 * Resolves the channel of the current request and keeps a small in-process
 * cache for the middleware. Every catalogue/sales query scopes itself with the
 * active channel id, so data never leaks between storefronts.
 */
@Injectable()
export class ChannelsService {
  private readonly storage = new AsyncLocalStorage<ChannelContext>();
  private readonly cache = new Map<string, ChannelContext>();

  constructor(private readonly db: DbService) {}

  private map(row: ChannelRow): ChannelContext {
    return {
      id: num(row.id),
      code: String(row.code),
      name: String(row.name),
      currency: String(row.currency),
      defaultLanguage: String(row.default_language),
      taxIncluded: Boolean(row.tax_included),
      isDefault: Boolean(row.is_default),
    };
  }

  /** Makes `channel` the implicit scope for the rest of the request. */
  runWith<T>(channel: ChannelContext, run: () => T): T {
    return this.storage.run(channel, run);
  }

  current(): ChannelContext | null {
    return this.storage.getStore() ?? null;
  }

  /** Channel of the current request, or the default one outside a request. */
  async active(): Promise<ChannelContext> {
    return this.current() ?? (await this.defaultChannel());
  }

  async activeId(): Promise<number> {
    return (await this.active()).id;
  }

  async defaultChannel(): Promise<ChannelContext> {
    const cached = this.cache.get('default');
    if (cached) return cached;
    const row = await this.db.queryOne<ChannelRow>(
      'SELECT * FROM channel ORDER BY is_default DESC, id ASC LIMIT 1',
    );
    if (!row) throw new BadRequestException('No channel is configured');
    const channel = this.map(row);
    this.cacheChannel(channel, 'default');
    return channel;
  }

  /**
   * Accepts a numeric id or a channel code. An empty reference resolves to the
   * default channel so existing clients keep working unchanged.
   */
  async resolve(reference?: string | null): Promise<ChannelContext> {
    const value = String(reference ?? '').trim();
    if (!value) return this.defaultChannel();
    const byId = /^\d+$/.test(value);
    const key = byId ? `id:${value}` : `code:${value.toLowerCase()}`;
    const cached = this.cache.get(key);
    if (cached) return cached;
    const row = await this.db.queryOne<ChannelRow>(
      byId
        ? 'SELECT * FROM channel WHERE id = $1'
        : 'SELECT * FROM channel WHERE lower(code) = lower($1)',
      [byId ? Number(value) : value],
    );
    if (!row) throw new BadRequestException(`Unknown channel: ${value}`);
    const channel = this.map(row);
    this.cacheChannel(channel);
    return channel;
  }

  private cacheChannel(channel: ChannelContext, extraKey?: string): void {
    this.cache.set(`id:${channel.id}`, channel);
    this.cache.set(`code:${channel.code.toLowerCase()}`, channel);
    if (extraKey) this.cache.set(extraKey, channel);
  }

  invalidate(): void {
    this.cache.clear();
  }

  async list() {
    const rows = await this.db.query<ChannelRow>(
      `SELECT c.*,
              (SELECT COUNT(*)::int FROM product p WHERE p.channel_id = c.id) AS product_count,
              (SELECT COUNT(*)::int FROM shop_order o WHERE o.channel_id = c.id) AS order_count
       FROM channel c ORDER BY c.is_default DESC, c.id ASC`,
    );
    return {
      items: rows.map((row) => ({
        ...this.map(row),
        supportEmail: row.support_email,
        description: row.description,
        productCount: num(row.product_count),
        orderCount: num(row.order_count),
        createdAt: iso(row.created_at),
      })),
    };
  }

  private normalizeLanguage(value: string): string {
    const language = String(value ?? '').trim().toLowerCase();
    if (language !== 'en' && language !== 'zh') {
      throw new BadRequestException('A channel language must be "en" or "zh"');
    }
    return language;
  }

  async create(dto: ChannelInput) {
    const code = String(dto.code ?? '').trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]*$/.test(code)) {
      throw new BadRequestException('A channel code may only contain lowercase letters, numbers and dashes');
    }
    const name = String(dto.name ?? '').trim();
    if (!name) throw new BadRequestException('A channel name is required');
    const defaultLanguage = this.normalizeLanguage(dto.defaultLanguage ?? 'en');
    const duplicate = await this.db.queryOne('SELECT id FROM channel WHERE lower(code) = $1', [code]);
    if (duplicate) throw new ConflictException(`A channel with code "${code}" already exists`);

    const row = await this.db.queryOne<ChannelRow>(
      `INSERT INTO channel (code, name, currency, default_language, tax_included, support_email, description)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [
        code,
        name,
        String(dto.currency ?? 'USD').toUpperCase(),
        defaultLanguage,
        dto.taxIncluded ?? false,
        dto.supportEmail ?? null,
        dto.description ?? '',
      ],
    );
    this.invalidate();
    const channels = await this.list();
    return channels.items.find((channel) => channel.id === num(row?.id));
  }

  async update(id: number, dto: ChannelInput) {
    const existing = await this.db.queryOne('SELECT id FROM channel WHERE id = $1', [id]);
    if (!existing) throw new NotFoundException('Channel not found');

    const sets: string[] = [];
    const args: unknown[] = [];
    const assign = (column: string, value: unknown) => {
      args.push(value);
      sets.push(`${column} = $${args.length}`);
    };
    if (dto.name !== undefined) assign('name', dto.name);
    if (dto.currency !== undefined) assign('currency', dto.currency.toUpperCase());
    if (dto.defaultLanguage !== undefined) {
      assign('default_language', this.normalizeLanguage(dto.defaultLanguage));
    }
    if (dto.taxIncluded !== undefined) assign('tax_included', dto.taxIncluded);
    if (dto.supportEmail !== undefined) assign('support_email', dto.supportEmail);
    if (dto.description !== undefined) assign('description', dto.description);
    if (sets.length > 0) {
      args.push(id);
      await this.db.query(`UPDATE channel SET ${sets.join(', ')} WHERE id = $${args.length}`, args);
      this.invalidate();
    }
    const channels = await this.list();
    return channels.items.find((channel) => channel.id === id);
  }

  /**
   * A channel can only be removed while it owns no catalogue, order or
   * configuration data, and the default channel always stays.
   */
  async remove(id: number) {
    const existing = await this.db.queryOne<{ is_default: boolean }>(
      'SELECT is_default FROM channel WHERE id = $1',
      [id],
    );
    if (!existing) throw new NotFoundException('Channel not found');
    if (existing.is_default) {
      throw new BadRequestException('The default channel cannot be deleted');
    }
    const total = await this.db.queryOne<{ count: number }>('SELECT COUNT(*)::int AS count FROM channel');
    if (num(total?.count) <= 1) {
      throw new BadRequestException('At least one channel must remain');
    }

    const counts = await this.db.queryOne<Record<string, number>>(
      `SELECT
         (SELECT COUNT(*)::int FROM product WHERE channel_id = $1) AS products,
         (SELECT COUNT(*)::int FROM shop_order WHERE channel_id = $1) AS orders,
         (SELECT COUNT(*)::int FROM tax_rate WHERE channel_id = $1) AS tax_rates,
         (SELECT COUNT(*)::int FROM shipping_method WHERE channel_id = $1) AS shipping_methods`,
      [id],
    );
    const owned = Object.entries(counts ?? {}).filter(([, value]) => num(value) > 0);
    if (owned.length > 0) {
      const detail = owned
        .map(([key, value]) => `${num(value)} ${key.replace('_', ' ')}`)
        .join(', ');
      throw new BadRequestException(
        `This channel still owns ${detail}. Move or delete that data before removing the channel.`,
      );
    }

    await this.db.query('DELETE FROM channel WHERE id = $1', [id]);
    this.invalidate();
    return { ok: true };
  }
}
