import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import Redis from 'ioredis';
import { config } from '../config';

type MemoryEntry = { value: string; expiresAt: number };

/** Upper bound for the in-process store so a busy instance cannot grow unbounded. */
const MEMORY_MAX_KEYS = 5000;

export interface StoreStatus {
  mode: 'redis' | 'memory';
  connected: boolean;
  lastError: string | null;
}

/**
 * Thin cache/queue abstraction. Uses Redis when REDIS_URL is configured and
 * transparently degrades to an in-process store when it is missing or unreachable.
 */
@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client: Redis | null = null;
  private readonly memory = new Map<string, MemoryEntry>();
  private readonly lists = new Map<string, string[]>();
  private mode: 'redis' | 'memory' = 'memory';
  private lastError: string | null = null;

  async onModuleInit(): Promise<void> {
    if (!config.redisUrl) {
      this.logger.log('REDIS_URL not set — using in-process cache and queue');
      return;
    }
    const client = new Redis(config.redisUrl, {
      lazyConnect: true,
      connectTimeout: 4000,
      maxRetriesPerRequest: 1,
      retryStrategy: (attempt) => Math.min(attempt * 500, 5000),
    });
    client.on('error', (error) => {
      this.lastError = error.message;
    });
    client.on('ready', () => {
      this.mode = 'redis';
      this.lastError = null;
      this.logger.log('Connected to Redis');
    });
    client.on('end', () => {
      if (this.mode === 'redis') this.mode = 'memory';
    });
    try {
      await client.connect();
      await client.ping();
      this.client = client;
      this.mode = 'redis';
      this.lastError = null;
    } catch (error) {
      this.lastError = (error as Error).message;
      this.mode = 'memory';
      client.disconnect();
      this.client = null;
      this.logger.warn('Redis unavailable — falling back to in-process store');
    }
  }

  private async run<T>(redisOp: () => Promise<T>, memoryOp: () => T): Promise<T> {
    if (this.client && this.mode === 'redis') {
      try {
        return await redisOp();
      } catch (error) {
        this.mode = 'memory';
        this.lastError = (error as Error).message;
        this.logger.warn(`Redis command failed, switching to memory: ${this.lastError}`);
      }
    }
    return memoryOp();
  }

  private readMemory(key: string): string | null {
    const entry = this.memory.get(key);
    if (!entry) return null;
    if (entry.expiresAt < Date.now()) {
      this.memory.delete(key);
      return null;
    }
    return entry.value;
  }

  /** Drops expired keys, then the oldest ones, once the store grows past its cap. */
  private pruneMemory(): void {
    if (this.memory.size <= MEMORY_MAX_KEYS) return;
    const now = Date.now();
    for (const [key, entry] of this.memory) {
      if (entry.expiresAt < now) this.memory.delete(key);
    }
    for (const key of this.memory.keys()) {
      if (this.memory.size <= MEMORY_MAX_KEYS) break;
      this.memory.delete(key);
    }
  }

  async get(key: string): Promise<string | null> {
    return this.run(
      () => this.client!.get(key),
      () => this.readMemory(key),
    );
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    await this.run(
      async () => {
        if (ttlSeconds) await this.client!.set(key, value, 'EX', ttlSeconds);
        else await this.client!.set(key, value);
      },
      () => {
        this.memory.set(key, {
          value,
          expiresAt: ttlSeconds ? Date.now() + ttlSeconds * 1000 : Number.MAX_SAFE_INTEGER,
        });
        this.pruneMemory();
      },
    );
  }

  async del(key: string): Promise<void> {
    await this.run(
      () => this.client!.del(key).then(() => undefined),
      () => {
        this.memory.delete(key);
      },
    );
  }

  async incr(key: string, ttlSeconds?: number): Promise<number> {
    return this.run(
      async () => {
        const value = await this.client!.incr(key);
        if (ttlSeconds && value === 1) await this.client!.expire(key, ttlSeconds);
        return value;
      },
      () => {
        const current = Number(this.readMemory(key) || '0') + 1;
        const existing = this.memory.get(key);
        this.memory.set(key, {
          value: String(current),
          expiresAt:
            existing?.expiresAt ??
            (ttlSeconds ? Date.now() + ttlSeconds * 1000 : Number.MAX_SAFE_INTEGER),
        });
        this.pruneMemory();
        return current;
      },
    );
  }

  async lpush(key: string, value: string): Promise<void> {
    await this.run(
      () => this.client!.lpush(key, value).then(() => undefined),
      () => {
        const list = this.lists.get(key) ?? [];
        list.unshift(value);
        this.lists.set(key, list);
      },
    );
  }

  async lpop(key: string): Promise<string | null> {
    return this.run(
      () => this.client!.lpop(key),
      () => {
        const list = this.lists.get(key) ?? [];
        const value = list.shift() ?? null;
        if (list.length === 0) this.lists.delete(key);
        else this.lists.set(key, list);
        return value;
      },
    );
  }

  async llen(key: string): Promise<number> {
    return this.run(
      () => this.client!.llen(key),
      () => (this.lists.get(key) ?? []).length,
    );
  }

  async ping(): Promise<boolean> {
    if (!this.client || this.mode !== 'redis') return false;
    try {
      return (await this.client.ping()) === 'PONG';
    } catch {
      this.mode = 'memory';
      return false;
    }
  }

  status(): StoreStatus {
    return {
      mode: this.mode,
      connected: this.mode === 'redis',
      lastError: this.lastError,
    };
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client) await this.client.quit().catch(() => undefined);
  }
}
