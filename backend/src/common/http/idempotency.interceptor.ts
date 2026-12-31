import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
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
const MAX_PAYLOAD_DEPTH = 32;

type IdemRecord =
  | { state: 'processing'; lockId?: string; payloadHash?: string }
  | { state: 'done'; statusCode: number; body: unknown; payloadHash?: string };

function isPlainEmptyObject(value: unknown): boolean {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  return Object.keys(value as Record<string, unknown>).length === 0;
}

function stableCanonicalize(value: unknown, depth = 0): unknown {
  if (depth > MAX_PAYLOAD_DEPTH) {
    throw new AppException(
      HttpStatus.BAD_REQUEST,
      'PAYLOAD_TOO_DEEP',
      `Request JSON nesting exceeds maximum depth of ${MAX_PAYLOAD_DEPTH}`,
    );
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stableCanonicalize(item, depth + 1));
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const normalized = Object.create(null) as Record<string, unknown>;
  for (const [k, v] of entries) {
    normalized[k] = stableCanonicalize(v, depth + 1);
  }
  return normalized;
}

export function computePayloadHash(body: unknown): string {
  // Normalize undefined, null, and empty {} identically so bodyless POST retries match
  const normalized =
    body === undefined || body === null || isPlainEmptyObject(body)
      ? null
      : stableCanonicalize(body, 0);
  const serialized = JSON.stringify(normalized) ?? 'null';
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
    const rawPath = (req.originalUrl ?? req.url ?? '').split('?')[0];
    const path = rawPath.replace(/\/+$/, '') || '/';
    const cacheKey = IDEM_KEY(userId, req.method, path, trimmedKey);
    const payloadHash = computePayloadHash(req.body);
    const processingRaw = JSON.stringify({
      state: 'processing',
      lockId: randomUUID(),
      payloadHash,
    } satisfies IdemRecord);

    const lock = await this.redis.setNx(cacheKey, processingRaw, IN_PROGRESS_TTL_SEC);

    if (lock === 'unavailable') {
      return next.handle();
    }

    if (lock === 'exists') {
      const record = await this.redis.getJson<IdemRecord>(cacheKey);
      if (record?.payloadHash && !hashesEqual(record.payloadHash, payloadHash)) {
        throw new AppException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'IDEMPOTENCY_PAYLOAD_MISMATCH',
          'Idempotency-Key was already used with a different request payload',
        );
      }
      if (record?.state === 'done') {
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
      catchError((err: unknown) => {
        const release =
          typeof this.redis.delIfEquals === 'function'
            ? this.redis.delIfEquals(cacheKey, processingRaw)
            : this.redis.del(cacheKey);
        return from(release).pipe(mergeMap(() => throwError(() => err)));
      }),
    );
  }
}
