import assert from 'node:assert/strict';
import test from 'node:test';
import { FxService, REDIS_FX_KEY } from '../dist/common/infra/fx.service.js';
import { OutboxWorkerService } from '../dist/common/infra/outbox-worker.service.js';
import {
  parseBullMqConnection,
  toBullMqQueueConnection,
} from '../dist/common/queue/bullmq-connection.js';
import {
  buildOverdueArDigestText,
  BullMqService,
  getOutboxJobOptions,
} from '../dist/common/queue/bullmq.service.js';
import { HealthController } from '../dist/health.controller.js';

test('parseBullMqConnection parses redis/rediss URLs and returns null when disabled or invalid', () => {
  assert.equal(parseBullMqConnection(undefined), null);
  assert.equal(parseBullMqConnection('redis://localhost:6379', 'false'), null);
  assert.equal(parseBullMqConnection('http://localhost:6379'), null);
  assert.equal(parseBullMqConnection('not-a-url'), null);
  assert.equal(parseBullMqConnection('redis://localhost:6379/not-a-db'), null);
  assert.equal(parseBullMqConnection('redis://user:%E0%A4%A@localhost:6379'), null);

  const ipv6 = parseBullMqConnection('redis://[::1]:6379');
  assert.ok(ipv6);
  assert.equal(ipv6.host, '::1');

  const plain = parseBullMqConnection('redis://localhost:6380/2');
  assert.ok(plain);
  assert.equal(plain.host, 'localhost');
  assert.equal(plain.port, 6380);
  assert.equal(plain.db, 2);
  assert.equal(plain.maxRetriesPerRequest, null);
  assert.equal(plain.enableReadyCheck, false);
  assert.equal(plain.tls, undefined);

  const tls = parseBullMqConnection('rediss://user:pass%40word@redis.internal:6381/0');
  assert.ok(tls);
  assert.equal(tls.host, 'redis.internal');
  assert.equal(tls.port, 6381);
  assert.equal(tls.username, 'user');
  assert.equal(tls.password, 'pass@word');
  assert.equal(tls.db, 0);
  assert.deepEqual(tls.tls, {});

  const queueConn = toBullMqQueueConnection(plain);
  assert.equal(queueConn.enableOfflineQueue, false);
  assert.equal(queueConn.enableReadyCheck, true);
  assert.equal(queueConn.maxRetriesPerRequest, 1);
  assert.equal(plain.maxRetriesPerRequest, null);
});

test('getOutboxJobOptions assigns deterministic jobId, priority (invite > slack), and single attempt', () => {
  const invite = getOutboxJobOptions({
    id: 'evt-1',
    event_type: 'email.invite',
    attempt_count: 2,
  });
  const slack = getOutboxJobOptions({
    id: 'evt-2',
    event_type: 'slack.alert',
    attempt_count: 0,
  });

  assert.equal(invite.jobId, 'outbox-evt-1-2');
  assert.equal(invite.priority, 1);
  assert.equal(invite.attempts, 1);
  assert.equal(slack.jobId, 'outbox-evt-2-0');
  assert.equal(slack.priority, 5);
  assert.equal(slack.attempts, 1);
});

test('OutboxWorkerService.processOnce delegates to BullMQ when available and falls back inline when down (V15)', async () => {
  const event = {
    id: 'evt-1',
    event_type: 'email.invite',
    payload: { to: 'a@b.com', fullName: 'Alice', role: 'hr' },
    status: 'processing',
    attempt_count: 0,
    max_attempts: 5,
    request_id: 'req-1',
  };

  let sentInline = 0;
  let queued = 0;
  const outbox = {
    claimBatch: async () => [event],
    markDelivered: async () => {},
    scheduleRetry: async () => {},
    markDeadLetter: async () => {},
  };
  const notifications = {
    deliverInviteEmail: async () => {
      sentInline += 1;
      return { outcome: 'delivered' };
    },
    deliverSlackAlert: async () => ({ outcome: 'delivered' }),
  };

  // Fast path: BullMQ accepts job -> inline delivery must NOT run
  const bullUp = {
    isAvailable: () => true,
    enqueueOutboxEvent: async () => {
      queued += 1;
      return true;
    },
  };
  const workerFast = new OutboxWorkerService(outbox, notifications, bullUp);
  assert.equal(await workerFast.processOnce(), 1);
  assert.equal(queued, 1);
  assert.equal(sentInline, 0);

  // V15 fallback: BullMQ unavailable -> inline delivery runs immediately
  const bullDown = {
    isAvailable: () => false,
    enqueueOutboxEvent: async () => false,
  };
  const workerFallback = new OutboxWorkerService(outbox, notifications, bullDown);
  assert.equal(await workerFallback.processOnce(), 1);
  assert.equal(sentInline, 1);
});

