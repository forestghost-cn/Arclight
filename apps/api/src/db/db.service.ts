import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Pool } from 'pg';
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import { config } from '../config';
import { MIGRATIONS } from './migrations';
import { seedDemoData, seedReferenceData } from './seed';

export type DbDriver = 'postgres' | 'pglite';

/** Minimal query surface shared by a pooled client and an embedded transaction. */
export type QueryExecutor = (sql: string, params?: unknown[]) => Promise<Record<string, unknown>[]>;

@Injectable()
export class DbService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DbService.name);
  private pool: Pool | null = null;
  private pglite: PGlite | null = null;

  driver: DbDriver = 'pglite';

  /** Resolved once the schema is migrated; other modules wait on this. */
  private readyPromise: Promise<void> | null = null;
  private readonly slowQueryMs = Number(process.env.SLOW_QUERY_MS || 400);

  async onModuleInit(): Promise<void> {
    this.readyPromise = this.bootstrap();
    await this.readyPromise;
  }

  /** Lets the queue and other late starters wait for migrations to finish. */
  async ready(): Promise<void> {
    if (this.readyPromise) await this.readyPromise;
  }

  private async bootstrap(): Promise<void> {
    if (config.databaseUrl) {
      const sslMode = /[?&]sslmode=(require|verify-ca|verify-full)/.exec(config.databaseUrl)?.[1];
      this.pool = new Pool({
        connectionString: config.databaseUrl,
        max: 10,
        // `require` is the historical "encrypt but do not verify" mode; every
        // stricter mode keeps certificate validation enabled.
        ssl: sslMode ? { rejectUnauthorized: sslMode === 'require' } : undefined,
      });
      await this.pool.query('SELECT 1');
      this.driver = 'postgres';
      this.logger.log('Connected to PostgreSQL (DATABASE_URL)');
    } else {
      fs.mkdirSync(config.pgliteDir, { recursive: true });
      this.pglite = new PGlite(config.pgliteDir);
      await this.pglite.waitReady;
      this.driver = 'pglite';
      this.logger.log(`Embedded PGlite ready at ${config.pgliteDir}`);
    }

    await this.migrate();
    if (config.seedDemoData) {
      // Seed after the HTTP listener is up: a cold embedded database can take
      // longer than the platform health-check window to fill with demo data.
      void this.seed().catch((error: Error) => {
        this.logger.error(`Demo data seeding failed: ${error.message}`);
      });
    }
  }

  private async seed(): Promise<void> {
    const started = Date.now();
    await seedDemoData(this);
    await seedReferenceData(this);
    this.logger.log(`Demo data ready in ${Date.now() - started}ms`);
  }

  /**
   * Applies every registered migration that has no row in `schema_migration`.
   * A database created before migration tracking is stamped with the baseline
   * instead of being replayed, so existing installs keep booting untouched.
   */
  private async migrate(): Promise<void> {
    await this.exec(`CREATE TABLE IF NOT EXISTS schema_migration (
      version text PRIMARY KEY,
      name text NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);

    const appliedRows = await this.query<{ version: string }>('SELECT version FROM schema_migration');
    const applied = new Set(appliedRows.map((row) => row.version));
    const baseline = MIGRATIONS[0];

    if (applied.size === 0 && baseline) {
      const legacy = await this.query<{ table_name: string }>(
        `SELECT table_name FROM information_schema.tables
         WHERE table_schema = 'public' AND table_name = 'admin_user'`,
      );
      if (legacy.length > 0) {
        await this.query(
          `INSERT INTO schema_migration (version, name) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [baseline.version, baseline.name],
        );
        applied.add(baseline.version);
        this.logger.log(`Existing database stamped with baseline ${baseline.version}`);
      }
    }

    for (const migration of MIGRATIONS) {
      if (applied.has(migration.version)) continue;
      const started = Date.now();
      await this.exec(migration.sql);
      await this.query(
        `INSERT INTO schema_migration (version, name) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [migration.version, migration.name],
      );
      this.logger.log(
        `Applied migration ${migration.version}_${migration.name} in ${Date.now() - started}ms`,
      );
    }
  }

  async migrations(): Promise<Array<{ version: string; name: string; appliedAt: string | null }>> {
    const rows = await this.query<{ version: string; name: string; applied_at: Date | string }>(
      'SELECT version, name, applied_at FROM schema_migration ORDER BY version ASC',
    );
    return rows.map((row) => ({
      version: row.version,
      name: row.name,
      appliedAt: row.applied_at ? new Date(row.applied_at).toISOString() : null,
    }));
  }

  /**
   * Runs a SQL script that may contain several statements. PGlite rejects
   * multi-command strings in `query`, so migrations use `exec` instead.
   */
  async exec(sql: string): Promise<void> {
    if (this.pool) {
      await this.pool.query(sql);
      return;
    }
    if (!this.pglite) throw new Error('Database is not initialised');
    await this.pglite.exec(sql);
  }

  async query<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ): Promise<T[]> {
    const started = Date.now();
    try {
      return await this.runQuery<T>(sql, params);
    } finally {
      const elapsed = Date.now() - started;
      if (elapsed >= this.slowQueryMs) {
        this.logger.warn(`Slow query ${elapsed}ms: ${sql.replace(/\s+/g, ' ').trim().slice(0, 180)}`);
      }
    }
  }

  private async runQuery<T>(sql: string, params: unknown[]): Promise<T[]> {
    if (this.pool) {
      const result = await this.pool.query(sql, params as never[]);
      return result.rows as T[];
    }
    if (!this.pglite) throw new Error('Database is not initialised');
    const result = await this.pglite.query<T>(sql, params as never[]);
    return result.rows as T[];
  }

  async queryOne<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ): Promise<T | null> {
    const rows = await this.query<T>(sql, params);
    return rows[0] ?? null;
  }

  /**
   * Runs `run` inside a transaction on either driver. The callback receives a
   * query executor so callers stay independent from the underlying driver.
   */
  async transaction<T>(run: (query: QueryExecutor) => Promise<T>): Promise<T> {
    if (this.pool) {
      const client = await this.pool.connect();
      try {
        await client.query('BEGIN');
        const result = await run(async (sql, params = []) => {
          const queryResult = await client.query(sql, params as never[]);
          return queryResult.rows as Record<string, unknown>[];
        });
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    }
    if (!this.pglite) throw new Error('Database is not initialised');
    return this.pglite.transaction(async (tx) =>
      run(async (sql, params = []) => {
        const result = await tx.query(sql, params as never[]);
        return result.rows as Record<string, unknown>[];
      }),
    );
  }

  async ping(): Promise<boolean> {
    try {
      await this.query('SELECT 1');
      return true;
    } catch {
      return false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.pool) await this.pool.end();
    if (this.pglite) await this.pglite.close();
  }
}
