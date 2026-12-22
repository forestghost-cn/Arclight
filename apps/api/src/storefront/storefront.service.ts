import { Injectable, NotFoundException } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { CacheService } from '../infra/cache.service';
import { ChannelsService, type ChannelContext } from '../channels/channels.service';
import { CustomFieldsService } from '../custom-fields/custom-fields.service';
import { config } from '../config';
import { escapeLike, iso, num, searchTerm } from '../common/http';

const STOREFRONT_SORTS: Record<string, string> = {
  newest: 'p.created_at DESC',
  name: 'name ASC',
  price_asc: 'min_price ASC',
  price_desc: 'min_price DESC',
};

/** Storefront paging allows a single item per page, unlike the admin tables. */
function storefrontPage(raw: Record<string, unknown>): {
  page: number;
  pageSize: number;
  offset: number;
} {
  const page = Math.min(1000, Math.max(1, Math.floor(num(raw.page, 1))));
  const pageSize = Math.min(100, Math.max(1, Math.floor(num(raw.pageSize, 20))));
  return { page, pageSize, offset: (page - 1) * pageSize };
}

export interface StorefrontResult<T> {
  /** `HIT` when the payload came from the storefront cache. */
  cache: 'HIT' | 'MISS';
  value: T;
}

/**
 * Read-only, channel-scoped projection of the catalogue. Every query selects an
 * explicit list of public columns, so admin-only data (cost, stock counts,
 * internal notes) can never leak through these endpoints.
 */
@Injectable()
export class StorefrontService {
  constructor(
    private readonly db: DbService,
    private readonly cache: CacheService,
    private readonly channels: ChannelsService,
    private readonly customFields: CustomFieldsService,
  ) {}

  /** Public endpoints only know `en` and `zh` and fall back to the channel default. */
  private async languageFor(raw: Record<string, unknown>): Promise<{
    channel: ChannelContext;
    language: string;
    localized: boolean;
  }> {
    const channel = await this.channels.active();
    const requested = String(raw.language ?? '').trim().toLowerCase();
    const language =
      requested === 'en' || requested === 'zh' ? requested : channel.defaultLanguage;
    return { channel, language, localized: language !== channel.defaultLanguage };
  }

  private async cached<T>(scope: string, produce: () => Promise<T>): Promise<StorefrontResult<T>> {
    const version = await this.cache.version('catalog');
    const key = `va:storefront:${version}:${scope}`;
    const cached = await this.cache.get<T>(key);
    if (cached !== null) return { cache: 'HIT', value: cached };
    const value = await produce();
    await this.cache.set(key, value, config.storefront.cacheTtlSeconds);
    return { cache: 'MISS', value };
  }

  private stockStatus(stock: number): 'in-stock' | 'out-of-stock' {
    return stock > 0 ? 'in-stock' : 'out-of-stock';
  }

