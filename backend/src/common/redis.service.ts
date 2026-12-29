import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Redis } from 'ioredis';

const SESSION_REVOCATION_TTL_SEC = 7 * 24 * 60 * 60; // 7 days (matches JWT lifetime)
const REPORTS_VERSION_KEY = 'reports:version';

const INCR_WITH_TTL_LUA = `
local count = redis.call('INCR', KEYS[1])
local pttl = redis.call('PTTL', KEYS[1])
if count == 1 or pttl < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  pttl = tonumber(ARGV[1])
end
return {count, pttl}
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

  async getReportsVersion(): Promise<string> {
    return (await this.getString(REPORTS_VERSION_KEY)) ?? '0';
  }

  async bumpReportsVersion(): Promise<void> {
    const client = await this.ensureConnected();
    if (!client) return;
    try {
      await client.incr(REPORTS_VERSION_KEY);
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
