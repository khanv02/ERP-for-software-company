import assert from 'node:assert/strict';
import test from 'node:test';
import jwt from 'jsonwebtoken';
import { lastValueFrom, of, throwError } from 'rxjs';
import { AppException } from '../dist/common/http/errors.js';
import {
  computePayloadHash,
  IdempotencyInterceptor,
} from '../dist/common/http/idempotency.interceptor.js';
import { JwtAuthGuard } from '../dist/common/security/jwt-auth.guard.js';
import { hashPassword } from '../dist/common/security/password.js';
import {
  AUTH_FAIL_KEY,
  AUTH_PROFILE_KEY,
  IDEM_KEY,
  RedisService,
} from '../dist/common/infra/redis.service.js';
import { AppThrottlerGuard } from '../dist/common/security/app-throttler.guard.js';
import { RedisThrottlerStorage } from '../dist/common/infra/redis-throttler.storage.js';
import { AuthService } from '../dist/modules/auth/auth.service.js';
import { ReportsService } from '../dist/modules/reports/reports.service.js';

const USER_A = '11111111-1111-4111-8111-111111111101';
const USER_B = '11111111-1111-4111-8111-111111111102';
const TEST_JWT_SECRET = 'test-secret-key-at-least-16-chars';

function createStubRedis({ available = true } = {}) {
  const store = new Map();
  const counters = new Map();
  let reportsVersion = 0;
  const calls = [];

  return {
    store,
    counters,
    calls,
    setAvailable(next) {
      available = next;
    },
    async getString(key) {
      calls.push(['getString', key]);
      if (!available) return null;
      return store.has(key) ? String(store.get(key)) : null;
    },
    async setString(key, value, ttlSec) {
      calls.push(['setString', key, value, ttlSec]);
      if (!available) return;
      store.set(key, value);
    },
    async setNx(key, value, ttlSec) {
      calls.push(['setNx', key, value, ttlSec]);
      if (!available) return 'unavailable';
      if (store.has(key)) return 'exists';
      store.set(key, value);
      return 'acquired';
    },
    async incrWithTtl(key, ttlMs) {
      calls.push(['incrWithTtl', key, ttlMs]);
      if (!available) return null;
      const cur = counters.get(key) ?? { count: 0, ttlMs };
      const next = { count: cur.count + 1, ttlMs: cur.count === 0 ? ttlMs : cur.ttlMs };
      counters.set(key, next);
      store.set(key, String(next.count));
      return { ...next };
    },
    async getJson(key) {
      calls.push(['getJson', key]);
      if (!available) return null;
      const raw = store.get(key);
      return raw ? JSON.parse(raw) : null;
    },
    async setJson(key, value, ttlSec) {
      calls.push(['setJson', key, value, ttlSec]);
      if (!available) return;
      store.set(key, JSON.stringify(value));
    },
    async del(key) {
      calls.push(['del', key]);
      if (!available) return;
      store.delete(key);
      counters.delete(key);
    },
    async delMany(keys) {
      calls.push(['delMany', ...keys]);
      if (!available) return;
      for (const key of keys) {
        store.delete(key);
        counters.delete(key);
      }
    },
    async getReportsVersion(...domains) {
      calls.push(['getReportsVersion', ...domains]);
      if (!available) return '0';
      const target = domains.length > 0 ? domains : ['finance', 'hr', 'projects'];
      return target.map(() => String(reportsVersion)).join(':');
    },
    async bumpReportsVersion(...domains) {
      calls.push(['bumpReportsVersion', ...domains]);
      if (!available) return;
      reportsVersion += 1;
    },
    async invalidateAuthProfile(userId) {
      calls.push(['invalidateAuthProfile', userId]);
      await this.del(AUTH_PROFILE_KEY(userId));
    },
    async revokeUserSessions(userId, revokedBeforeMs = Date.now()) {
      calls.push(['revokeUserSessions', userId, revokedBeforeMs]);
      if (!available) return;
      store.set(`revoked:user:${userId}`, String(Math.floor(revokedBeforeMs)));
    },
    async getUserRevokedBefore(userId) {
      calls.push(['getUserRevokedBefore', userId]);
      if (!available) return null;
      const raw = store.get(`revoked:user:${userId}`);
      return raw === undefined ? null : Number(raw);
    },
  };
}