  async listProducts(raw: Record<string, unknown>): Promise<StorefrontResult<unknown>> {
    const { channel, language, localized } = await this.languageFor(raw);
    const { page, pageSize, offset } = storefrontPage(raw);
    const search = searchTerm(raw.search);
    const collectionSlug = searchTerm(raw.collection, 80).toLowerCase();
    const facetValueIds = String(raw.facetValueIds ?? '')
      .split(',')
      .map((value) => Number(value.trim()))
      .filter((value) => Number.isInteger(value) && value > 0);
    const sort = STOREFRONT_SORTS[String(raw.sort ?? 'newest')]
      ? String(raw.sort ?? 'newest')
      : 'newest';
    const scope = `${channel.code}:${language}:products:${JSON.stringify({
      search,
      collectionSlug,
      facetValueIds,
      sort,
      page,
      pageSize,
    })}`;

    return this.cached(scope, async () => {
      const where: string[] = ['p.channel_id = $1', 'p.enabled = true'];
      const args: unknown[] = [channel.id];
      if (search) {
        args.push(`%${escapeLike(search)}%`);
        where.push(
          `(p.name ILIKE $${args.length} OR p.slug ILIKE $${args.length}${
            localized ? ` OR pt.name ILIKE $${args.length} OR pt.slug ILIKE $${args.length}` : ''
          } OR EXISTS (
             SELECT 1 FROM product_variant sv
             WHERE sv.product_id = p.id AND sv.sku ILIKE $${args.length}
           ))`,
        );
      }
      if (collectionSlug) {
        args.push(collectionSlug);
        where.push(
          `(p.collection_id IN (SELECT id FROM collection WHERE lower(slug) = $${args.length})
            OR EXISTS (
              SELECT 1 FROM product_collection pc
              JOIN collection c ON c.id = pc.collection_id
              WHERE pc.product_id = p.id AND lower(c.slug) = $${args.length}
            ))`,
        );
      }
      if (facetValueIds.length > 0) {
        args.push(facetValueIds);
        where.push(
          `EXISTS (
             SELECT 1 FROM product_facet_value pfv
             WHERE pfv.product_id = p.id AND pfv.facet_value_id = ANY($${args.length})
           )`,
        );
      }
      const whereSql = `WHERE ${where.join(' AND ')}`;
      let translationJoin = '';
      if (localized) {
        args.push(language);
        translationJoin = `LEFT JOIN product_translation pt ON pt.product_id = p.id AND pt.language = $${args.length}`;
      }
      const nameExpr = localized ? 'COALESCE(pt.name, p.name)' : 'p.name';
      const slugExpr = localized ? 'COALESCE(pt.slug, p.slug)' : 'p.slug';
      const descriptionExpr = localized
        ? 'COALESCE(pt.description, p.description)'
        : 'p.description';

      const totalRow = await this.db.queryOne<{ total: number }>(
        `SELECT COUNT(DISTINCT p.id)::int AS total
         FROM product p ${translationJoin} ${whereSql}`,
        args,
      );
      const rows = await this.db.query<Record<string, unknown>>(
        `SELECT p.id, ${nameExpr} AS name, ${slugExpr} AS slug,
                ${descriptionExpr} AS description, p.featured_asset, p.created_at,
                COUNT(v.id)::int AS variant_count,
                COALESCE(MIN(v.price_cents), 0)::int AS min_price,
                COALESCE(MAX(v.price_cents), 0)::int AS max_price,
                COALESCE(SUM(v.stock_on_hand), 0)::int AS stock
         FROM product p
         LEFT JOIN product_variant v ON v.product_id = p.id AND v.enabled = true
         ${translationJoin}
         ${whereSql}
         GROUP BY p.id${localized ? ', pt.name, pt.slug, pt.description' : ''}
         ORDER BY ${STOREFRONT_SORTS[sort]}
         LIMIT $${args.length + 1} OFFSET $${args.length + 2}`,
        [...args, pageSize, offset],
      );

      const ids = rows.map((row) => num(row.id));
      const memberships = ids.length
        ? await this.db.query<{ product_id: number; id: number; name: string; slug: string }>(
            `SELECT pc.product_id, c.id, c.name, c.slug
             FROM product_collection pc JOIN collection c ON c.id = pc.collection_id
             WHERE pc.product_id = ANY($1)
             ORDER BY c.name ASC`,
            [ids],
          )
        : [];
      const collectionsByProduct = new Map<number, Array<{ id: number; name: string; slug: string }>>();
      for (const row of memberships) {
        const productId = num(row.product_id);
        const list = collectionsByProduct.get(productId) ?? [];
        list.push({ id: num(row.id), name: String(row.name), slug: String(row.slug) });
        collectionsByProduct.set(productId, list);
      }

      const total = num(totalRow?.total);
      return {
        items: rows.map((row) => {
          const stock = num(row.stock);
          return {
            id: num(row.id),
            name: row.name,
            slug: row.slug,
            description: row.description ?? '',
            featuredAsset: row.featured_asset,
            variantCount: num(row.variant_count),
            priceRange: {
              minCents: num(row.min_price),
              maxCents: num(row.max_price),
              currency: channel.currency,
            },
            available: stock > 0,
            stockStatus: this.stockStatus(stock),
            collections: collectionsByProduct.get(num(row.id)) ?? [],
            createdAt: iso(row.created_at),
          };
        }),
        total,
        page,
        pageSize,
        pageCount: Math.max(1, Math.ceil(total / pageSize)),
        language,
        channel: { code: channel.code, currency: channel.currency },
      };
    });
  }

