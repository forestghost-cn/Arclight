import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { DbService } from '../db/db.service';
import { iso, num, searchTerm } from '../common/http';

export class CreatePromotionDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsString()
  @IsNotEmpty()
  code!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsIn(['percentage', 'fixed'])
  discountType!: 'percentage' | 'fixed';

  @IsInt()
  @Min(1)
  discountValue!: number;

  @IsIn(['order', 'product'])
  appliesTo!: 'order' | 'product';

  @IsOptional()
  @IsDateString()
  startsAt?: string;

  @IsOptional()
  @IsDateString()
  endsAt?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  usageLimit?: number;
}

export class UpdatePromotionDto {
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
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsIn(['percentage', 'fixed'])
  discountType?: 'percentage' | 'fixed';

  @IsOptional()
  @IsInt()
  @Min(1)
  discountValue?: number;

  @IsOptional()
  @IsIn(['order', 'product'])
  appliesTo?: 'order' | 'product';

  @IsOptional()
  @IsDateString()
  startsAt?: string | null;

  @IsOptional()
  @IsDateString()
  endsAt?: string | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  usageLimit?: number | null;
}

function statusOf(row: Record<string, unknown>): 'active' | 'scheduled' | 'expired' | 'disabled' {
  if (!row.enabled) return 'disabled';
  const now = Date.now();
  const startsAt = row.starts_at ? new Date(String(row.starts_at)).getTime() : null;
  const endsAt = row.ends_at ? new Date(String(row.ends_at)).getTime() : null;
  if (startsAt && now < startsAt) return 'scheduled';
  if (endsAt && now > endsAt) return 'expired';
  return 'active';
}

@Injectable()
export class PromotionsService {
  constructor(private readonly db: DbService) {}

  private map(row: Record<string, unknown>) {
    return {
      id: num(row.id),
      name: row.name,
      code: row.code,
      description: row.description ?? '',
      enabled: Boolean(row.enabled),
      discountType: row.discount_type,
      discountValue: num(row.discount_value),
      appliesTo: row.applies_to,
      startsAt: iso(row.starts_at),
      endsAt: iso(row.ends_at),
      usageLimit: row.usage_limit ? num(row.usage_limit) : null,
      usageCount: num(row.usage_count),
      status: statusOf(row),
      createdAt: iso(row.created_at),
    };
  }

  async list(raw: Record<string, unknown>) {
    const search = searchTerm(raw.search).toLowerCase();
    const status = String(raw.status ?? '').trim();
    const rows = await this.db.query<Record<string, unknown>>(
      'SELECT * FROM promotion ORDER BY created_at DESC, id DESC',
    );
    const mapped = rows.map((row) => this.map(row));
    const counts: Record<string, number> = { active: 0, scheduled: 0, expired: 0, disabled: 0 };
    for (const promotion of mapped) {
      counts[promotion.status] = (counts[promotion.status] ?? 0) + 1;
    }
    const items = mapped.filter((promotion) => {
      if (status && promotion.status !== status) return false;
      if (search) {
        const haystack = `${promotion.name} ${promotion.code} ${promotion.description}`.toLowerCase();
        if (!haystack.includes(search)) return false;
      }
      return true;
    });
    return { items, total: items.length, counts };
  }

  private validate(discountType: string, discountValue: number): void {
    if (discountType === 'percentage' && (discountValue < 1 || discountValue > 100)) {
      throw new BadRequestException('A percentage discount must be between 1 and 100');
    }
  }

  async create(dto: CreatePromotionDto) {
    this.validate(dto.discountType, dto.discountValue);
    const code = dto.code.trim().toUpperCase();
    const duplicate = await this.db.queryOne('SELECT id FROM promotion WHERE upper(code) = $1', [code]);
    if (duplicate) throw new ConflictException(`The coupon code "${code}" is already in use`);
    const row = await this.db.queryOne<{ id: number }>(
      `INSERT INTO promotion (name, code, description, enabled, discount_type, discount_value,
         applies_to, starts_at, ends_at, usage_limit, usage_count)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 0) RETURNING id`,
      [
        dto.name,
        code,
        dto.description ?? '',
        dto.enabled ?? true,
        dto.discountType,
        dto.discountValue,
        dto.appliesTo,
        dto.startsAt ?? null,
        dto.endsAt ?? null,
        dto.usageLimit ?? null,
      ],
    );
    const created = await this.db.queryOne<Record<string, unknown>>('SELECT * FROM promotion WHERE id = $1', [
      num(row?.id),
    ]);
    return this.map(created!);
  }

  async update(id: number, dto: UpdatePromotionDto) {
    const existing = await this.db.queryOne<Record<string, unknown>>(
      'SELECT * FROM promotion WHERE id = $1',
      [id],
    );
    if (!existing) throw new NotFoundException('Promotion not found');
    if (dto.discountType || dto.discountValue !== undefined) {
      this.validate(
        dto.discountType ?? String(existing.discount_type),
        dto.discountValue ?? num(existing.discount_value),
      );
    }

    const sets: string[] = [];
    const args: unknown[] = [];
    const assign = (column: string, value: unknown) => {
      args.push(value);
      sets.push(`${column} = $${args.length}`);
    };
    if (dto.name !== undefined) assign('name', dto.name);
    if (dto.code !== undefined) {
      const code = dto.code.trim().toUpperCase();
      const duplicate = await this.db.queryOne(
        'SELECT id FROM promotion WHERE upper(code) = $1 AND id <> $2',
        [code, id],
      );
      if (duplicate) throw new ConflictException(`The coupon code "${code}" is already in use`);
      assign('code', code);
    }
    if (dto.description !== undefined) assign('description', dto.description);
    if (dto.enabled !== undefined) assign('enabled', dto.enabled);
    if (dto.discountType !== undefined) assign('discount_type', dto.discountType);
    if (dto.discountValue !== undefined) assign('discount_value', dto.discountValue);
    if (dto.appliesTo !== undefined) assign('applies_to', dto.appliesTo);
    if (dto.startsAt !== undefined) assign('starts_at', dto.startsAt);
    if (dto.endsAt !== undefined) assign('ends_at', dto.endsAt);
    if (dto.usageLimit !== undefined) assign('usage_limit', dto.usageLimit);
    if (sets.length > 0) {
      args.push(id);
      await this.db.query(`UPDATE promotion SET ${sets.join(', ')} WHERE id = $${args.length}`, args);
    }
    const row = await this.db.queryOne<Record<string, unknown>>('SELECT * FROM promotion WHERE id = $1', [id]);
    return this.map(row!);
  }

  async remove(id: number) {
    const rows = await this.db.query('DELETE FROM promotion WHERE id = $1 RETURNING id', [id]);
    if (rows.length === 0) throw new NotFoundException('Promotion not found');
    return { ok: true };
  }
}
