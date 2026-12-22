import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { DbService } from '../db/db.service';
import { ChannelsService } from '../channels/channels.service';
import { iso, num } from '../common/http';

export const SHIPPING_CALCULATORS = ['flat-rate', 'free', 'weight-based'] as const;

export class CreateShippingMethodDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsOptional()
  @IsString()
  code?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsIn(SHIPPING_CALCULATORS)
  calculator!: (typeof SHIPPING_CALCULATORS)[number];

  @IsInt()
  @Min(0)
  rateCents!: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  minOrderCents?: number;

  @IsOptional()
  @IsString()
  estimatedDelivery?: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class UpdateShippingMethodDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  code?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsIn(SHIPPING_CALCULATORS)
  calculator?: (typeof SHIPPING_CALCULATORS)[number];

  @IsOptional()
  @IsInt()
  @Min(0)
  rateCents?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  minOrderCents?: number;

  @IsOptional()
  @IsString()
  estimatedDelivery?: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

function slugCode(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

@Injectable()
export class ShippingService {
  constructor(
    private readonly db: DbService,
    private readonly channels: ChannelsService,
  ) {}

  private map(row: Record<string, unknown>) {
    return {
      id: num(row.id),
      channelId: row.channel_id ? num(row.channel_id) : null,
      code: row.code,
      name: row.name,
      description: row.description ?? '',
      calculator: row.calculator,
      rateCents: num(row.rate_cents),
      minOrderCents: num(row.min_order_cents),
      estimatedDelivery: row.estimated_delivery ?? '',
      enabled: Boolean(row.enabled),
      createdAt: iso(row.created_at),
    };
  }

  async list() {
    const channelId = await this.channels.activeId();
    const rows = await this.db.query<Record<string, unknown>>(
      'SELECT * FROM shipping_method WHERE channel_id = $1 ORDER BY enabled DESC, id ASC',
      [channelId],
    );
    const items = rows.map((row) => this.map(row));
    return {
      items,
      counts: {
        total: items.length,
        enabled: items.filter((item) => item.enabled).length,
        free: items.filter((item) => item.calculator === 'free' || item.rateCents === 0).length,
      },
    };
  }

  async create(dto: CreateShippingMethodDto) {
    const channelId = await this.channels.activeId();
    const code = (dto.code?.trim() || slugCode(dto.name)).toLowerCase();
    const duplicate = await this.db.queryOne(
      'SELECT id FROM shipping_method WHERE lower(code) = $1 AND channel_id = $2',
      [code, channelId],
    );
    if (duplicate) throw new ConflictException(`A shipping method with code "${code}" already exists`);
    const row = await this.db.queryOne<Record<string, unknown>>(
      `INSERT INTO shipping_method (code, name, description, calculator, rate_cents,
         min_order_cents, estimated_delivery, enabled, channel_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
      [
        code,
        dto.name.trim(),
        dto.description ?? '',
        dto.calculator,
        dto.rateCents,
        dto.minOrderCents ?? 0,
        dto.estimatedDelivery ?? '',
        dto.enabled ?? true,
        channelId,
      ],
    );
    return this.map(row!);
  }

  async update(id: number, dto: UpdateShippingMethodDto) {
    const channelId = await this.channels.activeId();
    const existing = await this.db.queryOne<Record<string, unknown>>(
      'SELECT * FROM shipping_method WHERE id = $1 AND channel_id = $2',
      [id, channelId],
    );
    if (!existing) throw new NotFoundException('Shipping method not found');

    const sets: string[] = [];
    const args: unknown[] = [];
    const assign = (column: string, value: unknown) => {
      args.push(value);
      sets.push(`${column} = $${args.length}`);
    };
    if (dto.name !== undefined) assign('name', dto.name.trim());
    if (dto.code !== undefined) {
      const code = dto.code.trim().toLowerCase();
      if (!code) throw new BadRequestException('A code is required');
      const duplicate = await this.db.queryOne(
        'SELECT id FROM shipping_method WHERE lower(code) = $1 AND channel_id = $2 AND id <> $3',
        [code, channelId, id],
      );
      if (duplicate) throw new ConflictException(`A shipping method with code "${code}" already exists`);
      assign('code', code);
    }
    if (dto.description !== undefined) assign('description', dto.description);
    if (dto.calculator !== undefined) assign('calculator', dto.calculator);
    if (dto.rateCents !== undefined) assign('rate_cents', dto.rateCents);
    if (dto.minOrderCents !== undefined) assign('min_order_cents', dto.minOrderCents);
    if (dto.estimatedDelivery !== undefined) assign('estimated_delivery', dto.estimatedDelivery);
    if (dto.enabled !== undefined) assign('enabled', dto.enabled);
    if (sets.length > 0) {
      args.push(id);
      await this.db.query(`UPDATE shipping_method SET ${sets.join(', ')} WHERE id = $${args.length}`, args);
    }
    const row = await this.db.queryOne<Record<string, unknown>>(
      'SELECT * FROM shipping_method WHERE id = $1',
      [id],
    );
    return this.map(row!);
  }

  async remove(id: number) {
    const channelId = await this.channels.activeId();
    const rows = await this.db.query(
      'DELETE FROM shipping_method WHERE id = $1 AND channel_id = $2 RETURNING id',
      [id, channelId],
    );
    if (rows.length === 0) throw new NotFoundException('Shipping method not found');
    return { ok: true };
  }
}