function makeHttpContext({
  headers = {},
  method = 'POST',
  originalUrl = '/api/v1/invoices',
  user = { id: USER_A, email: 'fin@erp.test', role: 'finance', status: 'active' },
  initialStatusCode = 201,
} = {}) {
  const responseHeaders = new Map();
  const res = {
    statusCode: initialStatusCode,
    status(code) {
      this.statusCode = code;
      return this;
    },
    setHeader(name, value) {
      responseHeaders.set(name.toLowerCase(), value);
    },
    getHeader(name) {
      return responseHeaders.get(name.toLowerCase());
    },
  };
  const req = {
    headers,
    method,
    originalUrl,
    url: originalUrl,
    cookies: {},
    user,
  };
  return {
    req,
    res,
    context: {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => req,
        getResponse: () => res,
      }),
    },
  };
}

test('RedisThrottlerStorage uses Redis atomic counter with second-based expiry and enforces limit', async () => {
  const redis = createStubRedis();
  const storage = new RedisThrottlerStorage(redis);

  const hit1 = await storage.increment('ip-1', 60_000, 2, 0, 'default');
  assert.deepEqual(hit1, {
    totalHits: 1,
    timeToExpire: 60,
    isBlocked: false,
    timeToBlockExpire: 0,
  });

  const hit2 = await storage.increment('ip-1', 60_000, 2, 0, 'default');
  assert.equal(hit2.totalHits, 2);
  assert.equal(hit2.isBlocked, false);
  assert.equal(hit2.timeToBlockExpire, 0);

  const hit3 = await storage.increment('ip-1', 60_000, 2, 0, 'default');
  assert.equal(hit3.totalHits, 3);
  assert.equal(hit3.isBlocked, true);
  assert.equal(hit3.timeToBlockExpire, 60);
  assert.equal(redis.calls[0][1], 'throttle:default:ip-1');
});

test('RedisThrottlerStorage falls back to in-memory Map when Redis is unavailable', async () => {
  const redis = createStubRedis({ available: false });
  const storage = new RedisThrottlerStorage(redis);

  const r1 = await storage.increment('ip-2', 5_000, 1, 0, 'login');
  assert.equal(r1.totalHits, 1);
  assert.equal(r1.isBlocked, false);
  assert.ok(r1.timeToExpire >= 1 && r1.timeToExpire <= 5);
  assert.equal(r1.timeToBlockExpire, 0);

  const r2 = await storage.increment('ip-2', 5_000, 1, 0, 'login');
  assert.equal(r2.totalHits, 2);
  assert.equal(r2.isBlocked, true);
  assert.ok(r2.timeToBlockExpire >= 1 && r2.timeToBlockExpire <= 5);
});

test('IdempotencyInterceptor passes through without header and rejects invalid keys with 400', async () => {
  const redis = createStubRedis();
  const interceptor = new IdempotencyInterceptor(redis);

  const { context: noHeaderCtx } = makeHttpContext({ headers: {} });
  const passResult = await lastValueFrom(
    await interceptor.intercept(noHeaderCtx, { handle: () => of({ data: { id: 'inv-1' } }) }),
  );
  assert.deepEqual(passResult, { data: { id: 'inv-1' } });
  assert.equal(redis.calls.length, 0);

  for (const badKey of ['', '   ', 'x'.repeat(129), ['dup-1', 'dup-2']]) {
    const { context } = makeHttpContext({ headers: { 'idempotency-key': badKey } });
    await assert.rejects(
      () => interceptor.intercept(context, { handle: () => of({ ok: true }) }),
      (err) => {
        assert.ok(err instanceof AppException);
        assert.equal(err.getStatus(), 400);
        assert.equal(err.code, 'INVALID_IDEMPOTENCY_KEY');
        return true;
      },
    );
  }
});

