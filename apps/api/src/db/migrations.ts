import { SCHEMA_SQL } from './schema';

export interface SchemaMigration {
  version: string;
  name: string;
  /** Statements applied as one batch, so no `split(';')` is needed. */
  sql: string;
  /** Applied manually when a migration has to be undone. */
  downSql?: string;
}

/**
 * Ordered, append-only list of schema migrations. Version `001` is the baseline
 * that already existed as `SCHEMA_SQL`; every later entry must only contain
 * statements that are safe to run exactly once.
 */
export const MIGRATIONS: SchemaMigration[] = [
  {
    version: '001',
    name: 'init',
    sql: SCHEMA_SQL,
  },
  {
    version: '002',
    name: 'job_queue_and_exports',
    sql: `
CREATE TABLE IF NOT EXISTS job_record (
  id text PRIMARY KEY,
  type text NOT NULL,
  payload text NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'pending',
  attempts integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 3,
  run_at timestamptz NOT NULL DEFAULT now(),
  locked_by text,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_job_status_run ON job_record(status, run_at);
CREATE INDEX IF NOT EXISTS idx_job_created ON job_record(created_at DESC);

CREATE TABLE IF NOT EXISTS export_file (
  id serial PRIMARY KEY,
  job_id text,
  name text NOT NULL,
  content_type text NOT NULL DEFAULT 'text/csv; charset=utf-8',
  content text NOT NULL,
  row_count integer NOT NULL DEFAULT 0,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_export_created ON export_file(created_at DESC);
`,
    downSql: 'DROP TABLE IF EXISTS export_file; DROP TABLE IF EXISTS job_record;',
  },
  {
    version: '003',
    name: 'order_operations',
    sql: `
ALTER TABLE shop_order ADD COLUMN IF NOT EXISTS discount_cents integer NOT NULL DEFAULT 0;
ALTER TABLE shop_order ADD COLUMN IF NOT EXISTS coupon_codes text;
ALTER TABLE shop_order ADD COLUMN IF NOT EXISTS shipping_method_code text;
ALTER TABLE shop_order ADD COLUMN IF NOT EXISTS payment_method_code text;

ALTER TABLE order_line ADD COLUMN IF NOT EXISTS discount_cents integer NOT NULL DEFAULT 0;
ALTER TABLE order_line ADD COLUMN IF NOT EXISTS fulfilled_quantity integer NOT NULL DEFAULT 0;
ALTER TABLE order_line ADD COLUMN IF NOT EXISTS refunded_quantity integer NOT NULL DEFAULT 0;

ALTER TABLE promotion ADD COLUMN IF NOT EXISTS coupon_required boolean NOT NULL DEFAULT false;
ALTER TABLE promotion ADD COLUMN IF NOT EXISTS priority integer NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS promotion_condition (
  id serial PRIMARY KEY,
  promotion_id integer NOT NULL REFERENCES promotion(id) ON DELETE CASCADE,
  type text NOT NULL,
  config text NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS promotion_action (
  id serial PRIMARY KEY,
  promotion_id integer NOT NULL REFERENCES promotion(id) ON DELETE CASCADE,
  type text NOT NULL,
  value integer NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_promotion_condition_promotion ON promotion_condition(promotion_id);
CREATE INDEX IF NOT EXISTS idx_promotion_action_promotion ON promotion_action(promotion_id);

CREATE TABLE IF NOT EXISTS promotion_redemption (
  id serial PRIMARY KEY,
  promotion_id integer NOT NULL REFERENCES promotion(id) ON DELETE CASCADE,
  order_id integer NOT NULL REFERENCES shop_order(id) ON DELETE CASCADE,
  code text NOT NULL,
  discount_cents integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  reversed_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_redemption_order_promotion
  ON promotion_redemption(order_id, promotion_id);

CREATE TABLE IF NOT EXISTS fulfillment (
  id serial PRIMARY KEY,
  order_id integer NOT NULL REFERENCES shop_order(id) ON DELETE CASCADE,
  code text NOT NULL,
  state text NOT NULL DEFAULT 'Shipped',
  carrier text,
  tracking_number text,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS fulfillment_line (
  id serial PRIMARY KEY,
  fulfillment_id integer NOT NULL REFERENCES fulfillment(id) ON DELETE CASCADE,
  order_line_id integer NOT NULL REFERENCES order_line(id) ON DELETE CASCADE,
  quantity integer NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_fulfillment_order ON fulfillment(order_id);
CREATE INDEX IF NOT EXISTS idx_fulfillment_line_fulfillment ON fulfillment_line(fulfillment_id);

CREATE TABLE IF NOT EXISTS refund (
  id serial PRIMARY KEY,
  order_id integer NOT NULL REFERENCES shop_order(id) ON DELETE CASCADE,
  amount_cents integer NOT NULL,
  reason text,
  state text NOT NULL DEFAULT 'Pending',
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_refund_order ON refund(order_id);

-- Existing promotions all carry a coupon code, so they should not apply
-- automatically until an operator redeems the code.
UPDATE promotion SET coupon_required = true WHERE coupon_required = false;

CREATE TABLE IF NOT EXISTS webhook_endpoint (
  id serial PRIMARY KEY,
  url text NOT NULL,
  secret text NOT NULL,
  events text NOT NULL DEFAULT '*',
  description text,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS webhook_delivery (
  id serial PRIMARY KEY,
  endpoint_id integer NOT NULL REFERENCES webhook_endpoint(id) ON DELETE CASCADE,
  event text NOT NULL,
  payload text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  attempts integer NOT NULL DEFAULT 0,
  response_code integer,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  delivered_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_webhook_delivery_endpoint ON webhook_delivery(endpoint_id);
CREATE INDEX IF NOT EXISTS idx_webhook_delivery_created ON webhook_delivery(created_at DESC);
`,
    downSql: `DROP TABLE IF EXISTS webhook_delivery; DROP TABLE IF EXISTS webhook_endpoint;
DROP TABLE IF EXISTS refund; DROP TABLE IF EXISTS fulfillment_line; DROP TABLE IF EXISTS fulfillment;
DROP TABLE IF EXISTS promotion_redemption; DROP TABLE IF EXISTS promotion_action;
DROP TABLE IF EXISTS promotion_condition;`,
  },
  {
    version: '004',
    name: 'plugin_manifests_and_api_key_permissions',
    sql: `
ALTER TABLE plugin ADD COLUMN IF NOT EXISTS homepage text;
ALTER TABLE plugin ADD COLUMN IF NOT EXISTS permissions text NOT NULL DEFAULT '';
ALTER TABLE plugin ADD COLUMN IF NOT EXISTS dependencies text NOT NULL DEFAULT '';
ALTER TABLE plugin ADD COLUMN IF NOT EXISTS route_prefix text;
ALTER TABLE plugin ADD COLUMN IF NOT EXISTS has_page boolean NOT NULL DEFAULT false;
ALTER TABLE plugin ADD COLUMN IF NOT EXISTS config_schema text NOT NULL DEFAULT '[]';
ALTER TABLE plugin ADD COLUMN IF NOT EXISTS navigation text NOT NULL DEFAULT '[]';
ALTER TABLE plugin ADD COLUMN IF NOT EXISTS job_types text NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS plugin_config (
  plugin_key text NOT NULL,
  key text NOT NULL,
  value text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (plugin_key, key)
);

CREATE TABLE IF NOT EXISTS audit_log (
  id serial PRIMARY KEY,
  actor text,
  action text NOT NULL,
  entity text,
  entity_id text,
  detail text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at DESC);

ALTER TABLE api_key ADD COLUMN IF NOT EXISTS permissions text NOT NULL DEFAULT '';
ALTER TABLE api_key ADD COLUMN IF NOT EXISTS expires_at timestamptz;
ALTER TABLE api_key ADD COLUMN IF NOT EXISTS rate_limit_per_minute integer;
`,
    downSql: `DROP TABLE IF EXISTS audit_log; DROP TABLE IF EXISTS plugin_config;`,
  },
  {
    version: '005',
    name: 'channels',
    sql: `
-- A single default channel keeps every pre-existing row reachable: the
-- backfills below assign it to all catalogue and sales data.
ALTER TABLE channel ADD COLUMN IF NOT EXISTS is_default boolean NOT NULL DEFAULT false;

INSERT INTO channel (code, name, currency, default_language, is_default, support_email, description)
SELECT 'default', 'Default Channel', 'USD', 'en', true, 'hello@arclight.dev', 'Primary storefront channel'
WHERE NOT EXISTS (SELECT 1 FROM channel);

UPDATE channel SET is_default = true
WHERE id = (SELECT id FROM channel ORDER BY id ASC LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM channel WHERE is_default = true);

ALTER TABLE product ADD COLUMN IF NOT EXISTS channel_id integer REFERENCES channel(id);
ALTER TABLE product_variant ADD COLUMN IF NOT EXISTS channel_id integer REFERENCES channel(id);
ALTER TABLE shop_order ADD COLUMN IF NOT EXISTS channel_id integer REFERENCES channel(id);
ALTER TABLE tax_rate ADD COLUMN IF NOT EXISTS channel_id integer REFERENCES channel(id);
ALTER TABLE shipping_method ADD COLUMN IF NOT EXISTS channel_id integer REFERENCES channel(id);

UPDATE product SET channel_id = (
  SELECT id FROM channel ORDER BY is_default DESC, id ASC LIMIT 1
) WHERE channel_id IS NULL;

UPDATE product_variant v SET channel_id = p.channel_id
FROM product p WHERE v.product_id = p.id AND v.channel_id IS NULL;

UPDATE shop_order SET channel_id = (
  SELECT id FROM channel ORDER BY is_default DESC, id ASC LIMIT 1
) WHERE channel_id IS NULL;

UPDATE tax_rate SET channel_id = (
  SELECT id FROM channel ORDER BY is_default DESC, id ASC LIMIT 1
) WHERE channel_id IS NULL;

UPDATE shipping_method SET channel_id = (
  SELECT id FROM channel ORDER BY is_default DESC, id ASC LIMIT 1
) WHERE channel_id IS NULL;

-- Slugs, SKUs and method codes are unique per channel rather than globally, so
-- a second storefront can reuse the same identifiers without colliding.
ALTER TABLE product DROP CONSTRAINT IF EXISTS product_slug_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_product_channel_slug ON product(channel_id, slug);

ALTER TABLE product_variant DROP CONSTRAINT IF EXISTS product_variant_sku_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_variant_channel_sku ON product_variant(channel_id, sku);

ALTER TABLE shipping_method DROP CONSTRAINT IF EXISTS shipping_method_code_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_shipping_channel_code
  ON shipping_method(channel_id, lower(code));

CREATE INDEX IF NOT EXISTS idx_product_channel ON product(channel_id);
CREATE INDEX IF NOT EXISTS idx_variant_channel ON product_variant(channel_id);
CREATE INDEX IF NOT EXISTS idx_order_channel_placed ON shop_order(channel_id, placed_at DESC);
CREATE INDEX IF NOT EXISTS idx_tax_rate_channel ON tax_rate(channel_id);
CREATE INDEX IF NOT EXISTS idx_shipping_channel ON shipping_method(channel_id);
`,
    downSql: `
DROP INDEX IF EXISTS idx_shipping_channel;
DROP INDEX IF EXISTS idx_tax_rate_channel;
DROP INDEX IF EXISTS idx_order_channel_placed;
DROP INDEX IF EXISTS idx_variant_channel;
DROP INDEX IF EXISTS idx_product_channel;
DROP INDEX IF EXISTS idx_shipping_channel_code;
DROP INDEX IF EXISTS idx_variant_channel_sku;
DROP INDEX IF EXISTS idx_product_channel_slug;
ALTER TABLE shipping_method DROP COLUMN IF EXISTS channel_id;
ALTER TABLE tax_rate DROP COLUMN IF EXISTS channel_id;
ALTER TABLE shop_order DROP COLUMN IF EXISTS channel_id;
ALTER TABLE product_variant DROP COLUMN IF EXISTS channel_id;
ALTER TABLE product DROP COLUMN IF EXISTS channel_id;
ALTER TABLE channel DROP COLUMN IF EXISTS is_default;
`,
  },
  {
    version: '006',
    name: 'entity_translations',
    sql: `
CREATE TABLE IF NOT EXISTS product_translation (
  id serial PRIMARY KEY,
  product_id integer NOT NULL REFERENCES product(id) ON DELETE CASCADE,
  channel_id integer REFERENCES channel(id) ON DELETE CASCADE,
  language text NOT NULL,
  name text NOT NULL,
  description text,
  slug text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, language)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_product_translation_slug
  ON product_translation(channel_id, language, lower(slug)) WHERE slug IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_product_translation_language
  ON product_translation(language);

CREATE TABLE IF NOT EXISTS collection_translation (
  id serial PRIMARY KEY,
  collection_id integer NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  language text NOT NULL,
  name text NOT NULL,
  description text,
  slug text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (collection_id, language)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_collection_translation_slug
  ON collection_translation(language, lower(slug)) WHERE slug IS NOT NULL;

CREATE TABLE IF NOT EXISTS facet_translation (
  id serial PRIMARY KEY,
  facet_id integer NOT NULL REFERENCES facet(id) ON DELETE CASCADE,
  language text NOT NULL,
  name text NOT NULL,
  description text,
  slug text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (facet_id, language)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_facet_translation_slug
  ON facet_translation(language, lower(slug)) WHERE slug IS NOT NULL;
`,
    downSql: `
DROP TABLE IF EXISTS facet_translation;
DROP TABLE IF EXISTS collection_translation;
DROP TABLE IF EXISTS product_translation;
`,
  },
  {
    version: '007',
    name: 'custom_fields',
    sql: `
CREATE TABLE IF NOT EXISTS custom_field_def (
  id serial PRIMARY KEY,
  entity text NOT NULL,
  key text NOT NULL,
  label text NOT NULL,
  type text NOT NULL DEFAULT 'text',
  required boolean NOT NULL DEFAULT false,
  options text NOT NULL DEFAULT '[]',
  is_public boolean NOT NULL DEFAULT false,
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (entity, key)
);

CREATE INDEX IF NOT EXISTS idx_custom_field_def_entity ON custom_field_def(entity);

CREATE TABLE IF NOT EXISTS custom_field_value (
  id serial PRIMARY KEY,
  entity text NOT NULL,
  entity_id integer NOT NULL,
  key text NOT NULL,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (entity, entity_id, key)
);

CREATE INDEX IF NOT EXISTS idx_custom_field_value_entity
  ON custom_field_value(entity, entity_id);
`,
    downSql: `
DROP TABLE IF EXISTS custom_field_value;
DROP TABLE IF EXISTS custom_field_def;
`,
  },
  {
    version: '008',
    name: 'storefront',
    sql: `
CREATE TABLE IF NOT EXISTS storefront_cart (
  token text PRIMARY KEY,
  channel_id integer NOT NULL REFERENCES channel(id) ON DELETE CASCADE,
  customer_email text,
  coupon_codes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_storefront_cart_channel
  ON storefront_cart(channel_id, created_at DESC);

CREATE TABLE IF NOT EXISTS storefront_cart_line (
  id serial PRIMARY KEY,
  cart_token text NOT NULL REFERENCES storefront_cart(token) ON DELETE CASCADE,
  sku text NOT NULL,
  quantity integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (cart_token, sku)
);

CREATE INDEX IF NOT EXISTS idx_storefront_cart_line_token
  ON storefront_cart_line(cart_token);

CREATE TABLE IF NOT EXISTS payment_event (
  id serial PRIMARY KEY,
  provider text NOT NULL DEFAULT 'arclight',
  event_id text NOT NULL UNIQUE,
  order_id integer REFERENCES shop_order(id) ON DELETE SET NULL,
  type text NOT NULL,
  status text NOT NULL DEFAULT 'processed',
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payment_event_order ON payment_event(order_id);
`,
    downSql: `
DROP TABLE IF EXISTS payment_event;
DROP TABLE IF EXISTS storefront_cart_line;
DROP TABLE IF EXISTS storefront_cart;
`,
  },
];
