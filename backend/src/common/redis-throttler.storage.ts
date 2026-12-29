import { Inject, Injectable } from '@nestjs/common';
import type { ThrottlerStorage } from '@nestjs/throttler';
import { RedisService } from './redis.service.js';

interface FallbackEntry {
  count: number;
  expiresAt: number;
}

const FALLBACK_PRUNE_THRESHOLD = 1000;

function toRecord(count: number, ttlMs: number, limit: number) {
  const timeToExpire = Math.max(0, Math.ceil(ttlMs / 1000));
  const isBlocked = count > limit;
  return {
    totalHits: count,
    timeToExpire,
    isBlocked,
    timeToBlockExpire: isBlocked ? Math.max(1, timeToExpire) : 0,
  };
}

@Injectable()
export class RedisThrottlerStorage implements ThrottlerStorage {
  private readonly fallback = new Map<string, FallbackEntry>();

  constructor(@Inject(RedisService) private readonly redis: RedisService) {}

  // shortcut: fixed window reuses ttl for block duration; add a dedicated block key if a route ever sets blockDuration != ttl.
  async increment(
    key: string,
    ttl: number,
    limit: number,
    _blockDuration: number,
    throttlerName: string,
  ) {
    const storageKey = `throttle:${throttlerName}:${key}`;
    const fromRedis = await this.redis.incrWithTtl(storageKey, ttl);
    if (fromRedis) {
      return toRecord(fromRedis.count, fromRedis.ttlMs, limit);
    }

    const now = Date.now();
    if (this.fallback.size > FALLBACK_PRUNE_THRESHOLD) {
      for (const [k, entry] of this.fallback) {
        if (entry.expiresAt <= now) this.fallback.delete(k);
      }
    }

    const existing = this.fallback.get(storageKey);
    const entry =
      existing && existing.expiresAt > now
        ? { count: existing.count + 1, expiresAt: existing.expiresAt }
        : { count: 1, expiresAt: now + ttl };
    this.fallback.set(storageKey, entry);
    return toRecord(entry.count, entry.expiresAt - now, limit);
  }
}
