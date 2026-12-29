import assert from 'node:assert/strict';
import test from 'node:test';
import jwt from 'jsonwebtoken';
import { buildIlikePattern } from '../dist/common/http/cursor.js';
import { NotificationService } from '../dist/common/infra/notification.service.js';
import { AuthService } from '../dist/modules/auth/auth.service.js';
import { SearchService } from '../dist/modules/search/search.service.js';

const USER_EMP = '11111111-1111-4111-8111-111111111101';
const USER_PM = '11111111-1111-4111-8111-111111111102';
const USER_FIN = '11111111-1111-4111-8111-111111111103';
const TEST_SECRET = 'test-secret-key-at-least-16-chars';

function createStubRedis() {
  const store = new Map();
  const revoked = [];
  return {
    store,
    revoked,
    async getReportsVersion() {
      return '1';
    },
    async getJson(key) {
      const raw = store.get(key);
      return raw ? JSON.parse(raw) : null;
    },
    async setJson(key, value) {
      store.set(key, JSON.stringify(value));
    },
    async revokeUserSessions(userId) {
      revoked.push(userId);
    },
  };
}

test('buildIlikePattern escapes SQL wildcards and trims whitespace', () => {
  assert.equal(buildIlikePattern('  INV-2026  '), '%INV-2026%');
  assert.equal(buildIlikePattern('100%_test\\path'), '%100\\%\\_test\\\\path%');
});

test('SearchService enforces strict employee isolation (no invoices/accounts/profiles)', async () => {
  const queries = [];
  const db = {
    async withUserTransaction(_userId, fn) {
      return fn({
        async query(sql, params) {
          queries.push({ pool: 'user', sql, params });
          if (sql.includes('FROM public.timesheets')) {
            return {
              rows: [{ id: USER_EMP, week_start: '2026-12-21', hours: 8, note: 'API work', status: 'draft' }],
            };
          }
          return { rows: [] };
        },
      });
    },
    async adminQuery(sql, params) {
      queries.push({ pool: 'admin', sql, params });
      return { rows: [{ id: USER_PM, code: 'PRJ-AI', name: 'AI Core', status: 'active' }] };
    },
  };
  const redis = createStubRedis();
  const service = new SearchService(db, redis);

  const hits = await service.search(
    { id: USER_EMP, email: 'emp@erp.test', role: 'employee', status: 'active' },
    { q: 'AI', limit: 5 },
  );

  assert.equal(hits.length, 2);
  assert.ok(hits.every((h) => h.href.startsWith('/my-workspace')));
  const allSql = queries.map((q) => q.sql).join('\n');
  assert.doesNotMatch(allSql, /public\.invoices|public\.journal_entries|public\.accounts|public\.profiles|public\.departments/);
});

test('SearchService scopes PM projects to pm_id and blocks finance/user tables', async () => {
  const queries = [];
  const db = {
    async withUserTransaction(_userId, fn) {
      return fn({
        async query(sql, params) {
          queries.push({ sql, params });
          if (sql.includes('FROM public.projects')) {
            return {
              rows: [{ id: USER_PM, code: 'PRJ-CORE', name: 'Core ERP', client_name: 'Acme', status: 'active' }],
            };
          }
          return { rows: [] };
        },
      });
    },
  };
  const redis = createStubRedis();
  const service = new SearchService(db, redis);

  const hits = await service.search(
    { id: USER_PM, email: 'pm@erp.test', role: 'pm', status: 'active' },
    { q: 'Core', limit: 5 },
  );

  assert.equal(hits.length, 1);
  assert.equal(hits[0].entityType, 'project');
  const projectQuery = queries.find((q) => q.sql.includes('FROM public.projects'));
  assert.ok(projectQuery);
  assert.match(projectQuery.sql, /WHERE pm_id = \$3/);
  assert.equal(projectQuery.params[2], USER_PM);
  const allSql = queries.map((q) => q.sql).join('\n');
  assert.doesNotMatch(
    allSql,
    /public\.invoices|public\.journal_entries|public\.accounts|public\.profiles|public\.departments/,
  );
});