test('IdempotencyInterceptor acquires lock, stores response + statusCode, and replays with header', async () => {
  const redis = createStubRedis();
  const interceptor = new IdempotencyInterceptor(redis);
  let handlerCalls = 0;

  // First request (POST /api/v1/invoices with 201 Created)
  const first = makeHttpContext({
    headers: { 'idempotency-key': '  req-123  ' },
    originalUrl: '/api/v1/invoices?ignored=1',
    initialStatusCode: 201,
  });
  const body1 = await lastValueFrom(
    await interceptor.intercept(first.context, {
      handle: () => {
        handlerCalls += 1;
        return of({ data: { id: 'inv-42' } });
      },
    }),
  );
  assert.deepEqual(body1, { data: { id: 'inv-42' } });
  assert.equal(handlerCalls, 1);
  assert.equal(first.res.getHeader('idempotency-replayed'), undefined);

  const expectedKey = IDEM_KEY(USER_A, 'POST', '/api/v1/invoices', 'req-123');
  const stored = JSON.parse(redis.store.get(expectedKey));
  assert.deepEqual(stored, {
    state: 'done',
    statusCode: 201,
    body: { data: { id: 'inv-42' } },
    payloadHash: computePayloadHash(undefined),
  });

  // Replay request: handler must NOT execute again, statusCode=201 + header set
  const replay = makeHttpContext({
    headers: { 'idempotency-key': 'req-123' },
    originalUrl: '/api/v1/invoices',
    initialStatusCode: 200,
  });
  const body2 = await lastValueFrom(
    await interceptor.intercept(replay.context, {
      handle: () => {
        handlerCalls += 1;
        return of({ data: { id: 'should-not-run' } });
      },
    }),
  );
  assert.deepEqual(body2, { data: { id: 'inv-42' } });
  assert.equal(handlerCalls, 1);
  assert.equal(replay.res.statusCode, 201);
  assert.equal(replay.res.getHeader('idempotency-replayed'), 'true');
});

test('IdempotencyInterceptor returns 409 when in-progress, cleans up on error, and degrades when Redis unavailable', async () => {
  const redis = createStubRedis();
  const interceptor = new IdempotencyInterceptor(redis);

  // In-progress -> 409 IDEMPOTENCY_IN_PROGRESS
  const inProgressKey = IDEM_KEY(USER_A, 'POST', '/api/v1/invoices/1/pay', 'pay-1');
  redis.store.set(inProgressKey, JSON.stringify({ state: 'processing' }));
  const conflictCtx = makeHttpContext({
    headers: { 'idempotency-key': 'pay-1' },
    originalUrl: '/api/v1/invoices/1/pay',
    initialStatusCode: 200,
  });
  await assert.rejects(
    () => interceptor.intercept(conflictCtx.context, { handle: () => of({ ok: true }) }),
    (err) => {
      assert.ok(err instanceof AppException);
      assert.equal(err.getStatus(), 409);
      assert.equal(err.code, 'IDEMPOTENCY_IN_PROGRESS');
      return true;
    },
  );

  // Handler error -> deletes key and rethrows
  const errCtx = makeHttpContext({
    headers: { 'idempotency-key': 'err-key' },
    originalUrl: '/api/v1/journal-entries',
    initialStatusCode: 201,
  });
  const boom = new AppException(422, 'UNBALANCED_JOURNAL', 'Debits must equal credits');
  await assert.rejects(
    async () =>
      lastValueFrom(
        await interceptor.intercept(errCtx.context, {
          handle: () => throwError(() => boom),
        }),
      ),
    (err) => err === boom,
  );
  assert.equal(
    redis.store.has(IDEM_KEY(USER_A, 'POST', '/api/v1/journal-entries', 'err-key')),
    false,
  );

  // Redis unavailable -> transparent passthrough
  redis.setAvailable(false);
  const downCtx = makeHttpContext({
    headers: { 'idempotency-key': 'down-key' },
    originalUrl: '/api/v1/invoices',
    initialStatusCode: 201,
  });
  const res = await lastValueFrom(
    await interceptor.intercept(downCtx.context, { handle: () => of({ data: { id: 'ok' } }) }),
  );
  assert.deepEqual(res, { data: { id: 'ok' } });
});