test('BullMqService.runOverdueArDigest skips zero, deduplicates per day, and enqueues Slack summary', async () => {
  assert.equal(
    buildOverdueArDigestText({
      count: 2,
      totalUsd: 1500.5,
      maxDaysOverdue: 14,
      topCounterparties: ['Acme', 'Beta'],
    }),
    '[ERP] Overdue AR Digest: 2 invoice(s) totaling $1500.50 (oldest: 14 day(s) overdue). Top overdue: Acme, Beta.',
  );

  let overdueCount = 0;
  let enqueueShouldFail = false;
  const dedupKeys = new Set();
  const enqueued = [];
  let nudged = 0;

  const db = {
    async adminQuery() {
      return {
        rows: [
          {
            cnt: overdueCount,
            total_usd: overdueCount ? '2400.00' : '0',
            max_days_overdue: 12,
            top_counterparties: overdueCount ? ['Acme Corp'] : [],
          },
        ],
      };
    },
  };
  const redis = {
    async setNx(key) {
      if (dedupKeys.has(key)) return 'exists';
      dedupKeys.add(key);
      return 'acquired';
    },
    async del(key) {
      dedupKeys.delete(key);
    },
  };
  const outbox = {
    async enqueue(type, payload) {
      if (enqueueShouldFail) throw new Error('PG transient error');
      enqueued.push({ type, payload });
      return 'evt-digest-1';
    },
    nudge() {
      nudged += 1;
    },
  };

  const service = new BullMqService(db, redis, outbox, {}, {});

  // 0 overdue -> no-op
  assert.deepEqual(await service.runOverdueArDigest('2026-12-31'), { count: 0, enqueued: false });
  assert.equal(enqueued.length, 0);

  // Enqueue failure releases dedup key so BullMQ retries can deliver
  overdueCount = 2;
  enqueueShouldFail = true;
  await assert.rejects(() => service.runOverdueArDigest('2026-12-31'), /PG transient error/);
  assert.equal(dedupKeys.size, 0);

  // Retry succeeds and enqueues Slack digest once per day
  enqueueShouldFail = false;
  assert.deepEqual(await service.runOverdueArDigest('2026-12-31'), { count: 2, enqueued: true });
  assert.equal(enqueued.length, 1);
  assert.equal(enqueued[0].type, 'slack.alert');
  assert.match(enqueued[0].payload.text, /\$2400\.00/);
  assert.match(enqueued[0].payload.text, /Acme Corp/);
  assert.equal(nudged, 1);

  // Same-day repeat -> deduplicated
  assert.deepEqual(await service.runOverdueArDigest('2026-12-31'), { count: 2, enqueued: false });
  assert.equal(enqueued.length, 1);
});

test('HealthController skips bullmq.getQueueHealth when Redis is down', async () => {
  const prevEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'development';
  let bullChecked = false;
  try {
    const db = {
      async adminQuery() { return { rows: [] }; },
      getPoolStats: () => ({ app: { total: 1, idle: 1, waiting: 0 }, admin: { total: 1, idle: 1, waiting: 0 } }),
    };
    const redis = { ping: async () => 'down' };
    const lifecycle = {
      isDraining: () => false,
      getState: () => 'ready',
      getUptimeSec: () => 5,
      getEventLoopLagMs: () => 1.2,
    };
    const bullmq = {
      async getQueueHealth() {
        bullChecked = true;
        return { enabled: true, waiting: 0, active: 0, delayed: 0, failed: 0 };
      },
    };
    const controller = new HealthController(db, redis, lifecycle, undefined, bullmq);
    const body = await controller.ready();
    assert.equal(body.status, 'degraded');
    assert.equal(bullChecked, false);
    assert.equal('bullmq' in body, false);
  } finally {
    if (prevEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevEnv;
  }
});

test('FxService.refreshRates warms Redis and L1 cache for subsequent reads', async () => {
  const prevFetch = globalThis.fetch;
  const cacheWrites = [];
  const redis = {
    async getJson() {
      return null;
    },
    async setJson(key, value, ttl) {
      cacheWrites.push({ key, value, ttl });
    },
  };

  try {
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({ data: { rates: { VND: '26000.50', EUR: '0.910123' } } }),
        { status: 200 },
      );

    const fx = new FxService(redis);
    const refreshed = await fx.refreshRates();
    assert.ok(refreshed);
    assert.equal(refreshed.source, 'coinbase');
    assert.equal(refreshed.rates.VND, 26000.5);
    assert.equal(cacheWrites.length, 1);
    assert.equal(cacheWrites[0].key, REDIS_FX_KEY);
    assert.equal(cacheWrites[0].ttl, 600);

    // Subsequent getRates hits L1 cache without calling fetch again
    globalThis.fetch = async () => {
      throw new Error('fetch should not run on L1 hit');
    };
    const cached = await fx.getRates();
    assert.deepEqual(cached, refreshed);
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test('BullMqService processJob JOB_FX_WARM throws when upstream FX fails so retries fire', async () => {
  const fx = { refreshRates: async () => null };
  const service = new BullMqService({}, {}, {}, {}, fx);
  await assert.rejects(
    () => service.processJob({ id: 'j-1', name: 'fx.warm-cache', data: {} }),
    /FX upstream providers unavailable/,
  );
  // Queue not ready -> enqueueOutboxEvent returns false immediately (V15)
  assert.equal(await service.enqueueOutboxEvent({ id: 'e-1', event_type: 'slack.alert', payload: {}, status: 'processing', attempt_count: 0, max_attempts: 5, request_id: null }), false);
});
