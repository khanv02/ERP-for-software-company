import assert from 'node:assert/strict';
import test from 'node:test';
import { HttpStatus } from '@nestjs/common';
import jwt from 'jsonwebtoken';
import { firstValueFrom, of } from 'rxjs';
import { handlePgError } from '../dist/common/http/errors.js';
import {
  computePayloadHash,
  IdempotencyInterceptor,
} from '../dist/common/http/idempotency.interceptor.js';
import { OutboxWorkerService } from '../dist/common/infra/outbox-worker.service.js';
import { computeNextBackoffSec } from '../dist/common/infra/outbox.service.js';
import { JwtAuthGuard } from '../dist/common/security/jwt-auth.guard.js';
import { HealthController } from '../dist/health.controller.js';
import { AuthService } from '../dist/modules/auth/auth.service.js';

const USER_A = '11111111-1111-4111-8111-111111111101';
const TEST_SECRET = 'test-secret-key-at-least-16-chars';

function makeContext(req, res) {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => req,
      getResponse: () => res,
    }),
  };
}

function makeRes() {
  return {
    statusCode: 200,
    headers: {},
    status(code) {
      this.statusCode = code;
      return this;
    },
    setHeader(k, v) {
      this.headers[k] = v;
    },
  };
}

test('computePayloadHash is invariant to object key order and ignores undefined values', () => {
  const h1 = computePayloadHash({ a: 1, b: { y: 2, x: 3 }, skip: undefined });
  const h2 = computePayloadHash({ b: { x: 3, y: 2 }, a: 1 });
  const h3 = computePayloadHash({ a: 2, b: { x: 3, y: 2 } });

  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
});

test('IdempotencyInterceptor replays matching payload, rejects mismatch (422), and blocks in-progress (409)', async () => {
  const store = new Map();
  const redis = {
    async setNx(key, val) {
      if (store.has(key)) return 'exists';
      store.set(key, val);
      return 'acquired';
    },
    async getJson(key) {
      const raw = store.get(key);
      return raw ? JSON.parse(raw) : null;
    },
    async setJson(key, val) {
      store.set(key, JSON.stringify(val));
    },
    async del(key) {
      store.delete(key);
    },
  };

  const interceptor = new IdempotencyInterceptor(redis);
  const req1 = {
    user: { id: USER_A },
    method: 'POST',
    originalUrl: '/api/v1/invoices',
    headers: { 'idempotency-key': 'idem-key-1' },
    body: { amount: 100, note: 'A' },
  };
  const res1 = makeRes();
  res1.statusCode = 201;

  const first$ = await interceptor.intercept(makeContext(req1, res1), {
    handle: () => of({ data: { id: 'inv-1' } }),
  });
  const firstOut = await firstValueFrom(first$);
  assert.deepEqual(firstOut, { data: { id: 'inv-1' } });

  // Same key, reordered keys -> replay
  const reqReplay = {
    ...req1,
    body: { note: 'A', amount: 100 },
  };
  const resReplay = makeRes();
  const replay$ = await interceptor.intercept(makeContext(reqReplay, resReplay), {
    handle: () => {
      throw new Error('handler must not run on replay');
    },
  });
  assert.deepEqual(await firstValueFrom(replay$), { data: { id: 'inv-1' } });
  assert.equal(resReplay.statusCode, 201);
  assert.equal(resReplay.headers['Idempotency-Replayed'], 'true');

  // Same key, mutated body -> 422
  const reqMismatch = {
    ...req1,
    body: { amount: 500, note: 'A' },
  };
  await assert.rejects(
    () => interceptor.intercept(makeContext(reqMismatch, makeRes()), { handle: () => of({}) }),
    (err) => err.getStatus?.() === HttpStatus.UNPROCESSABLE_ENTITY && err.code === 'IDEMPOTENCY_PAYLOAD_MISMATCH',
  );

  // In-progress lock -> 409
  const reqBusy = {
    ...req1,
    headers: { 'idempotency-key': 'idem-busy' },
  };
  const busyKey = `idem:${USER_A}:POST:/api/v1/invoices:idem-busy`;
  store.set(busyKey, JSON.stringify({ state: 'processing', payloadHash: computePayloadHash(reqBusy.body) }));
  await assert.rejects(
    () => interceptor.intercept(makeContext(reqBusy, makeRes()), { handle: () => of({}) }),
    (err) => err.getStatus?.() === HttpStatus.CONFLICT && err.code === 'IDEMPOTENCY_IN_PROGRESS',
  );
});

