import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { CacheService } from '../infra/cache.service';
import { iso, num, slugify } from '../common/http';
import { CreateFacetDto, UpdateFacetDto } from './facets.dto';

@Injectable()
export class FacetsService {
  constructor(
    private readonly db: DbService,
    private readonly cache: CacheService,
  ) {}

  async list() {
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT f.id, f.name, f.code, f.description, f.created_at,
              (SELECT COUNT(*)::int FROM facet_value v WHERE v.facet_id = f.id) AS value_count,
              (SELECT COUNT(DISTINCT pfv.product_id)::int FROM product_facet_value pfv
                JOIN facet_value v ON v.id = pfv.facet_value_id WHERE v.facet_id = f.id) AS product_count
       FROM facet f ORDER BY f.name ASC`,
    );
    const values = await this.db.query<Record<string, unknown>>(
      `SELECT v.id, v.facet_id, v.name, v.code,
              COUNT(pfv.product_id)::int AS product_count
       FROM facet_value v
       LEFT JOIN product_facet_value pfv ON pfv.facet_value_id = v.id
       GROUP BY v.id ORDER BY v.name ASC`,
    );
    const grouped = new Map<number, Array<Record<string, unknown>>>();
    for (const value of values) {
      const facetId = num(value.facet_id);
      const list = grouped.get(facetId) ?? [];
      list.push({
        id: num(value.id),
        name: value.name,
        code: value.code,
        productCount: num(value.product_count),
      });
      grouped.set(facetId, list);
    }
    return {
      items: rows.map((row) => ({
        id: num(row.id),
        name: row.name,
        code: row.code,
        description: row.description ?? '',
        valueCount: num(row.value_count),
        productCount: num(row.product_count),
        values: grouped.get(num(row.id)) ?? [],
        createdAt: iso(row.created_at),
      })),
    };
  }

  async create(dto: CreateFacetDto) {
    const code = slugify(dto.code || dto.name);
    const duplicate = await this.db.queryOne('SELECT id FROM facet WHERE code = $1', [code]);
    if (duplicate) throw new ConflictException(`The facet code "${code}" is already in use`);
    const row = await this.db.queryOne<{ id: number }>(
      'INSERT INTO facet (name, code, description) VALUES ($1, $2, $3) RETURNING id',
      [dto.name, code, dto.description ?? ''],
    );
    const facetId = num(row?.id);
    await this.replaceValues(facetId, code, dto.values ?? []);
    await this.cache.bump('catalog');
    const facets = await this.list();
    return facets.items.find((facet) => facet.id === facetId);
  }

  async update(id: number, dto: UpdateFacetDto) {
    const existing = await this.db.queryOne<{ code: string }>(
      'SELECT code FROM facet WHERE id = $1',
      [id],
    );
    if (!existing) throw new NotFoundException('Facet not found');

    const sets: string[] = [];
    const args: unknown[] = [];
    const assign = (column: string, value: unknown) => {
      args.push(value);
      sets.push(`${column} = $${args.length}`);
    };
    if (dto.name !== undefined) assign('name', dto.name);
    let code = existing.code;
    if (dto.code !== undefined) {
      code = slugify(dto.code);
      const duplicate = await this.db.queryOne('SELECT id FROM facet WHERE code = $1 AND id <> $2', [
        code,
        id,
      ]);
      if (duplicate) throw new ConflictException(`The facet code "${code}" is already in use`);
      assign('code', code);
    }
    if (dto.description !== undefined) assign('description', dto.description);
    if (sets.length > 0) {
      args.push(id);
      await this.db.query(`UPDATE facet SET ${sets.join(', ')} WHERE id = $${args.length}`, args);
    }
    if (dto.values) {
      await this.replaceValues(id, code, dto.values);
    }
    await this.cache.bump('catalog');
    const facets = await this.list();
    return facets.items.find((facet) => facet.id === id);
  }

  private async replaceValues(
    facetId: number,
    facetCode: string,
    values: Array<{ id?: number; name: string; code?: string }>,
  ): Promise<void> {
    const current = await this.db.query<{ id: number }>(
      'SELECT id FROM facet_value WHERE facet_id = $1',
      [facetId],
    );
    const currentIds = new Set(current.map((row) => num(row.id)));
    const keptIds: number[] = [];

    for (const value of values) {
      if (!value.name.trim()) throw new BadRequestException('Facet values need a name');
      const valueCode = slugify(value.code || value.name) || `${facetCode}-value`;
      if (value.id) {
        if (!currentIds.has(value.id)) {
          throw new BadRequestException(`Value ${value.id} does not belong to this facet`);
        }
        try {
          await this.db.query('UPDATE facet_value SET name = $1, code = $2 WHERE id = $3', [
            value.name.trim(),
            valueCode,
            value.id,
          ]);
        } catch {
          throw new ConflictException(`The value code "${valueCode}" is already in use`);
        }
        keptIds.push(value.id);
      } else {
        try {
          const row = await this.db.queryOne<{ id: number }>(
            'INSERT INTO facet_value (facet_id, name, code) VALUES ($1, $2, $3) RETURNING id',
            [facetId, value.name.trim(), valueCode],
          );
          keptIds.push(num(row?.id));
        } catch {
          throw new ConflictException(`The value code "${valueCode}" is already in use`);
        }
      }
    }

    if (keptIds.length === 0) {
      await this.db.query('DELETE FROM facet_value WHERE facet_id = $1', [facetId]);
    } else {
      await this.db.query(
        'DELETE FROM facet_value WHERE facet_id = $1 AND NOT (id = ANY($2))',
        [facetId, keptIds],
      );
    }
  }

  async remove(id: number) {
    const rows = await this.db.query('DELETE FROM facet WHERE id = $1 RETURNING id', [id]);
    if (rows.length === 0) throw new NotFoundException('Facet not found');
    await this.cache.bump('catalog');
    return { ok: true };
  }
}
