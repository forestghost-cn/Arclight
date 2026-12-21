import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DbService } from '../db/db.service';
import { CacheService } from '../infra/cache.service';
import { QueueService } from '../infra/queue.service';
import { escapeLike, iso, num, pagination, slugify, searchTerm } from '../common/http';
import {
  CreateCollectionDto,
  CreateProductDto,
  UpdateCollectionDto,
  UpdateProductDto,
} from './catalog.dto';

const SORT_OPTIONS: Record<string, string> = {
  newest: 'p.created_at DESC',
  oldest: 'p.created_at ASC',
  name: 'p.name ASC',
  name_desc: 'p.name DESC',
  price_asc: 'min_price ASC',
  price_desc: 'min_price DESC',
  stock_asc: 'stock ASC',
  stock_desc: 'stock DESC',
};

@Injectable()
export class CatalogService {
  constructor(
    private readonly db: DbService,
    private readonly cache: CacheService,
    private readonly queue: QueueService,
  ) {}

  private async invalidate(): Promise<void> {
    await Promise.all([this.cache.bump('catalog'), this.cache.bump('dashboard')]);
  }

  async listProducts(raw: Record<string, unknown>) {
    const { page, pageSize, offset } = pagination(raw);
    const search = searchTerm(raw.search);
    const collectionId = raw.collectionId ? Number(raw.collectionId) : null;
    const enabled =
      raw.enabled === 'true' ? true : raw.enabled === 'false' ? false : null;
    const sort = SORT_OPTIONS[String(raw.sort ?? 'newest')] ? String(raw.sort ?? 'newest') : 'newest';

    const key = `va:catalog:products:${await this.cache.version('catalog')}:${JSON.stringify({
      search,
      collectionId,
      enabled,
      sort,
      page,
      pageSize,
    })}`;
    const cached = await this.cache.get<unknown>(key);
    if (cached) return cached;

    const where: string[] = [];
    const args: unknown[] = [];
    if (search) {
      args.push(`%${escapeLike(search)}%`);
      where.push(
        `(p.name ILIKE $${args.length} OR p.slug ILIKE $${args.length} OR EXISTS (
           SELECT 1 FROM product_variant sv WHERE sv.product_id = p.id AND sv.sku ILIKE $${args.length}
         ))`,
      );
    }
    if (collectionId) {
      args.push(collectionId);
      where.push(`p.collection_id = $${args.length}`);
    }
    if (enabled !== null) {
      args.push(enabled);
      where.push(`p.enabled = $${args.length}`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const totalRow = await this.db.queryOne<{ total: number }>(
      `SELECT COUNT(*)::int AS total FROM product p ${whereSql}`,
      args,
    );

    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT p.id, p.name, p.slug, p.description, p.enabled, p.featured_asset,
              p.collection_id, p.created_at, p.updated_at, c.name AS collection_name,
              COUNT(v.id)::int AS variant_count,
              COALESCE(MIN(v.price_cents), 0)::int AS min_price,
              COALESCE(MAX(v.price_cents), 0)::int AS max_price,
              COALESCE(SUM(v.stock_on_hand), 0)::int AS stock
       FROM product p
       LEFT JOIN collection c ON c.id = p.collection_id
       LEFT JOIN product_variant v ON v.product_id = p.id
       ${whereSql}
       GROUP BY p.id, c.name
       ORDER BY ${SORT_OPTIONS[sort]}
       LIMIT $${args.length + 1} OFFSET $${args.length + 2}`,
      [...args, pageSize, offset],
    );

    const total = num(totalRow?.total);
    const payload = {
      items: rows.map((row) => ({
        id: num(row.id),
        name: row.name,
        slug: row.slug,
        description: row.description,
        enabled: row.enabled,
        featuredAsset: row.featured_asset,
        collectionId: row.collection_id ? num(row.collection_id) : null,
        collectionName: row.collection_name,
        variantCount: num(row.variant_count),
        minPrice: num(row.min_price),
        maxPrice: num(row.max_price),
        stock: num(row.stock),
        createdAt: iso(row.created_at),
        updatedAt: iso(row.updated_at),
      })),
      total,
      page,
      pageSize,
      pageCount: Math.max(1, Math.ceil(total / pageSize)),
    };
    await this.cache.set(key, payload, 20);
    return payload;
  }

  async getProduct(id: number) {
    const row = await this.db.queryOne<Record<string, unknown>>(
      `SELECT p.*, c.name AS collection_name FROM product p
       LEFT JOIN collection c ON c.id = p.collection_id WHERE p.id = $1`,
      [id],
    );
    if (!row) throw new NotFoundException('Product not found');
    const variants = await this.db.query<Record<string, unknown>>(
      `SELECT * FROM product_variant WHERE product_id = $1 ORDER BY id ASC`,
      [id],
    );
    const facetValues = await this.db.query<Record<string, unknown>>(
      `SELECT fv.id, fv.name, fv.code, f.id AS facet_id, f.name AS facet_name, f.code AS facet_code
       FROM product_facet_value pfv
       JOIN facet_value fv ON fv.id = pfv.facet_value_id
       JOIN facet f ON f.id = fv.facet_id
       WHERE pfv.product_id = $1
       ORDER BY f.name ASC, fv.name ASC`,
      [id],
    );
    return {
      id: num(row.id),
      name: row.name,
      slug: row.slug,
      description: row.description ?? '',
      enabled: row.enabled,
      featuredAsset: row.featured_asset,
      collectionId: row.collection_id ? num(row.collection_id) : null,
      collectionName: row.collection_name ?? null,
      createdAt: iso(row.created_at),
      updatedAt: iso(row.updated_at),
      variants: variants.map((variant) => ({
        id: num(variant.id),
        sku: variant.sku,
        name: variant.name,
        priceCents: num(variant.price_cents),
        stockOnHand: num(variant.stock_on_hand),
        enabled: variant.enabled,
      })),
      facetValues: facetValues.map((value) => ({
        id: num(value.id),
        name: value.name,
        code: value.code,
        facetId: num(value.facet_id),
        facetName: value.facet_name,
        facetCode: value.facet_code,
      })),
      facetValueIds: facetValues.map((value) => num(value.id)),
    };
  }

  async createProduct(dto: CreateProductDto) {
    const slug = slugify(dto.slug || dto.name);
    if (!slug) throw new BadRequestException('Product name must contain letters or numbers');
    const existing = await this.db.queryOne('SELECT id FROM product WHERE slug = $1', [slug]);
    if (existing) throw new ConflictException(`The slug "${slug}" is already in use`);

    let productId: number;
    try {
      productId = await this.db.transaction(async (query) => {
        const row = await query(
          `INSERT INTO product (name, slug, description, enabled, featured_asset, collection_id)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
          [
            dto.name,
            slug,
            dto.description ?? '',
            dto.enabled ?? true,
            dto.featuredAsset ?? null,
            dto.collectionId ?? null,
          ],
        );
        const id = num(row[0]?.id);
        for (const variant of dto.variants) {
          await query(
            `INSERT INTO product_variant (product_id, sku, name, price_cents, stock_on_hand, enabled)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [
              id,
              variant.sku.trim().toUpperCase(),
              variant.name,
              variant.priceCents,
              variant.stockOnHand,
              variant.enabled ?? true,
            ],
          );
        }
        return id;
      });
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === '23505') {
        throw new ConflictException(
          'A variant could not be created. Check that every SKU is unique.',
        );
      }
      if (code === '23503') {
        throw new BadRequestException('The selected collection no longer exists');
      }
      throw error;
    }

    await this.invalidate();
    await this.queue.enqueue('catalog.reindex', { productId });
    return this.getProduct(productId);
  }

  async updateProduct(id: number, dto: UpdateProductDto) {
    const existing = await this.db.queryOne<Record<string, unknown>>(
      'SELECT * FROM product WHERE id = $1',
      [id],
    );
    if (!existing) throw new NotFoundException('Product not found');

    const sets: string[] = [];
    const args: unknown[] = [];
    const assign = (column: string, value: unknown) => {
      args.push(value);
      sets.push(`${column} = $${args.length}`);
    };

    if (dto.name !== undefined) assign('name', dto.name);
    if (dto.slug !== undefined) {
      const slug = slugify(dto.slug);
      const duplicate = await this.db.queryOne(
        'SELECT id FROM product WHERE slug = $1 AND id <> $2',
        [slug, id],
      );
      if (duplicate) throw new ConflictException(`The slug "${slug}" is already in use`);
      assign('slug', slug);
    }
    if (dto.description !== undefined) assign('description', dto.description);
    if (dto.enabled !== undefined) assign('enabled', dto.enabled);
    if (dto.featuredAsset !== undefined) assign('featured_asset', dto.featuredAsset);
    if (dto.collectionId !== undefined) assign('collection_id', dto.collectionId);

    if (sets.length > 0) {
      args.push(id);
      await this.db.query(
        `UPDATE product SET ${sets.join(', ')}, updated_at = now() WHERE id = $${args.length}`,
        args,
      );
    }

    if (dto.variants) {
      const current = await this.db.query<{ id: number }>(
        'SELECT id FROM product_variant WHERE product_id = $1',
        [id],
      );
      const currentIds = new Set(current.map((row) => num(row.id)));
      for (const variant of dto.variants) {
        if (variant.id) {
          if (!currentIds.has(variant.id)) {
            throw new BadRequestException(`Variant ${variant.id} does not belong to this product`);
          }
          try {
            await this.db.query(
              `UPDATE product_variant SET sku = $1, name = $2, price_cents = $3,
                 stock_on_hand = $4, enabled = $5 WHERE id = $6 AND product_id = $7`,
              [
                variant.sku.trim().toUpperCase(),
                variant.name,
                variant.priceCents,
                variant.stockOnHand,
                variant.enabled ?? true,
                variant.id,
                id,
              ],
            );
          } catch {
            throw new ConflictException(`SKU "${variant.sku}" is already used by another variant`);
          }
        } else {
          try {
            await this.db.query(
              `INSERT INTO product_variant (product_id, sku, name, price_cents, stock_on_hand, enabled)
               VALUES ($1, $2, $3, $4, $5, $6)`,
              [
                id,
                variant.sku.trim().toUpperCase(),
                variant.name,
                variant.priceCents,
                variant.stockOnHand,
                variant.enabled ?? true,
              ],
            );
          } catch {
            throw new ConflictException(`SKU "${variant.sku}" is already used by another variant`);
          }
        }
      }
      const keepIds = dto.variants.filter((variant) => variant.id).map((variant) => variant.id);
      if (keepIds.length === 0) {
        await this.db.query('DELETE FROM product_variant WHERE product_id = $1', [id]);
      } else {
        await this.db.query(
          'DELETE FROM product_variant WHERE product_id = $1 AND NOT (id = ANY($2))',
          [id, keepIds],
        );
      }
    }

    if (dto.facetValueIds) {
      await this.db.query('DELETE FROM product_facet_value WHERE product_id = $1', [id]);
      for (const valueId of dto.facetValueIds) {
        await this.db.query(
          `INSERT INTO product_facet_value (product_id, facet_value_id) VALUES ($1, $2)
           ON CONFLICT DO NOTHING`,
          [id, valueId],
        );
      }
    }

    await this.invalidate();
    await this.queue.enqueue('catalog.reindex', { productId: id });
    return this.getProduct(id);
  }

  async deleteProduct(id: number) {
    const rows = await this.db.query('DELETE FROM product WHERE id = $1 RETURNING id', [id]);
    if (rows.length === 0) throw new NotFoundException('Product not found');
    await this.invalidate();
    return { ok: true };
  }

  async bulkUpdate(ids: number[], enabled: boolean) {
    if (ids.length === 0) return { updated: 0 };
    await this.db.query(
      'UPDATE product SET enabled = $1, updated_at = now() WHERE id = ANY($2)',
      [enabled, ids],
    );
    await this.invalidate();
    return { updated: ids.length };
  }

  async bulkDelete(ids: number[]) {
    if (ids.length === 0) return { deleted: 0 };
    await this.db.query('DELETE FROM product WHERE id = ANY($1)', [ids]);
    await this.invalidate();
    return { deleted: ids.length };
  }

  async listCollections() {
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT c.*, COUNT(p.id)::int AS product_count
       FROM collection c LEFT JOIN product p ON p.collection_id = c.id
       GROUP BY c.id ORDER BY c.name ASC`,
    );
    return {
      items: rows.map((row) => ({
        id: num(row.id),
        name: row.name,
        slug: row.slug,
        description: row.description ?? '',
        productCount: num(row.product_count),
      })),
    };
  }

  async createCollection(dto: CreateCollectionDto) {
    const slug = slugify(dto.slug || dto.name);
    const existing = await this.db.queryOne('SELECT id FROM collection WHERE slug = $1', [slug]);
    if (existing) throw new ConflictException(`The slug "${slug}" is already in use`);
    const row = await this.db.queryOne<{ id: number }>(
      'INSERT INTO collection (name, slug, description) VALUES ($1, $2, $3) RETURNING id',
      [dto.name, slug, dto.description ?? ''],
    );
    await this.invalidate();
    return { id: num(row?.id), name: dto.name, slug, description: dto.description ?? '', productCount: 0 };
  }

  async updateCollection(id: number, dto: UpdateCollectionDto) {
    const existing = await this.db.queryOne('SELECT id FROM collection WHERE id = $1', [id]);
    if (!existing) throw new NotFoundException('Collection not found');
    const sets: string[] = [];
    const args: unknown[] = [];
    const assign = (column: string, value: unknown) => {
      args.push(value);
      sets.push(`${column} = $${args.length}`);
    };
    if (dto.name !== undefined) assign('name', dto.name);
    if (dto.slug !== undefined) assign('slug', slugify(dto.slug));
    if (dto.description !== undefined) assign('description', dto.description);
    if (sets.length > 0) {
      args.push(id);
      await this.db.query(`UPDATE collection SET ${sets.join(', ')} WHERE id = $${args.length}`, args);
    }
    await this.invalidate();
    const collections = await this.listCollections();
    return collections.items.find((item) => item.id === id);
  }

  async deleteCollection(id: number) {
    const rows = await this.db.query('DELETE FROM collection WHERE id = $1 RETURNING id', [id]);
    if (rows.length === 0) throw new NotFoundException('Collection not found');
    await this.invalidate();
    return { ok: true };
  }
}
