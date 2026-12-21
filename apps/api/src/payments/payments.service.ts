import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { IsBoolean, IsIn, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { DbService } from '../db/db.service';
import { iso, num } from '../common/http';

export const PAYMENT_HANDLERS = [
  'stripe',
  'cod',
  'bank-transfer',
  'paypal',
  'alipay',
  'wechat-pay',
] as const;

export class CreatePaymentMethodDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsOptional()
  @IsString()
  code?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsIn(PAYMENT_HANDLERS)
  handler!: (typeof PAYMENT_HANDLERS)[number];

  @IsOptional()
  @IsBoolean()
  testMode?: boolean;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class UpdatePaymentMethodDto {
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
  @IsIn(PAYMENT_HANDLERS)
  handler?: (typeof PAYMENT_HANDLERS)[number];

  @IsOptional()
  @IsBoolean()
  testMode?: boolean;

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
export class PaymentsService {
  constructor(private readonly db: DbService) {}

  private map(row: Record<string, unknown>) {
    return {
      id: num(row.id),
      code: row.code,
      name: row.name,
      description: row.description ?? '',
      handler: row.handler,
      testMode: Boolean(row.test_mode),
      enabled: Boolean(row.enabled),
      createdAt: iso(row.created_at),
    };
  }

  async list() {
    const rows = await this.db.query<Record<string, unknown>>(
      'SELECT * FROM payment_method ORDER BY enabled DESC, id ASC',
    );
    const items = rows.map((row) => this.map(row));
    return {
      items,
      counts: {
        total: items.length,
        enabled: items.filter((item) => item.enabled).length,
        test: items.filter((item) => item.testMode).length,
      },
    };
  }

  async create(dto: CreatePaymentMethodDto) {
    const code = (dto.code?.trim() || slugCode(dto.name)).toLowerCase();
    const duplicate = await this.db.queryOne('SELECT id FROM payment_method WHERE lower(code) = $1', [code]);
    if (duplicate) throw new ConflictException(`A payment method with code "${code}" already exists`);
    const row = await this.db.queryOne<Record<string, unknown>>(
      `INSERT INTO payment_method (code, name, description, handler, test_mode, enabled)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [
        code,
        dto.name.trim(),
        dto.description ?? '',
        dto.handler,
        dto.testMode ?? true,
        dto.enabled ?? true,
      ],
    );
    return this.map(row!);
  }

  async update(id: number, dto: UpdatePaymentMethodDto) {
    const existing = await this.db.queryOne('SELECT id FROM payment_method WHERE id = $1', [id]);
    if (!existing) throw new NotFoundException('Payment method not found');

    const sets: string[] = [];
    const args: unknown[] = [];
    const assign = (column: string, value: unknown) => {
      args.push(value);
      sets.push(`${column} = $${args.length}`);
    };
    if (dto.name !== undefined) assign('name', dto.name.trim());
    if (dto.code !== undefined) {
      const code = dto.code.trim().toLowerCase();
      const duplicate = await this.db.queryOne(
        'SELECT id FROM payment_method WHERE lower(code) = $1 AND id <> $2',
        [code, id],
      );
      if (duplicate) throw new ConflictException(`A payment method with code "${code}" already exists`);
      assign('code', code);
    }
    if (dto.description !== undefined) assign('description', dto.description);
    if (dto.handler !== undefined) assign('handler', dto.handler);
    if (dto.testMode !== undefined) assign('test_mode', dto.testMode);
    if (dto.enabled !== undefined) assign('enabled', dto.enabled);
    if (sets.length > 0) {
      args.push(id);
      await this.db.query(`UPDATE payment_method SET ${sets.join(', ')} WHERE id = $${args.length}`, args);
    }
    const row = await this.db.queryOne<Record<string, unknown>>(
      'SELECT * FROM payment_method WHERE id = $1',
      [id],
    );
    return this.map(row!);
  }

  async remove(id: number) {
    const rows = await this.db.query('DELETE FROM payment_method WHERE id = $1 RETURNING id', [id]);
    if (rows.length === 0) throw new NotFoundException('Payment method not found');
    return { ok: true };
  }
}
