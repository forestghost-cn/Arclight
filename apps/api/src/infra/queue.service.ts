import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DbService } from '../db/db.service';

export interface QueueJob {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  createdAt: string;
  attempts: number;
  maxAttempts: number;
  status: 'pending' | 'running' | 'done' | 'failed';
  lastError: string | null;
  runAt: string;
  finishedAt: string | null;
}

const POLL_INTERVAL_MS = 2500;
const BATCH_SIZE = 5;
/** A job locked longer than this is assumed dead and put back on the queue. */
const RUNNING_TIMEOUT_SECONDS = 300;

export type JobHandler = (payload: Record<string, unknown>) => Promise<void>;

interface JobRow {
  id: string;
  type: string;
  payload: string;
  status: QueueJob['status'];
  attempts: number;
  max_attempts: number;
  last_error: string | null;
  run_at: Date | string;
  created_at: Date | string;
  finished_at: Date | string | null;
}

function toIso(value: Date | string | null): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

/**
 * Durable single-process queue. Jobs are written to `job_record` before they
 * run, so a restart resumes pending work instead of dropping it. Handlers are
 * still registered per feature module through `registerHandler()`.
 */
@Injectable()
export class QueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(QueueService.name);
  private readonly handlers = new Map<string, JobHandler>();
  private readonly workerId = `worker-${process.pid}-${randomUUID().slice(0, 8)}`;
  private timer: NodeJS.Timeout | null = null;
  private draining = false;
  private recent: QueueJob[] = [];
  private recovered = false;

  constructor(private readonly db: DbService) {}

  /**
   * Lets feature modules own their job types instead of growing the `handle()`
   * switch. Registering the same type twice replaces the previous handler.
   */
  registerHandler(type: string, handler: JobHandler): void {
    this.handlers.set(type, handler);
  }

  onModuleInit(): void {
    this.timer = setInterval(() => {
      void this.drain();
    }, POLL_INTERVAL_MS);
    this.timer.unref?.();
    // Pick up whatever was left behind by a previous process.
    setTimeout(() => void this.drain(), 50).unref?.();
  }

  async enqueue(type: string, payload: Record<string, unknown>): Promise<QueueJob> {
    await this.db.ready();
    const id = randomUUID();
    const row = await this.db.queryOne<JobRow>(
      `INSERT INTO job_record (id, type, payload, status, run_at)
       VALUES ($1, $2, $3, 'pending', now()) RETURNING *`,
      [id, type, JSON.stringify(payload)],
    );
    setImmediate(() => void this.drain());
    return this.mapRow(row!);
  }

  private mapRow(row: JobRow): QueueJob {
    let payload: Record<string, unknown> = {};
    try {
      payload = JSON.parse(row.payload || '{}') as Record<string, unknown>;
    } catch {
      payload = { raw: row.payload };
    }
    return {
      id: row.id,
      type: row.type,
      payload,
      status: row.status,
      attempts: Number(row.attempts),
      maxAttempts: Number(row.max_attempts),
      lastError: row.last_error,
      runAt: toIso(row.run_at) ?? new Date().toISOString(),
      createdAt: toIso(row.created_at) ?? new Date().toISOString(),
      finishedAt: toIso(row.finished_at),
    };
  }

  /** Puts jobs left in `running` by a dead worker back on the queue. */
  private async recover(): Promise<void> {
    if (this.recovered) return;
    this.recovered = true;
    try {
      const cutoff = new Date(Date.now() - RUNNING_TIMEOUT_SECONDS * 1000).toISOString();
      const rows = await this.db.query<{ id: string }>(
        `UPDATE job_record SET status = 'pending', locked_by = NULL, updated_at = now()
         WHERE status = 'running' AND updated_at < $1::timestamptz
         RETURNING id`,
        [cutoff],
      );
      if (rows.length > 0) this.logger.warn(`Recovered ${rows.length} interrupted job(s)`);
    } catch (error) {
      this.recovered = false;
      this.logger.warn(`Job recovery failed: ${(error as Error).message}`);
    }
  }

  private async claim(): Promise<JobRow[]> {
    return this.db.query<JobRow>(
      `UPDATE job_record
       SET status = 'running', locked_by = $1, attempts = attempts + 1, updated_at = now()
       WHERE id IN (
         SELECT id FROM job_record
         WHERE status = 'pending' AND run_at <= now()
         ORDER BY created_at ASC
         LIMIT $2
       )
       RETURNING *`,
      [this.workerId, BATCH_SIZE],
    );
  }

  private async drain(): Promise<void> {
    if (this.draining) return;
    this.draining = true;
    try {
      await this.db.ready();
      await this.recover();
      // One batch per tick keeps embedded PGlite from starving request traffic.
      const jobs = await this.claim();
      for (const row of jobs) {
        const job = this.mapRow(row);
        try {
          await this.handle(job);
          await this.db.query(
            `UPDATE job_record SET status = 'done', locked_by = NULL, last_error = NULL,
               updated_at = now(), finished_at = now()
             WHERE id = $1`,
            [job.id],
          );
          this.pushRecent({ ...job, status: 'done', finishedAt: new Date().toISOString() });
        } catch (error) {
          const message = (error as Error).message || 'Job failed';
          const exhausted = job.attempts >= job.maxAttempts;
          if (exhausted) {
            await this.db.query(
              `UPDATE job_record SET status = 'failed', locked_by = NULL, last_error = $2,
                 updated_at = now(), finished_at = now()
               WHERE id = $1`,
              [job.id, message.slice(0, 500)],
            );
          } else {
            // Linear backoff: 30s, 60s, ... before the next attempt.
            const delaySeconds = 30 * job.attempts;
            const runAt = new Date(Date.now() + delaySeconds * 1000).toISOString();
            await this.db.query(
              `UPDATE job_record SET status = 'pending', locked_by = NULL, last_error = $2,
                 run_at = $3::timestamptz, updated_at = now()
               WHERE id = $1`,
              [job.id, message.slice(0, 500), runAt],
            );
          }
          this.pushRecent({ ...job, status: 'failed', lastError: message, finishedAt: new Date().toISOString() });
          this.logger.warn(
            `Job ${job.type} failed (attempt ${job.attempts}/${job.maxAttempts}): ${message}`,
          );
        }
      }
    } catch (error) {
      this.logger.warn(`Queue drain failed: ${(error as Error).message}`);
    } finally {
      this.draining = false;
    }
  }

  private async handle(job: QueueJob): Promise<void> {
    const handler = this.handlers.get(job.type);
    if (handler) {
      await handler(job.payload);
      return;
    }
    switch (job.type) {
      case 'order.notification':
        this.logger.log(
          `[mail] ${String(job.payload.code ?? 'order')} → ${String(job.payload.email ?? 'customer')} (${String(job.payload.event ?? 'update')})`,
        );
        return;
      case 'catalog.reindex':
        this.logger.log(`[search] reindexed product ${String(job.payload.productId ?? 'bulk')}`);
        return;
      default:
        throw new Error(`No handler registered for job type "${job.type}"`);
    }
  }

  private pushRecent(job: QueueJob): void {
    this.recent.unshift(job);
    if (this.recent.length > 8) this.recent.pop();
  }

  async stats(): Promise<{
    pending: number;
    running: number;
    processed: number;
    failed: number;
    recent: QueueJob[];
  }> {
    await this.db.ready();
    const rows = await this.db.query<{ status: string; count: number }>(
      'SELECT status, COUNT(*)::int AS count FROM job_record GROUP BY status',
    );
    const counts: Record<string, number> = {};
    for (const row of rows) counts[row.status] = Number(row.count);
    return {
      pending: counts.pending ?? 0,
      running: counts.running ?? 0,
      processed: counts.done ?? 0,
      failed: counts.failed ?? 0,
      recent: this.recent,
    };
  }

  async failedJobs(limit = 10): Promise<QueueJob[]> {
    await this.db.ready();
    const rows = await this.db.query<JobRow>(
      `SELECT * FROM job_record WHERE status = 'failed'
       ORDER BY finished_at DESC NULLS LAST, created_at DESC LIMIT $1`,
      [limit],
    );
    return rows.map((row) => this.mapRow(row));
  }

  async retry(id: string): Promise<QueueJob | null> {
    await this.db.ready();
    const row = await this.db.queryOne<JobRow>(
      `UPDATE job_record SET status = 'pending', attempts = 0, last_error = NULL,
         run_at = now(), locked_by = NULL, finished_at = NULL, updated_at = now()
       WHERE id = $1 RETURNING *`,
      [id],
    );
    if (row) setImmediate(() => void this.drain());
    return row ? this.mapRow(row) : null;
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }
}
