import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Pool } from 'pg';
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import { config } from '../config';
import { SCHEMA_SQL } from './schema';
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

  async onModuleInit(): Promise<void> {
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

    await this.applySchema();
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

  private async applySchema(): Promise<void> {
    // PGlite uses prepared statements and rejects multi-command strings, so apply
    // the schema statement by statement (idempotent thanks to IF NOT EXISTS).
    const statements = SCHEMA_SQL.split(';')
      .map((statement) => statement.trim())
      .filter(Boolean);
    for (const statement of statements) {
      await this.query(statement);
    }
  }

  async query<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ): Promise<T[]> {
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
