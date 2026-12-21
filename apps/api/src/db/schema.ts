export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS admin_user (
  id serial PRIMARY KEY,
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  first_name text NOT NULL,
  last_name text NOT NULL,
  role text NOT NULL DEFAULT 'admin',
  status text NOT NULL DEFAULT 'active',
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS channel (
  id serial PRIMARY KEY,
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  currency text NOT NULL DEFAULT 'USD',
  default_language text NOT NULL DEFAULT 'en',
  tax_included boolean NOT NULL DEFAULT false,
  support_email text,
  description text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS collection (
  id serial PRIMARY KEY,
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  description text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE collection ADD COLUMN IF NOT EXISTS parent_id integer REFERENCES collection(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS product (
  id serial PRIMARY KEY,
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  description text,
  enabled boolean NOT NULL DEFAULT true,
  featured_asset text,
  collection_id integer REFERENCES collection(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS product_variant (
  id serial PRIMARY KEY,
  product_id integer NOT NULL REFERENCES product(id) ON DELETE CASCADE,
  sku text NOT NULL UNIQUE,
  name text NOT NULL,
  price_cents integer NOT NULL DEFAULT 0,
  stock_on_hand integer NOT NULL DEFAULT 0,
  enabled boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS product_collection (
  product_id integer NOT NULL REFERENCES product(id) ON DELETE CASCADE,
  collection_id integer NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, collection_id)
);

CREATE TABLE IF NOT EXISTS customer (
  id serial PRIMARY KEY,
  email text NOT NULL UNIQUE,
  first_name text NOT NULL,
  last_name text NOT NULL,
  phone text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS customer_address (
  id serial PRIMARY KEY,
  customer_id integer NOT NULL REFERENCES customer(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  street text NOT NULL,
  city text NOT NULL,
  province text,
  postal_code text,
  country text NOT NULL,
  phone text,
  is_default boolean NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS shop_order (
  id serial PRIMARY KEY,
  code text NOT NULL UNIQUE,
  customer_id integer REFERENCES customer(id) ON DELETE SET NULL,
  state text NOT NULL DEFAULT 'ArrangingPayment',
  payment_state text NOT NULL DEFAULT 'Pending',
  fulfillment_state text NOT NULL DEFAULT 'Pending',
  subtotal_cents integer NOT NULL DEFAULT 0,
  shipping_cents integer NOT NULL DEFAULT 0,
  tax_cents integer NOT NULL DEFAULT 0,
  total_cents integer NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'USD',
  placed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS order_line (
  id serial PRIMARY KEY,
  order_id integer NOT NULL REFERENCES shop_order(id) ON DELETE CASCADE,
  variant_id integer,
  sku text NOT NULL,
  name text NOT NULL,
  unit_price_cents integer NOT NULL,
  quantity integer NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS order_event (
  id serial PRIMARY KEY,
  order_id integer NOT NULL REFERENCES shop_order(id) ON DELETE CASCADE,
  type text NOT NULL,
  message text NOT NULL,
  author text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS facet (
  id serial PRIMARY KEY,
  name text NOT NULL,
  code text NOT NULL UNIQUE,
  description text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS facet_value (
  id serial PRIMARY KEY,
  facet_id integer NOT NULL REFERENCES facet(id) ON DELETE CASCADE,
  name text NOT NULL,
  code text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS product_facet_value (
  product_id integer NOT NULL REFERENCES product(id) ON DELETE CASCADE,
  facet_value_id integer NOT NULL REFERENCES facet_value(id) ON DELETE CASCADE,
  PRIMARY KEY (product_id, facet_value_id)
);

CREATE TABLE IF NOT EXISTS asset (
  id serial PRIMARY KEY,
  name text NOT NULL,
  source_url text NOT NULL,
  preview_url text,
  mime_type text NOT NULL DEFAULT 'image/jpeg',
  width integer,
  height integer,
  file_size integer,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS promotion (
  id serial PRIMARY KEY,
  name text NOT NULL,
  code text NOT NULL UNIQUE,
  description text,
  enabled boolean NOT NULL DEFAULT true,
  discount_type text NOT NULL DEFAULT 'percentage',
  discount_value integer NOT NULL DEFAULT 0,
  applies_to text NOT NULL DEFAULT 'order',
  starts_at timestamptz,
  ends_at timestamptz,
  usage_limit integer,
  usage_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS customer_group (
  id serial PRIMARY KEY,
  name text NOT NULL UNIQUE,
  description text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS customer_group_member (
  group_id integer NOT NULL REFERENCES customer_group(id) ON DELETE CASCADE,
  customer_id integer NOT NULL REFERENCES customer(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, customer_id)
);

CREATE TABLE IF NOT EXISTS shipping_method (
  id serial PRIMARY KEY,
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  description text,
  calculator text NOT NULL DEFAULT 'flat-rate',
  rate_cents integer NOT NULL DEFAULT 0,
  min_order_cents integer NOT NULL DEFAULT 0,
  estimated_delivery text,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS payment_method (
  id serial PRIMARY KEY,
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  description text,
  handler text NOT NULL DEFAULT 'stripe',
  test_mode boolean NOT NULL DEFAULT true,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tax_category (
  id serial PRIMARY KEY,
  name text NOT NULL UNIQUE,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tax_rate (
  id serial PRIMARY KEY,
  name text NOT NULL,
  category_id integer NOT NULL REFERENCES tax_category(id) ON DELETE CASCADE,
  zone text NOT NULL DEFAULT 'United States',
  rate numeric(7, 3) NOT NULL DEFAULT 0,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS global_setting (
  key text PRIMARY KEY,
  value text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cgm_customer ON customer_group_member(customer_id);
CREATE INDEX IF NOT EXISTS idx_tax_rate_category ON tax_rate(category_id);
CREATE INDEX IF NOT EXISTS idx_facet_value_facet ON facet_value(facet_id);
CREATE INDEX IF NOT EXISTS idx_pfv_value ON product_facet_value(facet_value_id);
CREATE INDEX IF NOT EXISTS idx_promotion_enabled ON promotion(enabled);


CREATE INDEX IF NOT EXISTS idx_product_enabled ON product(enabled);
CREATE INDEX IF NOT EXISTS idx_product_collection ON product(collection_id);
CREATE INDEX IF NOT EXISTS idx_collection_parent ON collection(parent_id);
CREATE INDEX IF NOT EXISTS idx_product_collection_collection ON product_collection(collection_id);
CREATE INDEX IF NOT EXISTS idx_variant_product ON product_variant(product_id);
CREATE INDEX IF NOT EXISTS idx_order_state ON shop_order(state);
CREATE INDEX IF NOT EXISTS idx_order_placed_at ON shop_order(placed_at);
CREATE INDEX IF NOT EXISTS idx_order_customer ON shop_order(customer_id);
CREATE INDEX IF NOT EXISTS idx_line_order ON order_line(order_id);
CREATE INDEX IF NOT EXISTS idx_event_order ON order_event(order_id);
CREATE INDEX IF NOT EXISTS idx_event_created ON order_event(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_customer_created ON customer(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cgm_group ON customer_group_member(group_id);
CREATE INDEX IF NOT EXISTS idx_product_featured_asset ON product(featured_asset);
CREATE INDEX IF NOT EXISTS idx_asset_source ON asset(source_url);

CREATE TABLE IF NOT EXISTS payment_provider_config (
  id serial PRIMARY KEY,
  provider text NOT NULL UNIQUE,
  display_name text NOT NULL,
  app_id text,
  merchant_id text,
  notify_url text,
  sandbox boolean NOT NULL DEFAULT true,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS cn_payment_intent (
  id serial PRIMARY KEY,
  provider text NOT NULL,
  order_code text,
  amount_cents integer NOT NULL,
  currency text NOT NULL DEFAULT 'CNY',
  status text NOT NULL DEFAULT 'pending',
  qr_payload text NOT NULL,
  signature text NOT NULL,
  expires_at timestamptz NOT NULL,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cn_intent_created ON cn_payment_intent(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cn_intent_provider ON cn_payment_intent(provider);

CREATE TABLE IF NOT EXISTS plugin (
  id serial PRIMARY KEY,
  key text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  version text NOT NULL DEFAULT '1.0.0',
  author text NOT NULL DEFAULT 'Arclight',
  category text NOT NULL DEFAULT 'operations',
  builtin boolean NOT NULL DEFAULT false,
  installed boolean NOT NULL DEFAULT false,
  enabled boolean NOT NULL DEFAULT false,
  installed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_plugin_installed ON plugin(installed);

CREATE TABLE IF NOT EXISTS email_outbox (
  id serial PRIMARY KEY,
  order_id integer REFERENCES shop_order(id) ON DELETE SET NULL,
  order_code text,
  recipient text NOT NULL,
  template text NOT NULL,
  subject text NOT NULL,
  body_html text NOT NULL,
  status text NOT NULL DEFAULT 'queued',
  error text,
  attempts integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_email_outbox_created ON email_outbox(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_email_outbox_status ON email_outbox(status);
CREATE INDEX IF NOT EXISTS idx_email_outbox_order ON email_outbox(order_id);

CREATE TABLE IF NOT EXISTS api_key (
  id serial PRIMARY KEY,
  name text NOT NULL,
  key_prefix text NOT NULL,
  key_hash text NOT NULL UNIQUE,
  role text NOT NULL DEFAULT 'viewer',
  enabled boolean NOT NULL DEFAULT true,
  created_by text,
  last_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_api_key_hash ON api_key(key_hash);
CREATE INDEX IF NOT EXISTS idx_api_key_created ON api_key(created_at DESC);
`;
