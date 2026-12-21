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
  adminDist: process.env.ADMIN_DIST || path.resolve(__dirname, 'public'),
  corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:3000')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean),
  cookieSecure: bool(process.env.COOKIE_SECURE, isProd),
  nodeEnv: process.env.NODE_ENV || 'development',
};
