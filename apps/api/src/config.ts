import path from 'node:path';

function bool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase());
}

const isProd = process.env.NODE_ENV === 'production';
const tmpRoot = process.env.TMPDIR || '/tmp';

const DEV_JWT_SECRET = 'arclight-admin-dev-secret-change-me';
const jwtSecret = (process.env.JWT_SECRET || '').trim() || (isProd ? '' : DEV_JWT_SECRET);
if (!jwtSecret) {
  throw new Error(
    'JWT_SECRET must be set in production. Generate one with `openssl rand -hex 32` and restart.',
  );
}
if (isProd && jwtSecret.length < 32) {
  throw new Error('JWT_SECRET must be at least 32 characters in production.');
}

export const config = {
  isProd,
  port: Number(process.env.PORT || 3001),
  host: process.env.HOST || '0.0.0.0',
  /** External PostgreSQL. When empty the app boots on embedded PGlite. */
  databaseUrl: (process.env.DATABASE_URL || '').trim(),
  pgliteDir:
    (process.env.PGLITE_DIR || '').trim() ||
    (isProd
      ? path.join(tmpRoot, 'arclight', 'pgdata')
      : path.join(process.cwd(), '.data', 'pgdata')),
  /** External Redis. When empty an in-process store is used. */
  redisUrl: (process.env.REDIS_URL || '').trim(),
  jwtSecret,
  /** Demo seeding is opt-in in production and on by default in development. */
  seedDemoData: bool(process.env.SEED_DEMO_DATA, !isProd),
  /** SMTP transport. When `host` is empty deliveries are simulated in the outbox. */
  smtp: {
    host: (process.env.SMTP_HOST || '').trim(),
    port: Number(process.env.SMTP_PORT || 587),
    secure: bool(process.env.SMTP_SECURE, false),
    user: (process.env.SMTP_USER || '').trim(),
    pass: process.env.SMTP_PASS || '',
    from: (process.env.SMTP_FROM || 'Arclight Store <no-reply@arclight.dev>').trim(),
  },
  adminDist: process.env.ADMIN_DIST || path.resolve(__dirname, 'public'),
  corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:3000')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean),
  cookieSecure: bool(process.env.COOKIE_SECURE, isProd),
  /** Public storefront API. A rate limit of 0 disables the limiter. */
  storefront: {
    rateLimitPerMinute: Number(process.env.STOREFRONT_RATE_LIMIT_PER_MINUTE || 120),
    cacheTtlSeconds: Number(process.env.STOREFRONT_CACHE_TTL || 30),
    /** HMAC secret for payment callbacks. Empty disables the callback endpoint. */
    paymentSecret: (
      process.env.STOREFRONT_PAYMENT_SECRET ||
      (isProd ? '' : 'arclight-storefront-dev-secret')
    ).trim(),
  },
  nodeEnv: process.env.NODE_ENV || 'development',
};