test('SearchService caches finance search results per user+role in Redis', async () => {
  let txCount = 0;
  const db = {
    async withUserTransaction(_userId, fn) {
      txCount += 1;
      return fn({
        async query(sql) {
          if (sql.includes('FROM public.invoices')) {
            return {
              rows: [{ id: USER_FIN, invoice_no: 'INV-2026-001', counterparty: 'AWS', direction: 'ap', status: 'approved' }],
            };
          }
          return { rows: [] };
        },
      });
    },
  };
  const redis = createStubRedis();
  const service = new SearchService(db, redis);
  const financeUser = { id: USER_FIN, email: 'fin@erp.test', role: 'finance', status: 'active' };

  const first = await service.search(financeUser, { q: 'AWS', limit: 5 });
  const second = await service.search(financeUser, { q: 'AWS', limit: 5 });

  assert.equal(txCount, 1);
  assert.deepEqual(second, first);
  assert.equal(first[0].entityType, 'invoice');
  assert.equal(first[0].href, '/transactions?q=INV-2026-001');
});

test('NotificationService degrades cleanly when env vars are unset and escapes HTML on Resend', async () => {
  const service = new NotificationService();
  const prevResend = process.env.RESEND_API_KEY;
  const prevSlack = process.env.SLACK_WEBHOOK_URL;
  const prevFetch = globalThis.fetch;

  try {
    delete process.env.RESEND_API_KEY;
    delete process.env.SLACK_WEBHOOK_URL;
    let fetchCalled = false;
    globalThis.fetch = async () => {
      fetchCalled = true;
      return new Response('{}', { status: 200 });
    };

    assert.equal(
      await service.sendInviteEmail({ to: 'a@b.com', fullName: 'Alice', role: 'hr' }),
      false,
    );
    assert.equal(await service.sendSlackAlert('hello'), false);
    assert.equal(fetchCalled, false);

    process.env.RESEND_API_KEY = 're_test_key';
    process.env.SLACK_WEBHOOK_URL = 'https://hooks.slack.test/services/123';
    const captured = [];
    globalThis.fetch = async (url, init) => {
      captured.push({ url: String(url), body: JSON.parse(String(init.body)) });
      return new Response('{}', { status: 200 });
    };

    assert.equal(
      await service.sendInviteEmail({
        to: 'a@b.com',
        fullName: '<script>xss</script>',
        role: 'hr',
        temporaryPassword: 'P&w<1>',
      }),
      true,
    );
    assert.equal(await service.sendSlackAlert('[ERP] Locked'), true);

    assert.equal(captured.length, 2);
    assert.equal(captured[0].url, 'https://api.resend.com/emails');
    assert.doesNotMatch(captured[0].body.html, /<script>/);
    assert.match(captured[0].body.html, /&lt;script&gt;xss&lt;\/script&gt;/);
    assert.match(captured[0].body.html, /P&amp;w&lt;1&gt;/);
    assert.equal(captured[1].body.text, '[ERP] Locked');
  } finally {
    globalThis.fetch = prevFetch;
    if (prevResend === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = prevResend;
    if (prevSlack === undefined) delete process.env.SLACK_WEBHOOK_URL;
    else process.env.SLACK_WEBHOOK_URL = prevSlack;
  }
});

test('AuthService.revokeToken revokes valid JWT subject in Redis and ignores invalid tokens', async () => {
  const prevSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = TEST_SECRET;
  try {
    const redis = createStubRedis();
    const authService = new AuthService({}, redis, {});
    const validToken = jwt.sign({ sub: USER_EMP, role: 'employee' }, TEST_SECRET, {
      algorithm: 'HS256',
      expiresIn: '1h',
    });

    await authService.revokeToken(validToken);
    await authService.revokeToken('not-a-valid-token');
    await authService.revokeToken(null);

    assert.deepEqual(redis.revoked, [USER_EMP]);
  } finally {
    if (prevSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevSecret;
  }
});
