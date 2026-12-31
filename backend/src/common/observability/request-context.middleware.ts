import { randomUUID } from 'node:crypto';
import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { logInfo } from './logger.js';
import { runWithRequestContext } from './request-context.js';

const REQUEST_ID_RE = /^[A-Za-z0-9._-]{1,64}$/;

export function normalizeRequestId(raw: unknown): string {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (REQUEST_ID_RE.test(trimmed)) {
      return trimmed;
    }
  }
  return randomUUID();
}

export function requestContextHandler(req: Request, res: Response, next: NextFunction): void {
  const requestId = normalizeRequestId(req.headers['x-request-id']);
  const startNs = process.hrtime.bigint();
  const state = {
    requestId,
    startNs,
    dbQueryCount: 0,
    dbDurationMs: 0,
  };
  let logged = false;

  res.setHeader('X-Request-Id', requestId);

  const emitAccessLog = (aborted: boolean) => {
    if (logged) return;
    logged = true;
    const durationMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
    const path = (req.originalUrl ?? req.url ?? '').split('?')[0];

    if (!aborted && path === '/health/live' && res.statusCode === 200 && durationMs <= 250) {
      return;
    }

    logInfo('http.request', {
      method: req.method,
      path,
      statusCode: res.statusCode,
      durationMs: Math.round(durationMs * 100) / 100,
      dbQueryCount: state.dbQueryCount,
      dbDurationMs: Math.round(state.dbDurationMs * 100) / 100,
      ...(aborted ? { aborted: true } : {}),
    });
  };

  runWithRequestContext(state, () => {
    res.on('finish', () => emitAccessLog(false));
    res.on('close', () => {
      if (!res.writableEnded) emitAccessLog(true);
    });
    next();
  });
}

@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction): void {
    requestContextHandler(req, res, next);
  }
}
