import { DbService } from './db.service';
import { hashPassword } from '../auth/password';

/** Deterministic pseudo random generator so every boot shows the same demo store. */
function createRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function pick<T>(random: () => number, items: T[]): T {
  return items[Math.floor(random() * items.length)];
}

function int(random: () => number, min: number, max: number): number {
  return Math.floor(random() * (max - min + 1)) + min;
}

const COLLECTIONS = [
  { name: 'Aurora Audio', slug: 'aurora-audio', description: 'Headphones, speakers and desk audio for people who listen closely.' },
  { name: 'Everyday Apparel', slug: 'everyday-apparel', description: 'Quiet staples cut from natural fibres, made to be worn daily.' },
  { name: 'Home & Living', slug: 'home-living', description: 'Objects for slow mornings and calm rooms.' },
  { name: 'Travel Gear', slug: 'travel-gear', description: 'Carry-on approved companions for short trips and long ones.' },
  { name: 'Studio Desk', slug: 'studio-desk', description: 'Tools that keep a working desk tidy and focused.' },
];

type SeedProduct = {
  name: string;
  slug: string;
  description: string;
  collection: string;
  price: number;
  variants: string[];
  stock: [number, number];
  enabled?: boolean;
};

const PRODUCTS: SeedProduct[] = [
  {
    name: 'Nimbus Wireless Headphones',
    slug: 'nimbus-wireless-headphones',
    description:
      'Over-ear wireless headphones with adaptive noise cancelling, 40 hour battery life and memory foam cushions wrapped in protein leather.',
    collection: 'aurora-audio',
    price: 24900,
    variants: ['Midnight', 'Sand', 'Sage'],
    stock: [4, 48],
  },
  {
    name: 'Halo Open-Back Headphones',
    slug: 'halo-open-back-headphones',
    description:
      'Open-back reference headphones with walnut earcups and hand-stitched headband. Tuned for long listening sessions.',
    collection: 'aurora-audio',
    price: 32900,
    variants: ['Walnut', 'Black'],
    stock: [2, 18],
  },
  {
    name: 'Pulse Portable Speaker',
    slug: 'pulse-portable-speaker',
    description:
      'Pocket sized speaker with a passive bass radiator, IPX7 water resistance and USB-C charging.',
    collection: 'aurora-audio',
    price: 12900,
    variants: ['Charcoal', 'Coral', 'Mist'],
    stock: [8, 64],
  },
  {
    name: 'Echo Studio Monitors',
    slug: 'echo-studio-monitors',
    description:
      'Two-way nearfield monitors with a 5 inch woofer and silk dome tweeter. Sold as a matched pair.',
    collection: 'aurora-audio',
    price: 44900,
    variants: ['Pair'],
    stock: [0, 9],
  },
  {
    name: 'Loop USB-C DAC',
    slug: 'loop-usb-c-dac',
    description:
      'Palm sized digital to analogue converter that unlocks high resolution audio from any USB-C device.',
    collection: 'aurora-audio',
    price: 8900,
    variants: ['Aluminium'],
    stock: [12, 80],
  },
  {
    name: 'Merino Crew Sweater',
    slug: 'merino-crew-sweater',
    description:
      'Fine gauge extra fine merino sweater with a ribbed crew neck. Breathable enough for year round wear.',
    collection: 'everyday-apparel',
    price: 12900,
    variants: ['S', 'M', 'L', 'XL'],
    stock: [3, 36],
  },
  {
    name: 'Tapered Chino Trousers',
    slug: 'tapered-chino-trousers',
    description:
      'Garment dyed cotton twill trousers with a clean tapered leg and hidden coin pocket.',
    collection: 'everyday-apparel',
    price: 9800,
    variants: ['30', '32', '34', '36'],
    stock: [5, 42],
  },
  {
    name: 'Oxford Shirt',
    slug: 'oxford-shirt',
    description:
      'Washed organic cotton oxford with a soft button-down collar and mother of pearl buttons.',
    collection: 'everyday-apparel',
    price: 8900,
    variants: ['S', 'M', 'L', 'XL'],
    stock: [6, 55],
  },
  {
    name: 'Everyday Tote',
    slug: 'everyday-tote',
    description:
      'Heavyweight canvas tote with a leather base and an interior zip pocket that actually fits a laptop.',
    collection: 'everyday-apparel',
    price: 6900,
    variants: ['Canvas', 'Leather'],
    stock: [10, 70],
  },
  {
    name: 'Ridge Lightweight Jacket',
    slug: 'ridge-lightweight-jacket',
    description:
      'Packable shell jacket with taped seams and a two-way zip. Folds into its own chest pocket.',
    collection: 'everyday-apparel',
    price: 18900,
    variants: ['S', 'M', 'L'],
    stock: [1, 22],
  },
  {
    name: 'Ceramic Pour-Over Set',
    slug: 'ceramic-pour-over-set',
    description:
      'Hand thrown dripper and carafe set with a matte glaze. Includes 40 unbleached paper filters.',
    collection: 'home-living',
    price: 7900,
    variants: ['Off White', 'Slate'],
    stock: [4, 30],
  },
  {
    name: 'Linen Duvet Cover',
    slug: 'linen-duvet-cover',
    description:
      'Stone washed French linen duvet cover that softens with every wash. Hidden button closure.',
    collection: 'home-living',
    price: 16900,
    variants: ['Queen', 'King'],
    stock: [2, 24],
  },
  {
    name: 'Amber Candle Trio',
    slug: 'amber-candle-trio',
    description:
      'Three hand poured soy candles: cedar, fig leaf and smoked amber. Roughly 30 hours each.',
    collection: 'home-living',
    price: 4900,
    variants: ['Trio'],
    stock: [15, 90],
  },
  {
    name: 'Walnut Desk Organizer',
    slug: 'walnut-desk-organizer',
    description:
      'Solid walnut tray with a phone groove, pen well and a hidden cable channel underneath.',
    collection: 'studio-desk',
    price: 5900,
    variants: ['Walnut'],
    stock: [7, 44],
  },
  {
    name: 'Terra Planter',
    slug: 'terra-planter',
    description:
      'Unglazed terracotta planter with a drainage saucer, sized for herbs and small ferns.',
    collection: 'home-living',
    price: 3900,
    variants: ['Small', 'Large'],
    stock: [9, 60],
  },
  {
    name: 'Atlas Carry-On Case',
    slug: 'atlas-carry-on-case',
    description:
      'Polycarbonate carry-on with silent spinner wheels, a TSA lock and a compression packing panel.',
    collection: 'travel-gear',
    price: 27900,
    variants: ['Graphite', 'Moss'],
    stock: [0, 16],
  },
  {
    name: 'Nomad Packing Cubes',
    slug: 'nomad-packing-cubes',
    description:
      'Three ripstop packing cubes with two-way zips and a mesh top panel for quick scanning.',
    collection: 'travel-gear',
    price: 4500,
    variants: ['Set of 3'],
    stock: [20, 120],
  },
  {
    name: 'Compact Travel Adapter',
    slug: 'compact-travel-adapter',
    description:
      'Universal adapter covering 150 countries with two USB-C ports and a retractable plug.',
    collection: 'travel-gear',
    price: 2900,
    variants: ['Graphite'],
    stock: [25, 140],
  },
  {
    name: 'Arc Desk Lamp',
    slug: 'arc-desk-lamp',
    description:
      'Dimmable LED task lamp with a weighted base and a warm-to-cool colour temperature dial.',
    collection: 'studio-desk',
    price: 13900,
    variants: ['Matte Black', 'Bone'],
    stock: [3, 28],
  },
  {
    name: 'Grid Notebook Set',
    slug: 'grid-notebook-set',
    description:
      'Set of three lay-flat notebooks with 100gsm dot grid paper and a cloth spine.',
    collection: 'studio-desk',
    price: 2400,
    variants: ['Set of 3'],
    stock: [30, 160],
  },
  {
    name: 'Felt Desk Mat',
    slug: 'felt-desk-mat',
    description:
      'Recycled wool felt desk mat with a cork backing that keeps keyboards and mugs in place.',
    collection: 'studio-desk',
    price: 5400,
    variants: ['Grey', 'Charcoal'],
    stock: [6, 52],
  },
  {
    name: 'Signal Mechanical Keyboard',
    slug: 'signal-mechanical-keyboard',
    description:
      '75 percent layout mechanical keyboard with hot-swappable switches and a gasket mounted plate.',
    collection: 'studio-desk',
    price: 15900,
    variants: ['Linear', 'Tactile'],
    stock: [2, 19],
    enabled: false,
  },
];