test('AuthService.login locks out after 5 failures (429 ACCOUNT_LOCKED) and clears counter on success', async () => {
  const prevSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = TEST_JWT_SECRET;
  try {
    const passwordHash = await hashPassword('CorrectPass123!');
    const redis = createStubRedis();
    let dbQueries = 0;
    const db = {
      async adminQuery() {
        dbQueries += 1;
        return {
          rows: [
            {
              id: USER_A,
              password_hash: passwordHash,
              user_is_active: true,
              full_name: 'Alice Finance',
              email: 'alice@erp.test',
              role: 'finance',
              department_id: null,
              position: 'Controller',
              contract_type: 'full_time',
              annual_leave_balance: 12,
              hourly_rate_usd: 80,
              status: 'active',
            },
          ],
        };
      },
    };
    const audit = { async record() {} };
    const authService = new AuthService(db, redis, audit);

    // 5 consecutive wrong passwords -> 401 each time
    for (let i = 1; i <= 5; i += 1) {
      await assert.rejects(
        () => authService.login({ email: ' Alice@ERP.test ', password: 'WrongPassword!' }),
        (err) => {
          assert.ok(err instanceof AppException);
          assert.equal(err.getStatus(), 401);
          assert.equal(err.code, 'INVALID_CREDENTIALS');
          return true;
        },
      );
    }
    assert.equal(dbQueries, 5);
    assert.equal(redis.store.get(AUTH_FAIL_KEY('alice@erp.test')), '5');

    // 6th attempt even with valid password -> 429 ACCOUNT_LOCKED before DB query
    await assert.rejects(
      () => authService.login({ email: 'alice@erp.test', password: 'CorrectPass123!' }),
      (err) => {
        assert.ok(err instanceof AppException);
        assert.equal(err.getStatus(), 429);
        assert.equal(err.code, 'ACCOUNT_LOCKED');
        return true;
      },
    );
    assert.equal(dbQueries, 5);

    // Simulate lockout expiry/reset, 2 failures, then valid login clears counter
    await redis.del(AUTH_FAIL_KEY('alice@erp.test'));
    await assert.rejects(() =>
      authService.login({ email: 'alice@erp.test', password: 'Bad' }),
    );
    assert.equal(redis.store.get(AUTH_FAIL_KEY('alice@erp.test')), '1');

    const ok = await authService.login({
      email: 'alice@erp.test',
      password: 'CorrectPass123!',
    });
    assert.equal(ok.user.id, USER_A);
    assert.equal(redis.store.has(AUTH_FAIL_KEY('alice@erp.test')), false);
  } finally {
    if (prevSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevSecret;
  }
});

test('AuthService.changePassword invalidates cached profile and bumps reports version when activating invited user', async () => {
  const prevSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = TEST_JWT_SECRET;
  try {
    const redis = createStubRedis();
    redis.store.set(
      AUTH_PROFILE_KEY(USER_A),
      JSON.stringify({
        id: USER_A,
        email: 'invited@erp.test',
        role: 'employee',
        status: 'invited',
        user_is_active: true,
      }),
    );

    const db = {
      async withAdminTransaction(fn) {
        return fn({
          async query(sql) {
            if (sql.includes('FROM public.users')) {
              return {
                rows: [
                  {
                    id: USER_A,
                    password_hash: await hashPassword('TempPass123!'),
                    user_is_active: true,
                    full_name: 'Invited User',
                    email: 'invited@erp.test',
                    role: 'employee',
                    department_id: null,
                    position: 'Engineer',
                    contract_type: 'full_time',
                    annual_leave_balance: 12,
                    hourly_rate_usd: 50,
                    status: 'invited',
                  },
                ],
              };
            }
            return { rows: [] };
          },
        });
      },
    };
    const audit = { async record() {} };
    const authService = new AuthService(db, redis, audit);

    const result = await authService.changePassword(
      { id: USER_A, email: 'invited@erp.test', role: 'employee', status: 'invited' },
      { newPassword: 'NewStrongPassword123!' },
    );

    assert.equal(result.user.status, 'active');
    assert.equal(redis.store.has(AUTH_PROFILE_KEY(USER_A)), false);
    assert.equal(await redis.getReportsVersion(), '1:1:1');
    assert.ok(redis.store.has(`revoked:user:${USER_A}`));
  } finally {
    if (prevSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevSecret;
  }
});

test('JwtAuthGuard caches AuthProfileRow while still enforcing revocation, inactive, and invited checks', async () => {
  const prevSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = TEST_JWT_SECRET;
  try {
    const redis = createStubRedis();
    let dbQueries = 0;
    const db = {
      async adminQuery() {
        dbQueries += 1;
        return {
          rows: [
            {
              id: USER_A,
              email: 'dev@erp.test',
              role: 'employee',
              status: 'active',
              user_is_active: true,
              permissions: [],
            },
          ],
        };
      },
    };
    const reflector = {
      getAllAndOverride: () => false,
    };
    const guard = new JwtAuthGuard(reflector, db, redis);

    const issuedAt = Date.now() - 10_000;
    const token = jwt.sign(
      { sub: USER_A, email: 'dev@erp.test', role: 'employee', iatMs: issuedAt },
      TEST_JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' },
    );

    // 1st call -> DB query + populate cache
    const ctx1 = makeHttpContext({ headers: { authorization: `Bearer ${token}` }, user: undefined });
    assert.equal(await guard.canActivate(ctx1.context), true);
    assert.equal(dbQueries, 1);
    assert.equal(ctx1.req.user.id, USER_A);

    // 2nd call -> cache hit, no DB query
    const ctx2 = makeHttpContext({ headers: { authorization: `Bearer ${token}` }, user: undefined });
    assert.equal(await guard.canActivate(ctx2.context), true);
    assert.equal(dbQueries, 1);

    // Revoked user -> 401 SESSION_REVOKED even while profile is cached as active
    await redis.revokeUserSessions(USER_A, issuedAt + 1000);
    const ctxRevoked = makeHttpContext({
      headers: { authorization: `Bearer ${token}` },
      user: undefined,
    });
    await assert.rejects(
      () => guard.canActivate(ctxRevoked.context),
      (err) => {
        assert.ok(err instanceof AppException);
        assert.equal(err.getStatus(), 401);
        assert.equal(err.code, 'SESSION_REVOKED');
        return true;
      },
    );

    // Clear revocation; cached inactive profile -> 403 ACCOUNT_INACTIVE
    await redis.del(`revoked:user:${USER_A}`);
    await redis.setJson(
      AUTH_PROFILE_KEY(USER_A),
      { id: USER_A, email: 'dev@erp.test', role: 'employee', status: 'inactive', user_is_active: false, permissions: [] },
      180,
    );
    await assert.rejects(
      () => guard.canActivate(ctx2.context),
      (err) => {
        assert.ok(err instanceof AppException);
        assert.equal(err.getStatus(), 403);
        assert.equal(err.code, 'ACCOUNT_INACTIVE');
        return true;
      },
    );

    // Cached invited profile without @AllowInvited -> 403 ACCOUNT_NOT_ACTIVATED
    await redis.setJson(
      AUTH_PROFILE_KEY(USER_A),
      { id: USER_A, email: 'dev@erp.test', role: 'employee', status: 'invited', user_is_active: true, permissions: [] },
      180,
    );
    await assert.rejects(
      () => guard.canActivate(ctx2.context),
      (err) => {
        assert.ok(err instanceof AppException);
        assert.equal(err.getStatus(), 403);
        assert.equal(err.code, 'ACCOUNT_NOT_ACTIVATED');
        return true;
      },
    );
  } finally {
    if (prevSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevSecret;
  }
});

test('ReportsService isolates PM dashboard/report keys by user.id and checks role before Redis', async () => {
  const redis = createStubRedis();
  let dbTxCount = 0;
  const db = {
    async withUserTransaction(userId, fn) {
      dbTxCount += 1;
      return fn({
        async query(sql, params) {
          if (sql.includes('pm_projects')) {
            const active = params[0] === USER_A ? 3 : 7;
            return {
              rows: [
                {
                  active_projects: active,
                  pending_timesheets: 1,
                  month_hours: 40,
                  over_budget_projects: 0,
                },
              ],
            };
          }
          if (sql.includes('v_reports_project_hours')) {
            const code = params?.[0] === USER_A ? 'PRJ-A' : 'PRJ-B';
            return {
              rows: [{ period: '2026-12', project_code: code, label: 'Proj', total_hours: 12 }],
            };
          }
          return { rows: [] };
        },
      });
    },
  };

  const reports = new ReportsService(db, redis);
  const pmA = { id: USER_A, email: 'pma@erp.test', role: 'pm', status: 'active' };
  const pmB = { id: USER_B, email: 'pmb@erp.test', role: 'pm', status: 'active' };

  // PM A and PM B dashboards are cached under distinct user-scoped keys
  const dashA1 = await reports.getDashboard(pmA);
  const dashB1 = await reports.getDashboard(pmB);
  assert.equal(dashA1.pm.activeProjects, 3);
  assert.equal(dashB1.pm.activeProjects, 7);
  assert.equal(dbTxCount, 2);
  assert.ok(redis.store.has(`dashboard:v0:0:0:pm:${USER_A}`));
  assert.ok(redis.store.has(`dashboard:v0:0:0:pm:${USER_B}`));

  // Second call for PM A hits cache
  const dashA2 = await reports.getDashboard(pmA);
  assert.equal(dashA2.pm.activeProjects, 3);
  assert.equal(dbTxCount, 2);

  // Version bump invalidates cached dashboard
  await redis.bumpReportsVersion();
  await reports.getDashboard(pmA);
  assert.equal(dbTxCount, 3);
  assert.ok(redis.store.has(`dashboard:v1:1:1:pm:${USER_A}`));

  // getReports checks REPORT_ALLOWED_ROLES before hitting Redis or DB
  const callsBefore = redis.calls.length;
  await assert.rejects(
    () => reports.getReports(pmA, 'pnl'),
    (err) => {
      assert.ok(err instanceof AppException);
      assert.equal(err.getStatus(), 403);
      assert.equal(err.code, 'FORBIDDEN');
      return true;
    },
  );
  assert.equal(redis.calls.length, callsBefore);
  assert.equal(dbTxCount, 3);

  // PM A and PM B project_hours reports never collide
  const repA = await reports.getReports(pmA, 'project_hours');
  const repB = await reports.getReports(pmB, 'project_hours');
  assert.equal(repA[0].label, 'PRJ-A — Proj');
  assert.equal(repB[0].label, 'PRJ-B — Proj');
  assert.ok(redis.store.has(`reports:v1:pm:${USER_A}:project_hours`));
  assert.ok(redis.store.has(`reports:v1:pm:${USER_B}:project_hours`));
});

test('RedisService isolates domain version keys across mget and pipeline', async () => {
  const counts = new Map();
  const fakeClient = {
    status: 'ready',
    async mget(...keys) {
      return keys.map((k) => (counts.has(k) ? String(counts.get(k)) : null));
    },
    pipeline() {
      const ops = [];
      return {
        incr(key) {
          ops.push(key);
          return this;
        },
        async exec() {
          for (const key of ops) {
            counts.set(key, (counts.get(key) ?? 0) + 1);
          }
          return ops.map(() => [null, 1]);
        },
      };
    },
    async del() {},
    async quit() {},
    disconnect() {},
  };

  const svc = new RedisService();
  svc.client = fakeClient;

  assert.equal(await svc.getReportsVersion('finance', 'hr', 'projects'), '0:0:0');

  await svc.bumpReportsVersion('search');
  assert.equal(await svc.getReportsVersion('search'), '1');
  assert.equal(await svc.getReportsVersion('finance', 'hr', 'projects'), '0:0:0');

  await svc.bumpReportsVersion('projects', 'finance');
  assert.equal(await svc.getReportsVersion('finance', 'hr', 'projects'), '1:0:1');
});

test('AppThrottlerGuard.getTracker keys valid JWT sessions by user and falls back to IP', async () => {
  const prevSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = TEST_JWT_SECRET;
  try {
    const guard = new AppThrottlerGuard({ throttlers: [] }, {}, {});
    const validToken = jwt.sign({ sub: USER_A, email: 'a@erp.test', role: 'employee' }, TEST_JWT_SECRET, {
      algorithm: 'HS256',
    });

    assert.equal(
      await guard.getTracker({ cookies: { erp_session: validToken }, ip: '10.0.0.1' }),
      `user:${USER_A}`,
    );
    assert.equal(
      await guard.getTracker({ headers: { authorization: `Bearer ${validToken}` }, ip: '10.0.0.1' }),
      `user:${USER_A}`,
    );
    assert.equal(
      await guard.getTracker({ cookies: { erp_session: 'invalid.jwt.token' }, ip: '203.0.113.5' }),
      'ip:203.0.113.5',
    );
    assert.equal(
      await guard.getTracker({ ips: ['198.51.100.2'], ip: '127.0.0.1' }),
      'ip:198.51.100.2',
    );
  } finally {
    if (prevSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevSecret;
  }
});
