import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { DbService } from '../db/db.service';
import { ChannelsService } from '../channels/channels.service';
import { iso, num } from '../common/http';

export const TAX_ZONES = [
  'United States',
  'Canada',
  'United Kingdom',
  'European Union',
  'Australia',
  'Japan',
  'Worldwide',
] as const;

export class CreateTaxCategoryDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

export class UpdateTaxCategoryDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

export class CreateTaxRateDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsInt()
  @Min(1)
  categoryId!: number;

  @IsString()
  @IsNotEmpty()
  zone!: string;

  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(100)
  rate!: number;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class UpdateTaxRateDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  categoryId?: number;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  zone?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(100)
  rate?: number;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

@Injectable()
export class TaxesService {
  constructor(
    private readonly db: DbService,
    private readonly channels: ChannelsService,
  ) {}

  private mapCategory(row: Record<string, unknown>) {
    return {
      id: num(row.id),
      name: row.name,
      isDefault: Boolean(row.is_default),
      rateCount: num(row.rate_count),
      createdAt: iso(row.created_at),
    };
  }

  private mapRate(row: Record<string, unknown>) {
    return {
      id: num(row.id),
      channelId: row.channel_id ? num(row.channel_id) : null,
      name: row.name,
      categoryId: num(row.category_id),
      categoryName: row.category_name,
      zone: row.zone,
      rate: num(row.rate),
      enabled: Boolean(row.enabled),
      createdAt: iso(row.created_at),
    };
  }