test('AuthService.revokeToken revokes jti for new tokens and falls back to user revocation for legacy tokens', async () => {
  const prevSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = TEST_SECRET;
  try {
    const jtiRevoked = [];
    const userRevoked = [];
    const redis = {
      async revokeTokenJti(jti, ttl) {
        jtiRevoked.push({ jti, ttl });
      },
      async revokeUserSessions(userId) {
        userRevoked.push(userId);
      },
    };
    const authService = new AuthService({}, redis, {});

    const jtiToken = authService.signSessionToken(
      { id: USER_A, email: 'a@acme.dev', role: 'employee' },
      Date.now(),
      'jti-test-123',
    );
    await authService.revokeToken(jtiToken);
    assert.equal(jtiRevoked.length, 1);
    assert.equal(jtiRevoked[0].jti, 'jti-test-123');
    assert.ok(jtiRevoked[0].ttl > 0);
    assert.deepEqual(userRevoked, []);

    const legacyToken = jwt.sign({ sub: USER_A, role: 'employee' }, TEST_SECRET, {
      algorithm: 'HS256',
      expiresIn: '1h',
    });
    await authService.revokeToken(legacyToken);
    assert.deepEqual(userRevoked, [USER_A]);
  } finally {
    if (prevSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevSecret;
  }
});

test('JwtAuthGuard enforces revoked jti and PostgreSQL sessions_revoked_at fallback when Redis misses', async () => {
  const prevSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = TEST_SECRET;
  try {
    const reflector = { getAllAndOverride: () => false };
    const backfilled = [];
    const redis = {
      revokedJtis: new Set(['revoked-jti']),
      async getUserRevokedBefore() {
        return null;
      },
      async isTokenJtiRevoked(jti) {
        return this.revokedJtis.has(jti);
      },
      async getJson() {
        return null;
      },
      async setJson() {},
      async revokeUserSessions(userId, ms) {
        backfilled.push({ userId, ms });
      },
    };
    const now = Date.now();
    const db = {
      async adminQuery() {
        return {
          rows: [
            {
              id: USER_A,
              email: 'a@acme.dev',
              role: 'employee',
              status: 'active',
              user_is_active: true,
              sessions_revoked_at_ms: String(now),
              permissions: ['workspace:read'],
            },
          ],
        };
      },
    };
    const guard = new JwtAuthGuard(reflector, db, redis);

    const revokedJtiToken = jwt.sign(
      { sub: USER_A, jti: 'revoked-jti', iatMs: now + 5000 },
      TEST_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' },
    );
    await assert.rejects(
      () =>
        guard.canActivate(
          makeContext({ cookies: { erp_session: revokedJtiToken }, headers: {} }, makeRes()),
        ),
      (err) => err.getStatus?.() === HttpStatus.UNAUTHORIZED && err.code === 'SESSION_REVOKED',
    );

    const staleDbToken = jwt.sign(
      { sub: USER_A, jti: 'valid-jti', iatMs: now - 5000 },
      TEST_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' },
    );
    await assert.rejects(
      () =>
        guard.canActivate(
          makeContext({ cookies: { erp_session: staleDbToken }, headers: {} }, makeRes()),
        ),
      (err) => err.getStatus?.() === HttpStatus.UNAUTHORIZED && err.code === 'SESSION_REVOKED',
    );
    assert.equal(backfilled.length, 1);
    assert.equal(backfilled[0].userId, USER_A);
  } finally {
    if (prevSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevSecret;
  }
});

test('HealthController returns 200 on live, 200 degraded on Redis down, and 503 on PG down or draining', async () => {
  let pgUp = true;
  let redisStatus = 'up';
  let draining = false;

  const db = {
    async adminQuery() {
      if (!pgUp) throw new Error('pg down');
      return { rows: [] };
    },
    getPoolStats: () => ({ app: { total: 1, idle: 1, waiting: 0 }, admin: { total: 1, idle: 1, waiting: 0 } }),
  };
  const redis = { ping: async () => redisStatus };
  const lifecycle = {
    isDraining: () => draining,
    getState: () => (draining ? 'draining' : 'ready'),
    getUptimeSec: () => 42,
    getEventLoopLagMs: () => 1.5,
  };
  const controller = new HealthController(db, redis, lifecycle);

  assert.equal(controller.live().status, 'alive');

  redisStatus = 'down';
  const degradedRes = makeRes();
  const degraded = await controller.ready(degradedRes);
  assert.equal(degradedRes.statusCode, 200);
  assert.equal(degraded.status, 'degraded');

  pgUp = false;
  const pgDownRes = makeRes();
  const pgDown = await controller.ready(pgDownRes);
  assert.equal(pgDownRes.statusCode, 503);
  assert.equal(pgDown.status, 'unhealthy');

  pgUp = true;
  draining = true;
  const drainingRes = makeRes();
  const drainingBody = await controller.ready(drainingRes);
  assert.equal(drainingRes.statusCode, 503);
  assert.equal(drainingBody.status, 'draining');
});

test('Outbox backoff and worker dispatch transitions handle delivered, unconfigured, retryable, and dead_letter', async () => {
  assert.equal(computeNextBackoffSec(1), 5);
  assert.equal(computeNextBackoffSec(2), 30);
  assert.equal(computeNextBackoffSec(9), 1800);

  const actions = [];
  const outbox = {
    async claimBatch() {
      return [];
    },
    async markDelivered(id, note) {
      actions.push(['delivered', id, note ?? null]);
    },
    async scheduleRetry(id, attempts, err) {
      actions.push(['retry', id, attempts, err]);
    },
    async markDeadLetter(id, attempts, err) {
      actions.push(['dead_letter', id, attempts, err]);
    },
  };

  let nextResult = { outcome: 'delivered' };
  const notifications = {
    deliverInviteEmail: async () => nextResult,
    deliverSlackAlert: async () => nextResult,
  };
  const worker = new OutboxWorkerService(outbox, notifications);

  const baseEvent = {
    id: 'evt-1',
    event_type: 'slack.alert',
    payload: { text: 'hello' },
    status: 'processing',
    attempt_count: 0,
    max_attempts: 5,
    request_id: 'req-1',
  };

  await worker.dispatchEvent(baseEvent);
  nextResult = { outcome: 'unconfigured', error: 'missing key' };
  await worker.dispatchEvent({ ...baseEvent, id: 'evt-2' });
  nextResult = { outcome: 'retryable', error: 'HTTP 503' };
  await worker.dispatchEvent({ ...baseEvent, id: 'evt-3' });
  nextResult = { outcome: 'permanent', error: 'HTTP 400' };
  await worker.dispatchEvent({ ...baseEvent, id: 'evt-4' });
  nextResult = { outcome: 'retryable', error: 'HTTP 502' };
  await worker.dispatchEvent({ ...baseEvent, id: 'evt-5', attempt_count: 4 });

  assert.deepEqual(actions, [
    ['delivered', 'evt-1', null],
    ['delivered', 'evt-2', 'skipped_unconfigured'],
    ['retry', 'evt-3', 1, 'HTTP 503'],
    ['dead_letter', 'evt-4', 1, 'HTTP 400'],
    ['dead_letter', 'evt-5', 5, 'HTTP 502'],
  ]);
});

test('handlePgError maps lock_timeout (55P03) and statement_timeout (57014)', () => {
  assert.throws(
    () => handlePgError({ code: '55P03' }),
    (err) => err.getStatus?.() === HttpStatus.CONFLICT && err.code === 'LOCK_TIMEOUT',
  );
  assert.throws(
    () => handlePgError({ code: '57014' }),
    (err) => err.getStatus?.() === HttpStatus.GATEWAY_TIMEOUT && err.code === 'QUERY_TIMEOUT',
  );
});
