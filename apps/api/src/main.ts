import 'reflect-metadata';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module';
import { config } from './config';
import { AllExceptionsFilter, accessLog } from './common/observability';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    // Payment callbacks verify an HMAC over the exact bytes the provider sent.
    rawBody: true,
    logger: ['error', 'warn', 'log'],
  });

  app.set('trust proxy', 1);
  app.use(cookieParser());
  app.use(accessLog);
  app.enableCors({ origin: config.corsOrigins, credentials: true });
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  app.setGlobalPrefix('api');

  const adminDir = config.adminDist;
  const indexFile = path.join(adminDir, 'index.html');
  if (fs.existsSync(indexFile)) {
    app.useStaticAssets(adminDir, {
      index: ['index.html'],
      setHeaders: (response, filePath) => {
        // Hashed assets are immutable; the HTML shell must always be revalidated
        // so a new build never points at stale chunk names.
        if (filePath.includes(`${path.sep}_next${path.sep}static${path.sep}`)) {
          response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        } else {
          response.setHeader('Cache-Control', 'no-cache');
        }
      },
    });
    app.use((request: Request, response: Response, next: NextFunction) => {
      if (request.method !== 'GET' && request.method !== 'HEAD') return next();
      if (request.path.startsWith('/api')) return next();
      // Missing assets must 404 instead of returning the SPA shell as JS/CSS.
      if (request.path.startsWith('/_next/') || path.extname(request.path) !== '') {
        return response.status(404).type('text/plain').send('Not found');
      }
      if (!request.accepts('html')) return next();
      response.setHeader('Cache-Control', 'no-cache');
      return response.sendFile(indexFile);
    });
    Logger.log(`Admin panel served from ${adminDir}`, 'Bootstrap');
  } else {
    Logger.warn(`Admin bundle not found at ${adminDir} — run "npm run build:admin"`, 'Bootstrap');
  }

  app.enableShutdownHooks();
  await app.listen(config.port, config.host);
  Logger.log(
    `Arclight API listening on http://${config.host}:${config.port} (db=${config.databaseUrl ? 'postgres' : 'pglite'}, redis=${config.redisUrl ? 'configured' : 'in-process'})`,
    'Bootstrap',
  );
}

void bootstrap().catch((error: Error) => {
  Logger.error(`Failed to start: ${error.message}`, error.stack, 'Bootstrap');
  process.exit(1);
});
