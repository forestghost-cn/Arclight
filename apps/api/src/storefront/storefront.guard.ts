import { CanActivate, ExecutionContext, HttpException, Injectable } from '@nestjs/common';
import type { Request, Response } from 'express';
import { CacheService } from '../infra/cache.service';
import { ChannelsService } from '../channels/channels.service';
import { config } from '../config';

/**
 * Storefront-only limiter. It keeps its own bucket namespace and limit so public
 * traffic can never exhaust the budget of the admin API or of an API key.
 */
@Injectable()
export class StorefrontRateLimitGuard implements CanActivate {
  constructor(
    private readonly cache: CacheService,
    private readonly channels: ChannelsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const limit = config.storefront.rateLimitPerMinute;
    if (!Number.isFinite(limit) || limit <= 0) return true;

    const request = context.switchToHttp().getRequest<Request>();
    const response = context.switchToHttp().getResponse<Response>();
    const channel = this.channels.current();
    const ip = request.ip || request.socket?.remoteAddress || 'unknown';
    const bucket = `storefront:${channel?.code ?? 'default'}:${ip}`;

    response.setHeader('X-RateLimit-Limit', String(limit));
    const allowed = await this.cache.rateLimit(bucket, limit, 60);
    if (!allowed) {
      response.setHeader('Retry-After', '60');
      throw new HttpException(
        'Storefront rate limit exceeded. Try again in a minute.',
        429,
      );
    }
    return true;
  }
}