  async getProduct(slug: string, raw: Record<string, unknown>): Promise<StorefrontResult<unknown>> {
    const { channel, language, localized } = await this.languageFor(raw);
    const normalized = String(slug ?? '').trim().toLowerCase();
    const scope = `${channel.code}:${language}:product:${normalized}`;

    return this.cached(scope, async () => {
      const translationJoin = localized
        ? 'LEFT JOIN product_translation pt ON pt.product_id = p.id AND pt.language = $3'
        : '';
      const row = await this.db.queryOne<Record<string, unknown>>(
        `SELECT p.id, p.featured_asset, p.created_at, p.updated_at,
                ${localized ? 'COALESCE(pt.name, p.name)' : 'p.name'} AS name,
                ${localized ? 'COALESCE(pt.slug, p.slug)' : 'p.slug'} AS slug,
                ${localized ? 'COALESCE(pt.description, p.description)' : 'p.description'} AS description
         FROM product p
         ${translationJoin}
         WHERE p.channel_id = $1 AND p.enabled = true
           AND (lower(p.slug) = lower($2) OR EXISTS (
             SELECT 1 FROM product_translation pt2
             WHERE pt2.product_id = p.id AND lower(pt2.slug) = lower($2)
           ))`,
        localized ? [channel.id, normalized, language] : [channel.id, normalized],
      );
      if (!row) throw new NotFoundException('Product not found');
      const productId = num(row.id);

      const [variants, facetValues, collections, legacyCollection, customFields] = await Promise.all([
        this.db.query<Record<string, unknown>>(
          `SELECT sku, name, price_cents, stock_on_hand FROM product_variant
           WHERE product_id = $1 AND enabled = true ORDER BY id ASC`,
          [productId],
        ),
        this.db.query<Record<string, unknown>>(
          `SELECT fv.id, fv.name, fv.code, f.id AS facet_id, f.name AS facet_name, f.code AS facet_code
           FROM product_facet_value pfv
           JOIN facet_value fv ON fv.id = pfv.facet_value_id
           JOIN facet f ON f.id = fv.facet_id
           WHERE pfv.product_id = $1
           ORDER BY f.name ASC, fv.name ASC`,
          [productId],
        ),
        this.db.query<Record<string, unknown>>(
          `SELECT c.id, c.name, c.slug
           FROM product_collection pc JOIN collection c ON c.id = pc.collection_id
           WHERE pc.product_id = $1 ORDER BY c.name ASC`,
          [productId],
        ),
        this.db.queryOne<{ collection_id: number | null; name: string | null; slug: string | null }>(
          `SELECT p.collection_id, c.name, c.slug FROM product p
           LEFT JOIN collection c ON c.id = p.collection_id WHERE p.id = $1`,
          [productId],
        ),
        this.customFields.valuesFor('product', productId, true),
      ]);

      const productCollections =
        collections.length > 0
          ? collections.map((item) => ({
              id: num(item.id),
              name: item.name,
              slug: item.slug,
            }))
          : legacyCollection?.collection_id
            ? [
                {
                  id: num(legacyCollection.collection_id),
                  name: legacyCollection.name,
                  slug: legacyCollection.slug,
                },
              ]
            : [];
      const prices = variants.map((variant) => num(variant.price_cents));
      const stock = variants.reduce((sum, variant) => sum + num(variant.stock_on_hand), 0);

      return {
        id: productId,
        name: row.name,
        slug: row.slug,
        description: row.description ?? '',
        language,
        featuredAsset: row.featured_asset,
        priceRange: {
          minCents: prices.length ? Math.min(...prices) : 0,
          maxCents: prices.length ? Math.max(...prices) : 0,
          currency: channel.currency,
        },
        available: stock > 0,
        stockStatus: this.stockStatus(stock),
        variants: variants.map((variant) => ({
          sku: variant.sku,
          name: variant.name,
          priceCents: num(variant.price_cents),
          available: num(variant.stock_on_hand) > 0,
          stockStatus: this.stockStatus(num(variant.stock_on_hand)),
        })),
        collections: productCollections,
        facetValues: facetValues.map((value) => ({
          id: num(value.id),
          name: value.name,
          code: value.code,
          facetId: num(value.facet_id),
          facetName: value.facet_name,
          facetCode: value.facet_code,
        })),
        customFields,
        createdAt: iso(row.created_at),
        updatedAt: iso(row.updated_at),
      };
    });
  }

