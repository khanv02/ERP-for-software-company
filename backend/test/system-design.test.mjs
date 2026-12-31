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
import { parsePositiveIntEnv } from '../dist/common/infra/database.service.js';
import { OutboxWorkerService } from '../dist/common/infra/outbox-worker.service.js';
import { computeNextBackoffSec, OutboxService } from '../dist/common/infra/outbox.service.js';
import { JwtAuthGuard } from '../dist/common/security/jwt-auth.guard.js';
import { hashPassword } from '../dist/common/security/password.js';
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

test('computePayloadHash is invariant to key order, normalizes empty body, resists __proto__, and bounds depth', () => {
  const h1 = computePayloadHash({ a: 1, b: { y: 2, x: 3 }, skip: undefined });
  const h2 = computePayloadHash({ b: { x: 3, y: 2 }, a: 1 });
  const h3 = computePayloadHash({ a: 2, b: { x: 3, y: 2 } });

  assert.equal(h1, h2);
  assert.notEqual(h1, h3);

  // Bodyless POST retries with/without Content-Type: application/json
  assert.equal(computePayloadHash(undefined), computePayloadHash({}));
  assert.equal(computePayloadHash(null), computePayloadHash({}));

  // __proto__ must not collide with empty object
  assert.notEqual(computePayloadHash(JSON.parse('{"__proto__":{"a":1}}')), computePayloadHash({}));

  // Deep nesting rejected with 400 PAYLOAD_TOO_DEEP instead of stack overflow
  let deep = 1;
  for (let i = 0; i < 40; i += 1) deep = [deep];
  assert.throws(
    () => computePayloadHash(deep),
    (err) => err.getStatus?.() === HttpStatus.BAD_REQUEST && err.code === 'PAYLOAD_TOO_DEEP',
  );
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

  // In-progress lock with matching body -> 409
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

  // In-progress lock with mismatched body -> fail fast 422
  const reqBusyMismatch = {
    ...reqBusy,
    body: { amount: 999, note: 'different' },
  };
  await assert.rejects(
    () => interceptor.intercept(makeContext(reqBusyMismatch, makeRes()), { handle: () => of({}) }),
    (err) => err.getStatus?.() === HttpStatus.UNPROCESSABLE_ENTITY && err.code === 'IDEMPOTENCY_PAYLOAD_MISMATCH',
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

    // Same-millisecond token (iatMs === sessions_revoked_at_ms) must also be rejected (<= check)
    const sameMsToken = jwt.sign(
      { sub: USER_A, jti: 'valid-jti-2', iatMs: now },
      TEST_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' },
    );
    await assert.rejects(
      () =>
        guard.canActivate(
          makeContext({ cookies: { erp_session: sameMsToken }, headers: {} }, makeRes()),
        ),
      (err) => err.getStatus?.() === HttpStatus.UNAUTHORIZED && err.code === 'SESSION_REVOKED',
    );
    assert.equal(backfilled.length, 2);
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

test('parsePositiveIntEnv falls back cleanly on missing, empty, or non-numeric values', () => {
  assert.equal(parsePositiveIntEnv(undefined, 3000, 500), 3000);
  assert.equal(parsePositiveIntEnv('', 3000, 500), 3000);
  assert.equal(parsePositiveIntEnv('   ', 20, 1), 20);
  assert.equal(parsePositiveIntEnv('abc', 3000, 500), 3000);
  assert.equal(parsePositiveIntEnv('NaN', 20, 1), 20);
  assert.equal(parsePositiveIntEnv('100', 3000, 500), 500);
  assert.equal(parsePositiveIntEnv('2500.9', 3000, 500), 2500);
});

test('AuthService.logoutAll persists sessions_revoked_at, audits in-tx, and invalidates Redis', async () => {
  const revokedMs = 1_750_000_000_000;
  const sqlCalls = [];
  const auditCalls = [];
  const redisCalls = [];

  const db = {
    async withAdminTransaction(fn) {
      return fn({
        async query(sql, params) {
          sqlCalls.push({ sql, params });
          return { rows: [{ revoked_ms: String(revokedMs) }] };
        },
      });
    },
  };
  const redis = {
    async revokeUserSessions(userId, ms) {
      redisCalls.push(['revokeUserSessions', userId, ms]);
    },
    async invalidateAuthProfile(userId) {
      redisCalls.push(['invalidateAuthProfile', userId]);
    },
  };
  const audit = {
    async record(entry, client) {
      auditCalls.push({ entry, inTx: Boolean(client) });
    },
  };

  const authService = new AuthService(db, redis, audit);
  await authService.logoutAll({
    id: USER_A,
    email: 'a@acme.dev',
    role: 'employee',
    status: 'active',
    permissions: [],
  });

  assert.equal(sqlCalls.length, 1);
  assert.match(sqlCalls[0].sql, /sessions_revoked_at\s*=\s*greatest\([\s\S]*clock_timestamp\(\)/);
  assert.equal(auditCalls.length, 1);
  assert.equal(auditCalls[0].inTx, true);
  assert.equal(auditCalls[0].entry.action, 'auth.logout_all');
  assert.deepEqual(redisCalls, [
    ['revokeUserSessions', USER_A, revokedMs],
    ['invalidateAuthProfile', USER_A],
  ]);
});

test('AuthService.login clamps iatMs strictly above DB sessions_revoked_at under clock skew', async () => {
  const prevSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = TEST_SECRET;
  try {
    const futureRevokedMs = Date.now() + 60_000;
    const passwordHash = await hashPassword('Password123!');
    const db = {
      async adminQuery() {
        return {
          rows: [
            {
              id: USER_A,
              password_hash: passwordHash,
              user_is_active: true,
              sessions_revoked_at_ms: String(futureRevokedMs),
              full_name: 'Alice',
              email: 'a@acme.dev',
              role: 'employee',
              permissions: ['workspace:read'],
              department_id: null,
              position: 'Engineer',
              contract_type: 'full_time',
              annual_leave_balance: 12,
              hourly_rate_usd: 50,
              status: 'active',
            },
          ],
        };
      },
    };
    const redis = {
      async getString() { return null; },
      async del() {},
    };
    const audit = { async record() {} };

    const authService = new AuthService(db, redis, audit);
    const { token } = await authService.login({ email: 'a@acme.dev', password: 'Password123!' });
    const decoded = jwt.verify(token, TEST_SECRET, { algorithms: ['HS256'] });
    assert.ok(typeof decoded !== 'string' && decoded.iatMs >= futureRevokedMs + 1);
  } finally {
    if (prevSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevSecret;
  }
});

test('OutboxService.claimBatch quarantines exhausted stale leases and increments reclaimed attempts', async () => {
  const sqlCalls = [];
  const db = {
    async withAdminTransaction(fn) {
      return fn({
        async query(sql, params) {
          sqlCalls.push({ sql, params });
          return { rows: [] };
        },
      });
    },
  };
  const outbox = new OutboxService(db);
  await outbox.claimBatch(10);

  assert.equal(sqlCalls.length, 2);
  assert.match(sqlCalls[0].sql, /SET status = 'dead_letter'/);
  assert.match(sqlCalls[0].sql, /attempt_count \+ 1 >= max_attempts/);
  assert.match(sqlCalls[1].sql, /CASE WHEN o\.status = 'processing' THEN o\.attempt_count \+ 1/);
  assert.match(sqlCalls[1].sql, /attempt_count \+ 1 < max_attempts/);
});

test('HealthController hides internal pool/outbox/eventLoopLagMs telemetry in production', async () => {
  const prevEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  let statsCalled = false;
  try {
    const db = {
      async adminQuery() { return { rows: [] }; },
      getPoolStats: () => ({ app: { total: 2, idle: 2, waiting: 0 }, admin: { total: 1, idle: 1, waiting: 0 } }),
    };
    const redis = { ping: async () => 'up' };
    const lifecycle = {
      isDraining: () => false,
      getState: () => 'ready',
      getUptimeSec: () => 10,
      getEventLoopLagMs: () => 2.1,
    };
    const outbox = {
      async getQueueStats() {
        statsCalled = true;
        return { pending: 3, processing: 0, deadLetter: 1 };
      },
    };
    const controller = new HealthController(db, redis, lifecycle, outbox);
    const res = makeRes();
    const body = await controller.ready(res);
    assert.equal(res.statusCode, 200);
    assert.equal(body.status, 'ok');
    assert.equal('pool' in body, false);
    assert.equal('outbox' in body, false);
    assert.equal('eventLoopLagMs' in body, false);
    assert.equal(statsCalled, false);
  } finally {
    if (prevEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevEnv;
  }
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
