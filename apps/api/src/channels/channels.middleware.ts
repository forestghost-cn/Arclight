import { Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { ChannelsService, type ChannelContext } from './channels.service';

/**
 * Resolves the active channel for every API request from the `x-channel-code`
 * header or the `channel` query parameter, then exposes it through
 * AsyncLocalStorage for the guards, services and cache keys downstream.
 */
@Injectable()
export class ChannelMiddleware implements NestMiddleware {
  constructor(private readonly channels: ChannelsService) {}

  async use(request: Request, response: Response, next: NextFunction): Promise<void> {
    if (!request.path.startsWith('/api') || request.method === 'OPTIONS') {
      next();
      return;
    }

    const header = request.headers['x-channel-code'];
    const query = request.query.channel;
    const reference =
      typeof header === 'string' ? header : typeof query === 'string' ? query : null;

    try {
      const channel = await this.channels.resolve(reference);
      (request as Request & { channel?: ChannelContext }).channel = channel;
      this.channels.runWith(channel, () => next());
    } catch (error) {
      // Middleware errors bypass the Nest exception filter, so mirror its shape.
      response.status(400).json({
        statusCode: 400,
        message: error instanceof Error ? error.message : 'Unknown channel',
        error: 'Bad Request',
        path: request.originalUrl,
        timestamp: new Date().toISOString(),
      });
    }
  }
}