  async listCollections(raw: Record<string, unknown>): Promise<StorefrontResult<unknown>> {
    const { channel, language, localized } = await this.languageFor(raw);
    const scope = `${channel.code}:${language}:collections`;

    return this.cached(scope, async () => {
      const rows = await this.db.query<Record<string, unknown>>(
        `WITH RECURSIVE tree AS (
           SELECT c.id, c.name, c.slug, c.description, c.parent_id, 0 AS depth, c.name::text AS path
           FROM collection c WHERE c.parent_id IS NULL
           UNION ALL
           SELECT c.id, c.name, c.slug, c.description, c.parent_id, t.depth + 1,
                  t.path || ' / ' || c.name
           FROM collection c JOIN tree t ON c.parent_id = t.id
         )
         SELECT t.*,
                ${localized ? 'COALESCE(ct.name, t.name)' : 'NULL'} AS localized_name,
                ${localized ? 'COALESCE(ct.slug, t.slug)' : 'NULL'} AS localized_slug,
                ${localized ? 'COALESCE(ct.description, t.description)' : 'NULL'} AS localized_description,
                (SELECT COUNT(DISTINCT p.id)::int FROM product p
                 WHERE p.channel_id = $1 AND p.enabled = true
                   AND (p.collection_id = t.id OR EXISTS (
                     SELECT 1 FROM product_collection pc
                     WHERE pc.product_id = p.id AND pc.collection_id = t.id
                   ))) AS product_count
         FROM tree t
         ${localized ? 'LEFT JOIN collection_translation ct ON ct.collection_id = t.id AND ct.language = $2' : ''}
         ORDER BY t.path ASC`,
        localized ? [channel.id, language] : [channel.id],
      );

      return {
        language,
        items: rows.map((row) => ({
          id: num(row.id),
          name: row.localized_name ?? row.name,
          slug: row.localized_slug ?? row.slug,
          description: row.localized_description ?? row.description ?? '',
          parentId: row.parent_id === null ? null : num(row.parent_id),
          depth: num(row.depth),
          path: String(row.path),
          productCount: num(row.product_count),
        })),
      };
    });
  }

  async listFacets(raw: Record<string, unknown>): Promise<StorefrontResult<unknown>> {
    const { channel, language, localized } = await this.languageFor(raw);
    const scope = `${channel.code}:${language}:facets`;

    return this.cached(scope, async () => {
      const rows = await this.db.query<Record<string, unknown>>(
        `SELECT f.id, ${localized ? 'COALESCE(ft.name, f.name)' : 'f.name'} AS name,
                f.code, ${localized ? 'COALESCE(ft.description, f.description)' : 'f.description'} AS description,
                (SELECT COUNT(*)::int FROM facet_value v WHERE v.facet_id = f.id) AS value_count,
                (SELECT COUNT(DISTINCT pfv.product_id)::int FROM product_facet_value pfv
                 JOIN facet_value v2 ON v2.id = pfv.facet_value_id
                 JOIN product p ON p.id = pfv.product_id
                 WHERE v2.facet_id = f.id AND p.channel_id = $1 AND p.enabled = true) AS product_count
         FROM facet f
         ${localized ? 'LEFT JOIN facet_translation ft ON ft.facet_id = f.id AND ft.language = $2' : ''}
         ORDER BY ${localized ? 'COALESCE(ft.name, f.name)' : 'f.name'} ASC`,
        localized ? [channel.id, language] : [channel.id],
      );
      const values = await this.db.query<Record<string, unknown>>(
        `SELECT v.id, v.facet_id, v.name, v.code,
                COUNT(DISTINCT p.id)::int AS product_count
         FROM facet_value v
         LEFT JOIN product_facet_value pfv ON pfv.facet_value_id = v.id
         LEFT JOIN product p ON p.id = pfv.product_id
           AND p.channel_id = $1 AND p.enabled = true
         GROUP BY v.id ORDER BY v.name ASC`,
        [channel.id],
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
          description: row.description ?? '',
          valueCount: num(row.value_count),
          productCount: num(row.product_count),
          values: grouped.get(num(row.id)) ?? [],
        })),
      };
    });
  }

  /** Availability for a comma separated list of SKUs, without exact counts. */
  async stock(raw: Record<string, unknown>): Promise<StorefrontResult<unknown>> {
    const channel = await this.channels.active();
    const skus = [
      ...new Set(
        String(raw.skus ?? '')
          .split(',')
          .map((sku) => sku.trim().toUpperCase())
          .filter(Boolean)
          .slice(0, 100),
      ),
    ];
    const scope = `${channel.code}:stock:${skus.sort().join(',')}`;

    return this.cached(scope, async () => {
      if (skus.length === 0) return { items: [] };
      const rows = await this.db.query<{ sku: string; stock_on_hand: number; enabled: boolean }>(
        'SELECT sku, stock_on_hand, enabled FROM product_variant WHERE channel_id = $1 AND sku = ANY($2)',
        [channel.id, skus],
      );
      const bySku = new Map(rows.map((row) => [String(row.sku), row]));
      return {
        items: skus.map((sku) => {
          const row = bySku.get(sku);
          if (!row) return { sku, available: false, stockStatus: 'unknown' };
          const available = Boolean(row.enabled) && num(row.stock_on_hand) > 0;
          return {
            sku,
            available,
            stockStatus: this.stockStatus(available ? 1 : 0),
          };
        }),
      };
    });
  }
}
