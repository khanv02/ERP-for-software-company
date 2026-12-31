import 'reflect-metadata';
import { existsSync } from 'node:fs';
import type { Server } from 'node:http';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { logInfo } from './common/observability/logger.js';
import { getJwtSecret } from './common/security/jwt-auth.guard.js';

if (!process.env.DATABASE_URL) {
  for (const candidate of [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../.env')]) {
    if (existsSync(candidate)) {
      process.loadEnvFile(candidate);
      break;
    }
  }
}

async function bootstrap() {
  getJwtSecret();
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();
  configureApp(app);

  const httpServer = app.getHttpServer() as Server;
  httpServer.requestTimeout = 20_000;
  httpServer.headersTimeout = 10_000;
  httpServer.keepAliveTimeout = 65_000;

  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port);
  logInfo('server.listening', { url: `http://localhost:${port}`, port });
}

void bootstrap();
