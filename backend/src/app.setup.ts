import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { requestContextHandler } from './common/observability/request-context.middleware.js';

export function configureApp(app: INestApplication): void {
  const expressApp = app.getHttpAdapter().getInstance() as {
    disable: (setting: string) => void;
    set: (setting: string, val: unknown) => void;
  };
  expressApp.disable('x-powered-by');
  if (process.env.TRUST_PROXY === 'true' || process.env.NODE_ENV === 'production') {
    expressApp.set('trust proxy', 1);
  }
  // Mount request correlation BEFORE helmet/cors/body parsers so 400/413/preflight requests get X-Request-Id + logs
  app.use(requestContextHandler);
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith('/api/docs')) {
      res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    }
    next();
  });
  app.use(cookieParser());
  app.setGlobalPrefix('api/v1', { exclude: ['', 'health', 'health/live', 'health/ready'] });

  app.enableCors({
    origin: process.env.FRONTEND_URL || 'http://localhost:3000',
    credentials: true,
    exposedHeaders: ['Idempotency-Replayed', 'X-Request-Id'],
  });

  if (process.env.NODE_ENV !== 'production' || process.env.ENABLE_SWAGGER === 'true') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('ERP for Software Companies API')
      .setDescription(
        'Standalone PostgreSQL 16 + Redis ERP API for HR, Projects, Double-Entry Accounting, and Reporting.',
      )
      .setVersion('2.0')
      .addCookieAuth('erp_session')
      .addBearerAuth()
      .build();

    const swaggerDocument = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, swaggerDocument);
  }
}
