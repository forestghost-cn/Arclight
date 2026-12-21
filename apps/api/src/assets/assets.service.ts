import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { IsInt, IsNotEmpty, IsOptional, IsString, Min } from 'class-validator';
import { DbService } from '../db/db.service';
import { escapeLike, iso, num, pagination, searchTerm } from '../common/http';

export class CreateAssetDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsString()
  @IsNotEmpty()
  sourceUrl!: string;

  @IsOptional()
  @IsString()
  mimeType?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  width?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  height?: number;
}

export class UpdateAssetDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @IsOptional()
  @IsString()
  sourceUrl?: string;
}

@Injectable()
export class AssetsService {
  constructor(private readonly db: DbService) {}

  async list(raw: Record<string, unknown>) {
    const { page, pageSize, offset } = pagination(raw);
    const search = searchTerm(raw.search);
    const where: string[] = [];
    const args: unknown[] = [];
    if (search) {
      args.push(`%${escapeLike(search)}%`);
      where.push(`(a.name ILIKE $${args.length} OR a.source_url ILIKE $${args.length})`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT a.*, (SELECT COUNT(*)::int FROM product p WHERE p.featured_asset = a.source_url) AS usage_count
       FROM asset a ${whereSql}
       ORDER BY a.created_at DESC, a.id DESC
       LIMIT $${args.length + 1} OFFSET $${args.length + 2}`,
      [...args, pageSize, offset],
    );
    const totalRow = await this.db.queryOne<{ total: number }>(
      `SELECT COUNT(*)::int AS total FROM asset a ${whereSql}`,
      args,
    );
    const total = num(totalRow?.total);

    return {
      items: rows.map((row) => ({
        id: num(row.id),
        name: row.name,
        sourceUrl: row.source_url,
        previewUrl: row.preview_url ?? row.source_url,
        mimeType: row.mime_type,
        width: row.width ? num(row.width) : null,
        height: row.height ? num(row.height) : null,
        fileSize: row.file_size ? num(row.file_size) : null,
        usageCount: num(row.usage_count),
        createdAt: iso(row.created_at),
      })),
      total,
      page,
      pageSize,
      pageCount: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async create(dto: CreateAssetDto) {
    const row = await this.db.queryOne<{ id: number }>(
      `INSERT INTO asset (name, source_url, preview_url, mime_type, width, height)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [
        dto.name,
        dto.sourceUrl,
        dto.sourceUrl,
        dto.mimeType || 'image/jpeg',
        dto.width ?? null,
        dto.height ?? null,
      ],
    );
    return { id: num(row?.id) };
  }

  async update(id: number, dto: UpdateAssetDto) {
    const existing = await this.db.queryOne('SELECT id FROM asset WHERE id = $1', [id]);
    if (!existing) throw new NotFoundException('Asset not found');
    const sets: string[] = [];
    const args: unknown[] = [];
    const assign = (column: string, value: unknown) => {
      args.push(value);
      sets.push(`${column} = $${args.length}`);
    };
    if (dto.name !== undefined) assign('name', dto.name);
    if (dto.sourceUrl !== undefined) {
      assign('source_url', dto.sourceUrl);
      assign('preview_url', dto.sourceUrl);
    }
    if (sets.length > 0) {
      args.push(id);
      await this.db.query(`UPDATE asset SET ${sets.join(', ')} WHERE id = $${args.length}`, args);
    }
    return { ok: true };
  }

  async remove(id: number) {
    const usage = await this.db.queryOne<{ count: number }>(
      `SELECT COUNT(*)::int AS count FROM product p
       JOIN asset a ON a.id = $1 WHERE p.featured_asset = a.source_url`,
      [id],
    );
    if (num(usage?.count) > 0) {
      throw new ConflictException('This asset is used as a product image. Detach it first.');
    }
    const rows = await this.db.query('DELETE FROM asset WHERE id = $1 RETURNING id', [id]);
    if (rows.length === 0) throw new NotFoundException('Asset not found');
    return { ok: true };
  }
}