const CUSTOMERS: Array<[string, string]> = [
  ['Amelia', 'Hartley'], ['Noah', 'Bergström'], ['Sofia', 'Marin'], ['Liam', 'O’Connor'],
  ['Yuki', 'Tanaka'], ['Elena', 'Petrova'], ['Marcus', 'Reed'], ['Ingrid', 'Larsen'],
  ['Diego', 'Vargas'], ['Chloe', 'Dubois'], ['Arjun', 'Mehta'], ['Freya', 'Nilsen'],
  ['Hugo', 'Moreau'], ['Mei', 'Lin'], ['Oliver', 'Bennett'], ['Camila', 'Rojas'],
  ['Ethan', 'Walker'], ['Léa', 'Bernard'], ['Ravi', 'Kapoor'], ['Astrid', 'Holm'],
  ['Samuel', 'Okafor'], ['Nora', 'Fischer'], ['Mateo', 'Silva'], ['Hana', 'Sato'],
  ['Julian', 'Weber'], ['Aisha', 'Rahman'], ['Theo', 'Laurent'], ['Mila', 'Novak'],
  ['Owen', 'Fletcher'], ['Sara', 'Kowalski'], ['Felix', 'Hofmann'], ['Isla', 'Campbell'],
  ['Tomas', 'Novotny'], ['Zoe', 'Papadopoulos'], ['Daniel', 'Kim'], ['Alice', 'Moretti'],
  ['Lucas', 'Andersen'], ['Emma', 'Lindqvist'], ['Victor', 'Santos'], ['Nina', 'Bauer'],
];

