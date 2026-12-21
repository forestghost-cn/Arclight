import { Injectable } from '@nestjs/common';
import { RedisService } from './redis.service';

/**
 * Cache-aside helper. Every cached key embeds a version counter so a single
 * increment invalidates a whole logical group (catalogue, dashboard, ...).
 */
@Injectable()
export class CacheService {
  constructor(private readonly store: RedisService) {}

  private versionKey(scope: string): string {
    return `va:version:${scope}`;
  }

  async version(scope: string): Promise<number> {
    const key = this.versionKey(scope);
    const existing = await this.store.get(key);
    if (existing) return Number(existing);
    await this.store.set(key, '1');
    return 1;
  }

  async bump(scope: string): Promise<void> {
    await this.store.incr(this.versionKey(scope));
  }

  async get<T>(key: string): Promise<T | null> {
    const raw = await this.store.get(key);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async set(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    await this.store.set(key, JSON.stringify(value), ttlSeconds);
  }

  async remember<T>(key: string, ttlSeconds: number, producer: () => Promise<T>): Promise<T> {
    const cached = await this.get<T>(key);
    if (cached !== null) return cached;
    const value = await producer();
    await this.set(key, value, ttlSeconds);
    return value;
  }

  async rateLimit(bucket: string, limit: number, windowSeconds: number): Promise<boolean> {
    const count = await this.store.incr(`va:rate:${bucket}`, windowSeconds);
    return count <= limit;
  }
}
