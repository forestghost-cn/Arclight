import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { CacheService } from '../infra/cache.service';
import { ChannelsService } from '../channels/channels.service';
import { iso, num, slugify } from '../common/http';
import { CreateFacetDto, UpdateFacetDto } from './facets.dto';

@Injectable()
export class FacetsService {
  constructor(
    private readonly db: DbService,
    private readonly cache: CacheService,
    private readonly channels: ChannelsService,
  ) {}

  private normalizeLanguage(value: string): string {
    const language = String(value ?? '').trim().toLowerCase();
    if (!/^[a-z]{2}(-[a-z]{2})?$/.test(language)) {
      throw new BadRequestException('A language must be a code such as "de" or "pt-br"');
    }
    return language;
  }

  async list(raw: Record<string, unknown> = {}) {
    const channel = await this.channels.active();
    const requested = String(raw.language ?? '').trim().toLowerCase();
    const language = /^[a-z]{2}(-[a-z]{2})?$/.test(requested) ? requested : channel.defaultLanguage;
    const localized = language !== channel.defaultLanguage;
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT f.id, ${localized ? 'COALESCE(ft.name, f.name)' : 'f.name'} AS name,
              f.code, ${localized ? 'COALESCE(ft.description, f.description)' : 'f.description'} AS description,
              f.created_at,
              ${localized ? 'COALESCE(ft.slug, f.code)' : 'f.code'} AS localized_slug,
              (SELECT COUNT(*)::int FROM facet_value v WHERE v.facet_id = f.id) AS value_count,
              (SELECT COUNT(DISTINCT pfv.product_id)::int FROM product_facet_value pfv
                JOIN facet_value v ON v.id = pfv.facet_value_id WHERE v.facet_id = f.id) AS product_count
       FROM facet f
       ${localized ? `LEFT JOIN facet_translation ft ON ft.facet_id = f.id AND ft.language = $1` : ''}
       ORDER BY ${localized ? 'COALESCE(ft.name, f.name)' : 'f.name'} ASC`,
      localized ? [language] : [],
    );
    const translations = await this.db.query<Record<string, unknown>>(
      `SELECT facet_id, language, name, description, slug
       FROM facet_translation ORDER BY language ASC`,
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
      language,
      items: rows.map((row) => ({
        id: num(row.id),
        name: row.name,
        code: row.code,
        slug: row.localized_slug ?? row.code,
        description: row.description ?? '',
        language,
        translations: translations
          .filter((translation) => num(translation.facet_id) === num(row.id))
          .map((translation) => ({
            language: translation.language,
            name: translation.name,
            description: translation.description ?? '',
            slug: translation.slug ?? '',
          })),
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

  async saveTranslation(
    id: number,
    language: string,
    dto: { name: string; description?: string; slug?: string },
  ) {
    const lang = this.normalizeLanguage(language);
    const existing = await this.db.queryOne('SELECT id FROM facet WHERE id = $1', [id]);
    if (!existing) throw new NotFoundException('Facet not found');
    const name = String(dto.name ?? '').trim();
    if (!name) throw new BadRequestException('A translated name is required');
    const slug = dto.slug?.trim() ? slugify(dto.slug) : null;
    if (slug) {
      const duplicate = await this.db.queryOne(
        `SELECT facet_id FROM facet_translation
         WHERE language = $1 AND lower(slug) = lower($2) AND facet_id <> $3`,
        [lang, slug, id],
      );
      if (duplicate) throw new ConflictException(`The slug "${slug}" is already used in "${lang}"`);
    }
    await this.db.query(
      `INSERT INTO facet_translation (facet_id, language, name, description, slug)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (facet_id, language) DO UPDATE SET
         name = EXCLUDED.name, description = EXCLUDED.description, slug = EXCLUDED.slug,
         updated_at = now()`,
      [id, lang, name, dto.description ?? '', slug],
    );
    await this.cache.bump('catalog');
    return { language: lang, name, description: dto.description ?? '', slug: slug ?? '' };
  }

  async removeTranslation(id: number, language: string) {
    const lang = this.normalizeLanguage(language);
    const existing = await this.db.queryOne('SELECT id FROM facet WHERE id = $1', [id]);
    if (!existing) throw new NotFoundException('Facet not found');
    await this.db.query('DELETE FROM facet_translation WHERE facet_id = $1 AND language = $2', [
      id,
      lang,
    ]);
    await this.cache.bump('catalog');
    return { ok: true };
  }

  async remove(id: number) {
    const rows = await this.db.query('DELETE FROM facet WHERE id = $1 RETURNING id', [id]);
    if (rows.length === 0) throw new NotFoundException('Facet not found');
    await this.cache.bump('catalog');
    return { ok: true };
  }
}