const PLACES: Array<[string, string, string]> = [
  ['New York', 'NY', 'United States'],
  ['London', 'England', 'United Kingdom'],
  ['Berlin', 'Berlin', 'Germany'],
  ['Lisbon', 'Lisbon', 'Portugal'],
  ['Toronto', 'ON', 'Canada'],
  ['Melbourne', 'VIC', 'Australia'],
  ['Tokyo', 'Tokyo', 'Japan'],
  ['Amsterdam', 'NH', 'Netherlands'],
  ['Copenhagen', 'Hovedstaden', 'Denmark'],
  ['Barcelona', 'Catalonia', 'Spain'],
];

const STREETS = ['Maple Street', 'Harbour Road', 'Garden Lane', 'Kingsway', 'Rue des Fleurs'];

export async function seedDemoData(db: DbService): Promise<void> {
  const existing = await db.queryOne<{ count: number }>(
    'SELECT COUNT(*)::int AS count FROM product',
  );
  if (Number(existing?.count ?? 0) > 0) return;

  const random = createRandom(20240917);
  const now = Date.now();

  const admins = [
    ['admin@arclight.dev', 'Sofia', 'Almeida', 'superadmin'],
    ['ops@arclight.dev', 'Marcus', 'Chen', 'admin'],
    ['analyst@arclight.dev', 'Priya', 'Nair', 'viewer'],
  ];
  for (const [email, first, last, role] of admins) {
    await db.query(
      `INSERT INTO admin_user (email, password_hash, first_name, last_name, role, status)
       VALUES ($1, $2, $3, $4, $5, 'active') ON CONFLICT (email) DO NOTHING`,
      [email, hashPassword('admin1234'), first, last, role],
    );
  }

  await db.query(
    `INSERT INTO channel (code, name, currency, default_language, tax_included, support_email, description)
     VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (code) DO NOTHING`,
    ['default', 'Default Channel', 'USD', 'en', false, 'hello@arclight.dev', 'Primary storefront channel'],
  );
  await db.query(
    `INSERT INTO channel (code, name, currency, default_language, tax_included, support_email, description)
     VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (code) DO NOTHING`,
    ['eu-store', 'Europe Store', 'EUR', 'en', true, 'eu@arclight.dev', 'European storefront with tax inclusive pricing'],
  );

  const seedChannel = await db.queryOne<{ id: number }>(
    'SELECT id FROM channel ORDER BY is_default DESC, id ASC LIMIT 1',
  );
  const channelId = seedChannel ? Number(seedChannel.id) : null;

  const collectionIds = new Map<string, number>();
  for (const collection of COLLECTIONS) {
    const row = await db.queryOne<{ id: number }>(
      `INSERT INTO collection (name, slug, description) VALUES ($1, $2, $3) RETURNING id`,
      [collection.name, collection.slug, collection.description],
    );
    collectionIds.set(collection.slug, Number(row!.id));
  }

  // A small two-level branch so the hierarchy is visible out of the box.
  const nestedCollections: Array<[string, string, string, string]> = [
    ['Headphones', 'headphones', 'Over-ear and open-back models.', 'aurora-audio'],
    ['Desk Audio', 'desk-audio', 'Speakers, DACs and nearfield monitors.', 'aurora-audio'],
  ];
  for (const [name, slug, description, parentSlug] of nestedCollections) {
    const row = await db.queryOne<{ id: number }>(
      `INSERT INTO collection (name, slug, description, parent_id) VALUES ($1, $2, $3, $4) RETURNING id`,
      [name, slug, description, collectionIds.get(parentSlug) ?? null],
    );
    collectionIds.set(slug, Number(row!.id));
  }

  const variants: Array<{ id: number; name: string; sku: string; price: number }> = [];
  const productIds = new Map<string, number>();
  for (const product of PRODUCTS) {
    const createdAt = new Date(now - int(random, 10, 180) * 86400000).toISOString();
    const row = await db.queryOne<{ id: number }>(
      `INSERT INTO product (name, slug, description, enabled, featured_asset, collection_id, channel_id, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8) RETURNING id`,
      [
        product.name,
        product.slug,
        product.description,
        product.enabled !== false,
        `https://picsum.photos/seed/${product.slug}/480/480`,
        collectionIds.get(product.collection),
        channelId,
        createdAt,
      ],
    );
    const productId = Number(row!.id);
    productIds.set(product.slug, productId);
    const baseSku = product.slug
      .split('-')
      .map((part) => part.slice(0, 3).toUpperCase())
      .join('')
      .slice(0, 9);
    for (const [index, variantName] of product.variants.entries()) {
      const variantRow = await db.queryOne<{ id: number }>(
        `INSERT INTO product_variant (product_id, channel_id, sku, name, price_cents, stock_on_hand, enabled)
         VALUES ($1, $2, $3, $4, $5, $6, true) RETURNING id`,
        [
          productId,
          channelId,
          `${baseSku}-${String(index + 1).padStart(2, '0')}`,
          variantName,
          product.price + index * 500,
          int(random, product.stock[0], product.stock[1]),
        ],
      );
      variants.push({
        id: Number(variantRow!.id),
        name: `${product.name} — ${variantName}`,
        sku: `${baseSku}-${String(index + 1).padStart(2, '0')}`,
        price: product.price + index * 500,
      });
    }
  }

  // Products can sit in several collections; the nested branch above owns a few.
  const extraMemberships: Array<[string, string]> = [
    ['nimbus-wireless-headphones', 'headphones'],
    ['halo-open-back-headphones', 'headphones'],
    ['echo-studio-monitors', 'desk-audio'],
    ['loop-usb-c-dac', 'desk-audio'],
  ];
  for (const [productSlug, collectionSlug] of extraMemberships) {
    const productId = productIds.get(productSlug);
    const collectionId = collectionIds.get(collectionSlug);
    if (!productId || !collectionId) continue;
    await db.query(
      `INSERT INTO product_collection (product_id, collection_id) VALUES ($1, $2)
       ON CONFLICT DO NOTHING`,
      [productId, collectionId],
    );
  }

  const customerIds: number[] = [];
  for (const [index, [first, last]] of CUSTOMERS.entries()) {
    const email = `${first.toLowerCase().replace(/[^a-z]/g, '')}.${last
      .toLowerCase()
      .replace(/[^a-z]/g, '')}${index + 1}@example.com`;
    const createdAt = new Date(now - int(random, 0, 180) * 86400000).toISOString();
    const row = await db.queryOne<{ id: number }>(
      `INSERT INTO customer (email, first_name, last_name, phone, created_at)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [email, first, last, `+1 ${int(random, 200, 989)} ${int(random, 100, 999)} ${int(random, 1000, 9999)}`, createdAt],
    );
    const customerId = Number(row!.id);
    customerIds.push(customerId);
    const [city, province, country] = pick(random, PLACES);
    await db.query(
      `INSERT INTO customer_address (customer_id, full_name, street, city, province, postal_code, country, phone, is_default)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true)`,
      [
        customerId,
        `${first} ${last}`,
        `${int(random, 1, 240)} ${pick(random, STREETS)}`,
        city,
        province,
        String(int(random, 10000, 99999)),
        country,
        `+1 ${int(random, 200, 989)} ${int(random, 100, 999)} ${int(random, 1000, 9999)}`,
      ],
    );
  }

  const STATE_POOL: Array<{ state: string; payment: string; fulfillment: string }> = [
    { state: 'Delivered', payment: 'Settled', fulfillment: 'Delivered' },
    { state: 'Delivered', payment: 'Settled', fulfillment: 'Delivered' },
    { state: 'Delivered', payment: 'Settled', fulfillment: 'Delivered' },
    { state: 'Shipped', payment: 'Settled', fulfillment: 'Shipped' },
    { state: 'PaymentSettled', payment: 'Settled', fulfillment: 'Pending' },
    { state: 'PaymentAuthorized', payment: 'Authorized', fulfillment: 'Pending' },
    { state: 'ArrangingPayment', payment: 'Pending', fulfillment: 'Pending' },
    { state: 'Cancelled', payment: 'Cancelled', fulfillment: 'Cancelled' },
  ];

  let orderNumber = 10240;
  for (let index = 0; index < 128; index += 1) {
    const daysAgo = Math.floor(Math.pow(random(), 1.35) * 59);
    const placedAt = new Date(
      now - daysAgo * 86400000 - int(random, 0, 20) * 3600000,
    ).toISOString();
    const status = pick(random, STATE_POOL);
    const customerId = pick(random, customerIds);

    const lineCount = int(random, 1, 3);
    const used = new Set<number>();
    let subtotal = 0;
    const lines: Array<{ variant: (typeof variants)[number]; quantity: number }> = [];
    for (let lineIndex = 0; lineIndex < lineCount; lineIndex += 1) {
      let variant = pick(random, variants);
      let guard = 0;
      while (used.has(variant.id) && guard < 12) {
        variant = pick(random, variants);
        guard += 1;
      }
      used.add(variant.id);
      const quantity = int(random, 1, 2);
      subtotal += variant.price * quantity;
      lines.push({ variant, quantity });
    }
    const shipping = subtotal >= 15000 ? 0 : 790;
    const tax = Math.round(subtotal * 0.08);
    const total = subtotal + shipping + tax;
    orderNumber += 1;
    const code = `VND-${orderNumber}`;

    const orderRow = await db.queryOne<{ id: number }>(
      `INSERT INTO shop_order (code, customer_id, channel_id, state, payment_state, fulfillment_state,
        subtotal_cents, shipping_cents, tax_cents, total_cents, currency, placed_at, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'USD', $11, $11) RETURNING id`,
      [
        code,
        customerId,
        channelId,
        status.state,
        status.payment,
        status.fulfillment,
        subtotal,
        shipping,
        tax,
        total,
        placedAt,
      ],
    );
    const orderId = Number(orderRow!.id);

    for (const line of lines) {
      await db.query(
        `INSERT INTO order_line (order_id, variant_id, sku, name, unit_price_cents, quantity)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [orderId, line.variant.id, line.variant.sku, line.variant.name, line.variant.price, line.quantity],
      );
    }

    const baseTime = new Date(placedAt).getTime();
    const events: Array<[string, string, number]> = [
      ['order.placed', `Order ${code} was placed by the customer`, 0],
    ];
    if (['PaymentAuthorized', 'PaymentSettled', 'Shipped', 'Delivered'].includes(status.state)) {
      events.push(['order.payment-authorized', 'Payment was authorised successfully', 12 * 60000]);
    }
    if (['PaymentSettled', 'Shipped', 'Delivered'].includes(status.state)) {
      events.push(['order.payment-settled', 'Payment was settled', 26 * 60000]);
    }
    if (['Shipped', 'Delivered'].includes(status.state)) {
      events.push(['order.fulfilled', 'Order was handed to the carrier', 30 * 3600000]);
    }
    if (status.state === 'Delivered') {
      events.push(['order.delivered', 'Order was delivered to the customer', 72 * 3600000]);
    }
    if (status.state === 'Cancelled') {
      events.push(['order.cancelled', 'Order was cancelled and stock restored', 5 * 3600000]);
    }
    for (const [type, message, offset] of events) {
      await db.query(
        `INSERT INTO order_event (order_id, type, message, author, created_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [orderId, type, message, offset === 0 ? 'Storefront' : 'System', new Date(baseTime + offset).toISOString()],
      );
    }
  }
}

async function insertFacet(
  db: DbService,
  name: string,
  code: string,
  description: string,
  values: Array<[string, string]>,
): Promise<void> {
  const row = await db.queryOne<{ id: number }>(
    'INSERT INTO facet (name, code, description) VALUES ($1, $2, $3) RETURNING id',
    [name, code, description],
  );
  for (const [valueName, valueCode] of values) {
    await db.query('INSERT INTO facet_value (facet_id, name, code) VALUES ($1, $2, $3)', [
      Number(row!.id),
      valueName,
      valueCode,
    ]);
  }
}

/** Reference data that is safe to add to an existing demo database. */
export async function seedReferenceData(db: DbService): Promise<void> {
  const seedChannel = await db.queryOne<{ id: number }>(
    'SELECT id FROM channel ORDER BY is_default DESC, id ASC LIMIT 1',
  );
  const channelId = seedChannel ? Number(seedChannel.id) : null;

  const facets = await db.queryOne<{ count: number }>('SELECT COUNT(*)::int AS count FROM facet');
  if (Number(facets?.count ?? 0) === 0) {
    await insertFacet(db, 'Brand', 'brand', 'House brands carried in this channel', [
      ['Aurora', 'aurora'],
      ['Everyday', 'everyday'],
      ['Terra', 'terra'],
    ]);
    await insertFacet(db, 'Material', 'material', 'Primary material of the product', [
      ['Merino', 'merino'],
      ['Cotton', 'cotton'],
      ['Walnut', 'walnut'],
      ['Linen', 'linen'],
    ]);
    await insertFacet(db, 'Colour', 'colour', 'Variant colourway', [
      ['Midnight', 'midnight'],
      ['Sand', 'sand'],
      ['Sage', 'sage'],
      ['Coral', 'coral'],
    ]);
  }

  const linked = await db.queryOne<{ count: number }>(
    'SELECT COUNT(*)::int AS count FROM product_facet_value',
  );
  if (Number(linked?.count ?? 0) === 0) {
    const brandLinks: Array<[string, string]> = [
      ['aurora', 'aurora-audio'],
      ['everyday', 'everyday-apparel'],
      ['terra', 'travel-gear'],
      ['terra', 'home-living'],
      ['terra', 'studio-desk'],
    ];
    for (const [valueCode, collectionSlug] of brandLinks) {
      await db.query(
        `INSERT INTO product_facet_value (product_id, facet_value_id)
         SELECT p.id, fv.id FROM product p
         JOIN collection c ON c.id = p.collection_id
         JOIN facet_value fv ON fv.code = $1
         WHERE c.slug = $2
         ON CONFLICT DO NOTHING`,
        [valueCode, collectionSlug],
      );
    }

    const materialLinks: Array<[string, string]> = [
      ['merino', '%Merino%'],
      ['cotton', '%Oxford%'],
      ['cotton', '%Chino%'],
      ['cotton', '%Tote%'],
      ['walnut', '%Walnut%'],
      ['linen', '%Linen%'],
    ];
    for (const [valueCode, pattern] of materialLinks) {
      await db.query(
        `INSERT INTO product_facet_value (product_id, facet_value_id)
         SELECT p.id, fv.id FROM product p JOIN facet_value fv ON fv.code = $1
         WHERE p.name ILIKE $2
         ON CONFLICT DO NOTHING`,
        [valueCode, pattern],
      );
    }

    await db.query(
      `INSERT INTO product_facet_value (product_id, facet_value_id)
       SELECT DISTINCT v.product_id, fv.id
       FROM product_variant v
       JOIN facet_value fv ON lower(fv.name) = lower(v.name)
       JOIN facet f ON f.id = fv.facet_id
       WHERE f.code = 'colour'
       ON CONFLICT DO NOTHING`,
    );
  }

  // Product ↔ collection is many-to-many; keep the legacy single column mirrored
  // into the join table so pre-existing rows survive the upgrade.
  await db.query(
    `INSERT INTO product_collection (product_id, collection_id)
     SELECT p.id, p.collection_id FROM product p WHERE p.collection_id IS NOT NULL
     ON CONFLICT DO NOTHING`,
  );

  const assets = await db.queryOne<{ count: number }>('SELECT COUNT(*)::int AS count FROM asset');
  if (Number(assets?.count ?? 0) === 0) {
    await db.query(
      `INSERT INTO asset (name, source_url, preview_url, mime_type, width, height, file_size)
       SELECT p.name || ' — featured', p.featured_asset, p.featured_asset, 'image/jpeg', 480, 480, 184320
       FROM product p WHERE p.featured_asset IS NOT NULL`,
    );
    await db.query(
      `INSERT INTO asset (name, source_url, preview_url, mime_type, width, height, file_size)
       VALUES ('Storefront hero', 'https://picsum.photos/seed/arclight-hero/1600/900',
               'https://picsum.photos/seed/arclight-hero/1600/900', 'image/jpeg', 1600, 900, 512000)`,
    );
  }

  const promotions = await db.queryOne<{ count: number }>(
    'SELECT COUNT(*)::int AS count FROM promotion',
  );
  if (Number(promotions?.count ?? 0) === 0) {
    const now = Date.now();
    const rows: Array<[string, string, string, boolean, string, number, string, string | null, string | null, number | null, number]> = [
      [
        'Welcome discount',
        'WELCOME10',
        '10% off the first order for new customers.',
        true,
        'percentage',
        10,
        'order',
        new Date(now - 30 * 86400000).toISOString(),
        new Date(now + 60 * 86400000).toISOString(),
        500,
        42,
      ],
      [
        'Outerwear week',
        'SHELL15',
        '15% off jackets and packable shells.',
        true,
        'percentage',
        15,
        'product',
        new Date(now - 2 * 86400000).toISOString(),
        new Date(now + 12 * 86400000).toISOString(),
        200,
        18,
      ],
      [
        'Launch credit',
        'LAUNCH5',
        '$5 off orders during the launch window.',
        false,
        'fixed',
        500,
        'order',
        new Date(now - 90 * 86400000).toISOString(),
        new Date(now - 10 * 86400000).toISOString(),
        100,
        76,
      ],
    ];
    for (const row of rows) {
      await db.query(
        `INSERT INTO promotion (name, code, description, enabled, discount_type, discount_value,
           applies_to, starts_at, ends_at, usage_limit, usage_count, coupon_required)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, true)`,
        row,
      );
    }
  }

  // Promotions are evaluated through conditions and actions; the legacy
  // columns above stay in place for backwards compatibility.
  const conditions = await db.queryOne<{ count: number }>(
    'SELECT COUNT(*)::int AS count FROM promotion_condition',
  );
  if (Number(conditions?.count ?? 0) === 0) {
    const promotionId = async (code: string): Promise<number | null> => {
      const row = await db.queryOne<{ id: number }>('SELECT id FROM promotion WHERE code = $1', [code]);
      return row ? Number(row.id) : null;
    };
    const welcome = await promotionId('WELCOME10');
    if (welcome) {
      await db.query(
        `INSERT INTO promotion_condition (promotion_id, type, config) VALUES ($1, 'min_amount', $2)`,
        [welcome, JSON.stringify({ amountCents: 5000 })],
      );
      await db.query(
        `INSERT INTO promotion_action (promotion_id, type, value) VALUES ($1, 'order_percentage', 10)`,
        [welcome],
      );
    }
    const shell = await promotionId('SHELL15');
    if (shell) {
      const jackets = await db.query<{ id: number }>(
        `SELECT id FROM product WHERE name ILIKE '%jacket%'`,
      );
      await db.query(
        `INSERT INTO promotion_condition (promotion_id, type, config) VALUES ($1, 'contains_product', $2)`,
        [shell, JSON.stringify({ productIds: jackets.map((row) => Number(row.id)) })],
      );
      await db.query(
        `INSERT INTO promotion_action (promotion_id, type, value) VALUES ($1, 'order_percentage', 15)`,
        [shell],
      );
    }
    const launch = await promotionId('LAUNCH5');
    if (launch) {
      await db.query(
        `INSERT INTO promotion_condition (promotion_id, type, config) VALUES ($1, 'min_amount', $2)`,
        [launch, JSON.stringify({ amountCents: 2500 })],
      );
      await db.query(
        `INSERT INTO promotion_action (promotion_id, type, value) VALUES ($1, 'order_fixed', 500)`,
        [launch],
      );
    }
  }

  const groups = await db.queryOne<{ count: number }>(
    'SELECT COUNT(*)::int AS count FROM customer_group',
  );
  if (Number(groups?.count ?? 0) === 0) {
    await db.query(
      `INSERT INTO customer_group (name, description) VALUES
         ('VIP customers', 'High lifetime spend. Early access to launches and free express shipping.'),
         ('Wholesale partners', 'B2B accounts ordering in volume with negotiated pricing.'),
         ('Newsletter subscribers', 'Opted in to product launches and seasonal campaigns.')
       ON CONFLICT (name) DO NOTHING`,
    );
  }

  const members = await db.queryOne<{ count: number }>(
    'SELECT COUNT(*)::int AS count FROM customer_group_member',
  );
  if (Number(members?.count ?? 0) === 0) {
    await db.query(
      `INSERT INTO customer_group_member (group_id, customer_id)
       SELECT g.id, ranked.customer_id
       FROM customer_group g
       JOIN (
         SELECT customer_id FROM shop_order
         WHERE state <> 'Cancelled' AND customer_id IS NOT NULL
         GROUP BY customer_id ORDER BY SUM(total_cents) DESC LIMIT 12
       ) ranked ON TRUE
       WHERE g.name = 'VIP customers'
       ON CONFLICT DO NOTHING`,
    );
    await db.query(
      `INSERT INTO customer_group_member (group_id, customer_id)
       SELECT g.id, c.id FROM customer_group g JOIN customer c ON c.id % 11 = 0
       WHERE g.name = 'Wholesale partners'
       ON CONFLICT DO NOTHING`,
    );
    await db.query(
      `INSERT INTO customer_group_member (group_id, customer_id)
       SELECT g.id, c.id FROM customer_group g JOIN customer c ON c.id % 3 = 0
       WHERE g.name = 'Newsletter subscribers'
       ON CONFLICT DO NOTHING`,
    );
  }

  const shipping = await db.queryOne<{ count: number }>(
    'SELECT COUNT(*)::int AS count FROM shipping_method',
  );
  if (Number(shipping?.count ?? 0) === 0) {
    const rows: Array<[string, string, string, string, number, number, string, boolean]> = [
      [
        'standard-shipping',
        'Standard Shipping',
        'Tracked delivery with the national carrier.',
        'flat-rate',
        790,
        0,
        '3–5 business days',
        true,
      ],
      [
        'express-courier',
        'Express Courier',
        'Priority courier delivery, signature required.',
        'flat-rate',
        1490,
        0,
        '1–2 business days',
        true,
      ],
      [
        'free-shipping',
        'Free Shipping',
        'Complimentary economy delivery on qualifying orders.',
        'free',
        0,
        15000,
        '5–7 business days',
        true,
      ],
      [
        'click-collect',
        'Click & Collect',
        'Collect from the studio desk during opening hours.',
        'free',
        0,
        0,
        'Ready within 24 hours',
        false,
      ],
    ];
    for (const row of rows) {
      await db.query(
        `INSERT INTO shipping_method (code, name, description, calculator, rate_cents, min_order_cents, estimated_delivery, enabled, channel_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT DO NOTHING`,
        [...row, channelId],
      );
    }
  }

  // Seeded unconditionally with ON CONFLICT so new built-in methods (for example
  // the Alipay / WeChat Pay plugin) appear after an upgrade without touching rows
  // an operator may have edited.
  const paymentRows: Array<[string, string, string, string, boolean, boolean]> = [
    [
      'stripe-checkout',
      'Card payment (Stripe)',
      'Hosted checkout with cards, Apple Pay and Google Pay.',
      'stripe',
      true,
      true,
    ],
    [
      'cash-on-delivery',
      'Cash on delivery',
      'Collect payment when the parcel is handed over.',
      'cod',
      true,
      true,
    ],
    [
      'bank-transfer',
      'Bank transfer',
      'Manual settlement against the proforma invoice.',
      'bank-transfer',
      false,
      false,
    ],
    [
      'alipay-qr',
      'Alipay',
      'Scan the QR code with the Alipay app.',
      'alipay',
      true,
      true,
    ],
    [
      'wechat-pay-qr',
      'WeChat Pay',
      'Scan the QR code inside WeChat.',
      'wechat-pay',
      true,
      true,
    ],
  ];
  for (const row of paymentRows) {
    await db.query(
      `INSERT INTO payment_method (code, name, description, handler, test_mode, enabled)
       VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (code) DO NOTHING`,
      row,
    );
  }

  const providerRows: Array<[string, string, string, string, string, boolean, boolean]> = [
    [
      'alipay',
      'Alipay',
      '2021000000000000',
      '2088000000000000',
      'https://merchant.example.com/api/cn-payments/alipay/notify',
      true,
      true,
    ],
    [
      'wechat-pay',
      'WeChat Pay',
      'wx0000000000000000',
      '1900000000',
      'https://merchant.example.com/api/cn-payments/wechat-pay/notify',
      true,
      true,
    ],
  ];
  for (const row of providerRows) {
    await db.query(
      `INSERT INTO payment_provider_config (provider, display_name, app_id, merchant_id, notify_url, sandbox, enabled)
       VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (provider) DO NOTHING`,
      row,
    );
  }

  // Plugin rows are owned by the manifest registry (see plugins/manifests.ts)
  // and synced on boot, so nothing is inserted here.

  const categories = await db.queryOne<{ count: number }>(
    'SELECT COUNT(*)::int AS count FROM tax_category',
  );
  if (Number(categories?.count ?? 0) === 0) {
    const rows: Array<[string, boolean]> = [
      ['Standard rate', true],
      ['Reduced rate', false],
      ['Zero rate', false],
    ];
    for (const row of rows) {
      await db.query(
        'INSERT INTO tax_category (name, is_default) VALUES ($1, $2) ON CONFLICT (name) DO NOTHING',
        row,
      );
    }
    const rates: Array<[string, string, string, number, boolean]> = [
      ['US sales tax', 'Standard rate', 'United States', 8, true],
      ['EU VAT standard', 'Standard rate', 'European Union', 20, true],
      ['EU VAT reduced', 'Reduced rate', 'European Union', 5, true],
      ['Zero rated goods', 'Zero rate', 'Worldwide', 0, true],
    ];
    for (const [name, category, zone, rate, enabled] of rates) {
      await db.query(
        `INSERT INTO tax_rate (name, category_id, zone, rate, enabled, channel_id)
         SELECT $1, c.id, $3, $4, $5, $6 FROM tax_category c WHERE c.name = $2`,
        [name, category, zone, rate, enabled, channelId],
      );
    }
  }

  const settings = await db.queryOne<{ count: number }>(
    'SELECT COUNT(*)::int AS count FROM global_setting',
  );
  if (Number(settings?.count ?? 0) === 0) {
    const rows: Array<[string, string]> = [
      ['storeName', 'Arclight Store'],
      [
        'storeDescription',
        'Independent commerce storefront for considered everyday objects, audio and travel gear.',
      ],
      ['supportEmail', 'support@arclight.dev'],
      ['supportPhone', '+1 (415) 555-0142'],
      ['defaultCurrency', 'USD'],
      ['defaultLanguage', 'en'],
      ['orderCodePrefix', 'ARC'],
      ['trackInventory', 'true'],
      ['outOfStockThreshold', '0'],
      ['allowBackorder', 'false'],
    ];
    for (const [key, value] of rows) {
      await db.query(
        'INSERT INTO global_setting (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING',
        [key, value],
      );
    }
  }
}
