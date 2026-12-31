import type { RedisOptions } from 'bullmq';

/**
 * Parse `REDIS_URL` (`redis://` or `rediss://`) into a standalone BullMQ `RedisOptions` object
 * isolated from `RedisService`'s fast-fail `ioredis@6` socket (`maxRetriesPerRequest: 1`).
 * BullMQ workers require `maxRetriesPerRequest: null` for blocking `BZPOPMIN` commands.
 */
export function parseBullMqConnection(
  redisUrl: string | undefined = process.env.REDIS_URL,
  enabledFlag: string | undefined = process.env.BULLMQ_ENABLED,
): RedisOptions | null {
  if (enabledFlag?.trim().toLowerCase() === 'false') {
    return null;
  }

  const trimmed = redisUrl?.trim();
  if (!trimmed) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'redis:' && parsed.protocol !== 'rediss:') {
    return null;
  }

  const port = parsed.port ? Number(parsed.port) : 6379;
  if (!Number.isInteger(port) || port <= 0 || port > 65_535) {
    return null;
  }

  const rawDb = parsed.pathname.replace(/^\/+/, '');
  let db: number | undefined;
  if (rawDb.length > 0) {
    const parsedDb = Number(rawDb);
    if (!Number.isInteger(parsedDb) || parsedDb < 0) {
      return null;
    }
    db = parsedDb;
  }

  const rawHost = (parsed.hostname || '127.0.0.1').replace(/^\[|\]$/g, '');

  const options: RedisOptions = {
    host: rawHost,
    port,
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    connectTimeout: 2_000,
    retryStrategy: (times: number) => Math.min(times * 500, 15_000),
  };

  try {
    if (parsed.username) {
      options.username = decodeURIComponent(parsed.username);
    }
    if (parsed.password) {
      options.password = decodeURIComponent(parsed.password);
    }
  } catch {
    return null;
  }

  if (db !== undefined) {
    options.db = db;
  }
  if (parsed.protocol === 'rediss:') {
    options.tls = {};
  }

  return options;
}

/**
 * Derive a fast-fail Redis connection config for BullMQ `Queue` producers so
 * `queue.add()` / `getJobCounts()` fail immediately when Redis is down instead
 * of buffering ghost jobs in RAM (leaving `maxRetriesPerRequest: null` on `Worker`).
 * Keeps `enableReadyCheck: true` so Redis AOF `LOADING` on boot resolves cleanly.
 */
export function toBullMqQueueConnection(workerConn: RedisOptions): RedisOptions {
  return {
    ...workerConn,
    enableOfflineQueue: false,
    enableReadyCheck: true,
    maxRetriesPerRequest: 1,
  };
}