  async listCategories() {
    const channelId = await this.channels.activeId();
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT c.*, COUNT(r.id)::int AS rate_count
       FROM tax_category c
       LEFT JOIN tax_rate r ON r.category_id = c.id AND r.channel_id = $1
       GROUP BY c.id
       ORDER BY c.is_default DESC, c.name ASC`,
      [channelId],
    );
    return {
      items: rows.map((row) => this.mapCategory(row)),
      zones: TAX_ZONES,
    };
  }

  async createCategory(dto: CreateTaxCategoryDto) {
    const name = dto.name.trim();
    const duplicate = await this.db.queryOne(
      'SELECT id FROM tax_category WHERE lower(name) = lower($1)',
      [name],
    );
    if (duplicate) throw new ConflictException(`A tax category named "${name}" already exists`);
    const row = await this.db.queryOne<{ id: number }>(
      'INSERT INTO tax_category (name, is_default) VALUES ($1, $2) RETURNING id',
      [name, dto.isDefault ?? false],
    );
    const id = num(row?.id);
    if (dto.isDefault) {
      await this.db.query('UPDATE tax_category SET is_default = false WHERE id <> $1', [id]);
    }
    return this.category(id);
  }

  async updateCategory(id: number, dto: UpdateTaxCategoryDto) {
    const existing = await this.db.queryOne('SELECT id FROM tax_category WHERE id = $1', [id]);
    if (!existing) throw new NotFoundException('Tax category not found');
    if (dto.name !== undefined) {
      const name = dto.name.trim();
      const duplicate = await this.db.queryOne(
        'SELECT id FROM tax_category WHERE lower(name) = lower($1) AND id <> $2',
        [name, id],
      );
      if (duplicate) throw new ConflictException(`A tax category named "${name}" already exists`);
      await this.db.query('UPDATE tax_category SET name = $1 WHERE id = $2', [name, id]);
    }
    if (dto.isDefault !== undefined) {
      await this.db.query('UPDATE tax_category SET is_default = $1 WHERE id = $2', [dto.isDefault, id]);
      if (dto.isDefault) {
        await this.db.query('UPDATE tax_category SET is_default = false WHERE id <> $1', [id]);
      }
    }
    return this.category(id);
  }

  private async category(id: number) {
    const channelId = await this.channels.activeId();
    const row = await this.db.queryOne<Record<string, unknown>>(
      `SELECT c.*, (SELECT COUNT(*)::int FROM tax_rate r
         WHERE r.category_id = c.id AND r.channel_id = $2) AS rate_count
       FROM tax_category c WHERE c.id = $1`,
      [id, channelId],
    );
    if (!row) throw new NotFoundException('Tax category not found');
    return this.mapCategory(row);
  }

  async removeCategory(id: number) {
    const rows = await this.db.query('DELETE FROM tax_category WHERE id = $1 RETURNING id', [id]);
    if (rows.length === 0) throw new NotFoundException('Tax category not found');
    const remainingDefault = await this.db.queryOne(
      'SELECT id FROM tax_category WHERE is_default = true LIMIT 1',
    );
    if (!remainingDefault) {
      await this.db.query(
        'UPDATE tax_category SET is_default = true WHERE id = (SELECT MIN(id) FROM tax_category)',
      );
    }
    return { ok: true };
  }

  async listRates(raw: Record<string, unknown>) {
    const channelId = await this.channels.activeId();
    const categoryId = num(raw.categoryId, 0);
    const args: unknown[] = [channelId];
    let whereSql = 'WHERE r.channel_id = $1';
    if (categoryId > 0) {
      args.push(categoryId);
      whereSql += ` AND r.category_id = $${args.length}`;
    }
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT r.*, c.name AS category_name
       FROM tax_rate r JOIN tax_category c ON c.id = r.category_id
       ${whereSql}
       ORDER BY c.name ASC, r.zone ASC, r.name ASC`,
      args,
    );
    return { items: rows.map((row) => this.mapRate(row)), zones: TAX_ZONES };
  }

  async createRate(dto: CreateTaxRateDto) {
    const channelId = await this.channels.activeId();
    const category = await this.db.queryOne('SELECT id FROM tax_category WHERE id = $1', [dto.categoryId]);
    if (!category) throw new NotFoundException('Tax category not found');
    const row = await this.db.queryOne<Record<string, unknown>>(
      `INSERT INTO tax_rate (name, category_id, zone, rate, enabled, channel_id)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [dto.name.trim(), dto.categoryId, dto.zone, dto.rate, dto.enabled ?? true, channelId],
    );
    return this.rate(num(row?.id));
  }

  async updateRate(id: number, dto: UpdateTaxRateDto) {
    const channelId = await this.channels.activeId();
    const existing = await this.db.queryOne(
      'SELECT id FROM tax_rate WHERE id = $1 AND channel_id = $2',
      [id, channelId],
    );
    if (!existing) throw new NotFoundException('Tax rate not found');
    if (dto.categoryId !== undefined) {
      const category = await this.db.queryOne('SELECT id FROM tax_category WHERE id = $1', [dto.categoryId]);
      if (!category) throw new NotFoundException('Tax category not found');
    }
    const sets: string[] = [];
    const args: unknown[] = [];
    const assign = (column: string, value: unknown) => {
      args.push(value);
      sets.push(`${column} = $${args.length}`);
    };
    if (dto.name !== undefined) assign('name', dto.name.trim());
    if (dto.categoryId !== undefined) assign('category_id', dto.categoryId);
    if (dto.zone !== undefined) assign('zone', dto.zone);
    if (dto.rate !== undefined) assign('rate', dto.rate);
    if (dto.enabled !== undefined) assign('enabled', dto.enabled);
    if (sets.length > 0) {
      args.push(id);
      await this.db.query(`UPDATE tax_rate SET ${sets.join(', ')} WHERE id = $${args.length}`, args);
    }
    return this.rate(id);
  }

  private async rate(id: number) {
    const row = await this.db.queryOne<Record<string, unknown>>(
      `SELECT r.*, c.name AS category_name FROM tax_rate r
       JOIN tax_category c ON c.id = r.category_id WHERE r.id = $1`,
      [id],
    );
    if (!row) throw new NotFoundException('Tax rate not found');
    return this.mapRate(row);
  }

  async removeRate(id: number) {
    const channelId = await this.channels.activeId();
    const rows = await this.db.query(
      'DELETE FROM tax_rate WHERE id = $1 AND channel_id = $2 RETURNING id',
      [id, channelId],
    );
    if (rows.length === 0) throw new NotFoundException('Tax rate not found');
    return { ok: true };
  }
}
