import { createHash, timingSafeEqual } from 'node:crypto';
import {
  type CallHandler,
  type ExecutionContext,
  HttpStatus,
  Inject,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import type { Response } from 'express';
import { from, type Observable, of, throwError } from 'rxjs';
import { catchError, mergeMap } from 'rxjs/operators';
import type { AuthenticatedRequest } from '../security/auth.types.js';
import { AppException } from './errors.js';
import { IDEM_KEY, RedisService } from '../infra/redis.service.js';

const IN_PROGRESS_TTL_SEC = 30;
const REPLAY_TTL_SEC = 86_400; // 24h
const MAX_KEY_LENGTH = 128;

type IdemRecord =
  | { state: 'processing'; payloadHash?: string }
  | { state: 'done'; statusCode: number; body: unknown; payloadHash?: string };

function stableCanonicalize(value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(stableCanonicalize);
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  const normalized: Record<string, unknown> = {};
  for (const [k, v] of entries) {
    normalized[k] = stableCanonicalize(v);
  }
  return normalized;
}

export function computePayloadHash(body: unknown): string {
  const serialized = JSON.stringify(stableCanonicalize(body ?? null)) ?? 'null';
  return createHash('sha256').update(serialized).digest('hex');
}

function hashesEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(@Inject(RedisService) private readonly redis: RedisService) {}

  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    const http = context.switchToHttp();
    const req = http.getRequest<AuthenticatedRequest>();
    const res = http.getResponse<Response>();

    const rawHeader = req.headers['idempotency-key'];
    if (rawHeader === undefined) {
      return next.handle();
    }

    const trimmedKey = Array.isArray(rawHeader) ? '' : rawHeader.trim();
    if (Array.isArray(rawHeader) || trimmedKey.length === 0 || trimmedKey.length > MAX_KEY_LENGTH) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'INVALID_IDEMPOTENCY_KEY',
        'Idempotency-Key must be a non-empty string up to 128 characters',
      );
    }

    const userId = req.user?.id ?? 'anon';
    const path = (req.originalUrl ?? req.url ?? '').split('?')[0];
    const cacheKey = IDEM_KEY(userId, req.method, path, trimmedKey);
    const payloadHash = computePayloadHash(req.body);

    const lock = await this.redis.setNx(
      cacheKey,
      JSON.stringify({ state: 'processing', payloadHash } satisfies IdemRecord),
      IN_PROGRESS_TTL_SEC,
    );

    if (lock === 'unavailable') {
      return next.handle();
    }

    if (lock === 'exists') {
      const record = await this.redis.getJson<IdemRecord>(cacheKey);
      if (record?.state === 'done') {
        if (record.payloadHash && !hashesEqual(record.payloadHash, payloadHash)) {
          throw new AppException(
            HttpStatus.UNPROCESSABLE_ENTITY,
            'IDEMPOTENCY_PAYLOAD_MISMATCH',
            'Idempotency-Key was already used with a different request payload',
          );
        }
        res.status(record.statusCode);
        res.setHeader('Idempotency-Replayed', 'true');
        return of(record.body);
      }
      throw new AppException(
        HttpStatus.CONFLICT,
        'IDEMPOTENCY_IN_PROGRESS',
        'A request with this Idempotency-Key is already in progress',
      );
    }

    return next.handle().pipe(
      mergeMap(async (body: unknown) => {
        await this.redis.setJson(
          cacheKey,
          { state: 'done', statusCode: res.statusCode, body, payloadHash } satisfies IdemRecord,
          REPLAY_TTL_SEC,
        );
        return body;
      }),
      catchError((err: unknown) =>
        from(this.redis.del(cacheKey)).pipe(
          mergeMap(() => throwError(() => err)),
        ),
      ),
    );
  }
}
