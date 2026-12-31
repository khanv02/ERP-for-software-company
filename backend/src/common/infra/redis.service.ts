import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Redis } from 'ioredis';

const SESSION_REVOCATION_TTL_SEC = 7 * 24 * 60 * 60; // 7 days (matches JWT lifetime)

export type CacheDomain = 'finance' | 'hr' | 'projects' | 'search';

const ALL_REPORT_DOMAINS: readonly CacheDomain[] = ['finance', 'hr', 'projects'];
const ALL_CACHE_DOMAINS: readonly CacheDomain[] = ['finance', 'hr', 'projects', 'search'];

const DOMAIN_VERSION_KEY: Record<CacheDomain, string> = {
  finance: 'ver:finance',
  hr: 'ver:hr',
  projects: 'ver:projects',
  search: 'ver:search',
};

const INCR_WITH_TTL_LUA = `
local count = redis.call('INCR', KEYS[1])
local pttl = redis.call('PTTL', KEYS[1])
if count == 1 or pttl < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  pttl = tonumber(ARGV[1])
end
return {count, pttl}
`;

const DEL_IF_EQUALS_LUA = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
end
return 0
`;

export const AUTH_PROFILE_KEY = (userId: string) => `auth:profile:${userId}`;
export const COMPANY_SETTINGS_KEY = 'settings:company';
export const AUTH_FAIL_KEY = (email: string) => `auth:fail:${email}`;
export const IDEM_KEY = (userId: string, method: string, path: string, key: string) =>
  `idem:${userId}:${method}:${path}:${key}`;

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly client: Redis | null;

  constructor() {
    const url = process.env.REDIS_URL?.trim();
    if (!url) {
      this.client = null;
      return;
    }

    this.client = new Redis(url, {
      lazyConnect: true,
      connectTimeout: 2000,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      retryStrategy: (times: number) => Math.min(times * 500, 15_000),
    });

    this.client.on('error', () => {
      // Degrade gracefully when Redis is temporarily unavailable
    });
  }

  private async ensureConnected(): Promise<Redis | null> {
    if (!this.client) return null;
    if (this.client.status === 'wait') {
      try {
        await this.client.connect();
      } catch {
        return null;
      }
    }
    return this.client.status === 'ready' ? this.client : null;
  }

  async getString(key: string): Promise<string | null> {
    const client = await this.ensureConnected();
    if (!client) return null;
    try {
      return await client.get(key);
    } catch {
      return null;
    }
  }

  async setString(key: string, value: string, ttlSec: number): Promise<void> {
    const client = await this.ensureConnected();
    if (!client) return;
    try {
      await client.set(key, value, 'EX', Math.max(1, Math.ceil(ttlSec)));
    } catch {
      // Ignore cache write errors
    }
  }

  async setNx(
    key: string,
    value: string,
    ttlSec: number,
  ): Promise<'acquired' | 'exists' | 'unavailable'> {
    const client = await this.ensureConnected();
    if (!client) return 'unavailable';
    try {
      const result = await client.set(key, value, 'EX', Math.max(1, Math.ceil(ttlSec)), 'NX');
      return result === 'OK' ? 'acquired' : 'exists';
    } catch {
      return 'unavailable';
    }
  }

  async incrWithTtl(
    key: string,
    ttlMs: number,
  ): Promise<{ count: number; ttlMs: number } | null> {
    const client = await this.ensureConnected();
    if (!client) return null;
    try {
      const safeTtlMs = Math.max(1, Math.ceil(ttlMs));
      const res = await client.eval(INCR_WITH_TTL_LUA, 1, key, safeTtlMs);
      if (!Array.isArray(res) || res.length < 2) return null;
      const count = Number(res[0]);
      const remainingTtlMs = Number(res[1]);
      if (!Number.isFinite(count) || !Number.isFinite(remainingTtlMs)) return null;
      return { count, ttlMs: Math.max(0, remainingTtlMs) };
    } catch {
      return null;
    }
  }

  async getJson<T>(key: string): Promise<T | null> {
    const raw = await this.getString(key);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async setJson(key: string, value: unknown, ttlSec: number): Promise<void> {
    try {
      await this.setString(key, JSON.stringify(value), ttlSec);
    } catch {
      // Ignore cache write errors
    }
  }

  async del(key: string): Promise<void> {
    const client = await this.ensureConnected();
    if (!client) return;
    try {
      await client.del(key);
    } catch {
      // Ignore cache delete errors
    }
  }

  /** Atomically delete a key only if its current string value matches `expected`. */
  async delIfEquals(key: string, expected: string): Promise<void> {
    const client = await this.ensureConnected();
    if (!client) return;
    try {
      await client.eval(DEL_IF_EQUALS_LUA, 1, key, expected);
    } catch {
      // Ignore lock release errors
    }
  }

  async delMany(keys: readonly string[]): Promise<void> {
    if (keys.length === 0) return;
    const client = await this.ensureConnected();
    if (!client) return;
    try {
      await client.del(...keys);
    } catch {
      // Ignore cache delete errors
    }
  }

  async getReportsVersion(...domains: CacheDomain[]): Promise<string> {
    const target = domains.length > 0 ? domains : ALL_REPORT_DOMAINS;
    const client = await this.ensureConnected();
    if (!client) return '0';
    try {
      const vals = await client.mget(...target.map((d) => DOMAIN_VERSION_KEY[d]));
      return vals.map((v) => v ?? '0').join(':');
    } catch {
      return '0';
    }
  }

  async bumpReportsVersion(...domains: CacheDomain[]): Promise<void> {
    const target = domains.length > 0 ? domains : ALL_CACHE_DOMAINS;
    const client = await this.ensureConnected();
    if (!client) return;
    try {
      const pipe = client.pipeline();
      for (const d of target) {
        pipe.incr(DOMAIN_VERSION_KEY[d]);
      }
      await pipe.exec();
    } catch {
      // Ignore cache version bump errors
    }
  }

  async invalidateAuthProfile(userId: string): Promise<void> {
    await this.del(AUTH_PROFILE_KEY(userId));
  }

  /**
   * Revoke all JWT sessions issued before `revokedBeforeMs` (millisecond precision).
   */
  async revokeUserSessions(userId: string, revokedBeforeMs = Date.now()): Promise<void> {
    const client = await this.ensureConnected();
    if (!client) return;
    try {
      await client.set(
        `revoked:user:${userId}`,
        String(Math.floor(revokedBeforeMs)),
        'EX',
        SESSION_REVOCATION_TTL_SEC,
      );
    } catch {
      // Ignore Redis write failure
    }
  }

  async getUserRevokedBefore(userId: string): Promise<number | null> {
    const client = await this.ensureConnected();
    if (!client) return null;
    try {
      const raw = await client.get(`revoked:user:${userId}`);
      if (!raw) return null;
      const parsed = Number(raw);
      return Number.isFinite(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  /**
   * Revoke a single JWT session token by its `jti` claim for its remaining lifetime.
   */
  async revokeTokenJti(jti: string, ttlSec: number): Promise<void> {
    const client = await this.ensureConnected();
    if (!client) return;
    try {
      await client.set(
        `revoked:jti:${jti}`,
        '1',
        'EX',
        Math.max(1, Math.ceil(ttlSec)),
      );
    } catch {
      // Ignore Redis write failure
    }
  }

  async isTokenJtiRevoked(jti: string): Promise<boolean> {
    const client = await this.ensureConnected();
    if (!client) return false;
    try {
      return (await client.exists(`revoked:jti:${jti}`)) > 0;
    } catch {
      return false;
    }
  }

  async ping(): Promise<'up' | 'disabled' | 'down'> {
    if (!this.client) return 'disabled';
    try {
      const client = await this.ensureConnected();
      if (!client) return 'down';
      const reply = await client.ping();
      return reply === 'PONG' ? 'up' : 'down';
    } catch {
      return 'down';
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (!this.client) return;
    try {
      if (this.client.status === 'ready' || this.client.status === 'connecting') {
        await this.client.quit();
      } else {
        this.client.disconnect();
      }
    } catch {
      this.client.disconnect();
    }
  }
}
