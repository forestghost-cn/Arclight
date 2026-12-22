import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

interface RequestUser {
  email?: string;
  role?: string;
}

const accessLogger = new Logger('HTTP');

/**
 * Logs `/api` requests with method, path, status, duration and the acting user.
 * Static admin assets are skipped so the log stays searchable.
 */
export function accessLog(request: Request, response: Response, next: NextFunction): void {
  if (!request.path.startsWith('/api')) return next();
  const started = process.hrtime.bigint();
  response.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - started) / 1_000_000;
    const user = (request as Request & { user?: RequestUser }).user;
    const actor = user?.email ? ` user=${user.email}(${user.role ?? 'unknown'})` : ' user=anonymous';
    accessLogger.log(
      `${request.method} ${request.originalUrl} ${response.statusCode} ${durationMs.toFixed(0)}ms${actor}`,
    );
  });
  next();
}

/**
 * Single error envelope for every route. Server errors are logged with a stack
 * but never returned to the client, so credentials and SQL never leak.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exception');

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const response = context.getResponse<Response>();
    const request = context.getRequest<Request & { user?: RequestUser }>();

    const isHttp = exception instanceof HttpException;
    const status = isHttp ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = 'Internal server error';
    let error = 'Internal Server Error';

    if (isHttp) {
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
      } else if (body && typeof body === 'object') {
        const record = body as Record<string, unknown>;
        message = (record.message as string | string[] | undefined) ?? exception.message;
        error = (record.error as string | undefined) ?? exception.name;
      }
    }

    if (status >= 500) {
      const stack = exception instanceof Error ? exception.stack : undefined;
      this.logger.error(
        `${request.method} ${request.originalUrl} → ${status} user=${request.user?.email ?? 'anonymous'}`,
        stack,
      );
      message = 'Internal server error';
      error = 'Internal Server Error';
    } else if (status === 401 || status === 403) {
      this.logger.warn(
        `${request.method} ${request.originalUrl} → ${status} user=${request.user?.email ?? 'anonymous'}: ${String(message)}`,
      );
    }

    if (response.headersSent) return;
    response.status(status).json({
      statusCode: status,
      message,
      error,
      path: request.originalUrl,
      timestamp: new Date().toISOString(),
    });
  }
}
