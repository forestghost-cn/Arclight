import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { RedisService } from './redis.service';

const QUEUE_KEY = 'va:queue:jobs';

export interface QueueJob {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  createdAt: string;
  attempts?: number;
}

const MAX_ATTEMPTS = 3;

export type JobHandler = (payload: Record<string, unknown>) => Promise<void>;

@Injectable()
export class QueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(QueueService.name);
  private readonly handlers = new Map<string, JobHandler>();
  private timer: NodeJS.Timeout | null = null;
  private draining = false;
  private processed = 0;
  private failed = 0;
  private recent: Array<QueueJob & { status: 'processed' | 'failed'; finishedAt: string }> = [];

  constructor(private readonly store: RedisService) {}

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
    }, 2500);
    this.timer.unref?.();
  }

  async enqueue(type: string, payload: Record<string, unknown>): Promise<QueueJob> {
    const job: QueueJob = {
      id: randomUUID(),
      type,
      payload,
      createdAt: new Date().toISOString(),
    };
    await this.store.lpush(QUEUE_KEY, JSON.stringify(job));
    return job;
  }

  private async drain(): Promise<void> {
    if (this.draining) return;
    this.draining = true;
    try {
      for (let index = 0; index < 10; index += 1) {
        const raw = await this.store.lpop(QUEUE_KEY);
        if (!raw) break;
        let job: QueueJob;
        try {
          job = JSON.parse(raw) as QueueJob;
        } catch {
          continue;
        }
        try {
          await this.handle(job);
          this.processed += 1;
          this.pushRecent(job, 'processed');
        } catch (error) {
          this.failed += 1;
          const attempts = (job.attempts ?? 0) + 1;
          if (attempts < MAX_ATTEMPTS) {
            await this.store.lpush(QUEUE_KEY, JSON.stringify({ ...job, attempts }));
          }
          this.pushRecent({ ...job, attempts }, 'failed');
          this.logger.warn(
            `Job ${job.type} failed (attempt ${attempts}/${MAX_ATTEMPTS}): ${(error as Error).message}`,
          );
        }
      }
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
        this.logger.log(`[job] ${job.type}`);
    }
  }

  private pushRecent(job: QueueJob, status: 'processed' | 'failed'): void {
    this.recent.unshift({ ...job, status, finishedAt: new Date().toISOString() });
    if (this.recent.length > 8) this.recent.pop();
  }

  async stats(): Promise<{
    pending: number;
    processed: number;
    failed: number;
    recent: Array<QueueJob & { status: 'processed' | 'failed'; finishedAt: string }>;
  }> {
    return {
      pending: await this.store.llen(QUEUE_KEY),
      processed: this.processed,
      failed: this.failed,
      recent: this.recent,
    };
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }
}
