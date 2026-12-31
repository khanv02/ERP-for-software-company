import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildKeysetClause,
  buildPage,
  decodeCursor,
  encodeCursor,
} from '../dist/common/http/cursor.js';
import { normalizePgTimestamptz } from '../dist/common/infra/database.service.js';
import { AppException, handlePgError } from '../dist/common/http/errors.js';
import { hashPassword, verifyPassword } from '../dist/common/security/password.js';
import { RolesGuard } from '../dist/common/security/roles.guard.js';

const SAMPLE_ID = '11111111-1111-4111-8111-111111111101';

test('cursor encode/decode round-trips with microsecond precision and rejects malformed input', () => {
  const tsWithMicros = '2026-12-07T10:00:00.123456Z';
  const token = encodeCursor(tsWithMicros, SAMPLE_ID);
  assert.deepEqual(decodeCursor(token), {
    createdAt: tsWithMicros,
    id: SAMPLE_ID,
  });
  assert.equal(decodeCursor(undefined), null);

  const clause = buildKeysetClause({ createdAt: tsWithMicros, id: SAMPLE_ID }, 2, 't');
  assert.equal(clause.sql, '(t.created_at, t.id) < ($2::timestamptz, $3::uuid)');
  assert.deepEqual(clause.params, [tsWithMicros, SAMPLE_ID]);

  assert.throws(() => decodeCursor('not-valid-cursor'), (err) => {
    assert.ok(err instanceof AppException);
    assert.equal(err.getStatus(), 400);
    assert.equal(err.code, 'INVALID_CURSOR');
    return true;
  });

  const nonIsoCursor = Buffer.from(
    JSON.stringify({ createdAt: 'Jan 1, 2026', id: SAMPLE_ID }),
    'utf8',
  ).toString('base64url');
  assert.throws(() => decodeCursor(nonIsoCursor), (err) => {
    assert.ok(err instanceof AppException);
    assert.equal(err.getStatus(), 400);
    assert.equal(err.code, 'INVALID_CURSOR');
    return true;
  });
});

test('normalizePgTimestamptz preserves full microsecond precision', () => {
  assert.equal(
    normalizePgTimestamptz('2026-12-26 18:03:43.123456+00'),
    '2026-12-26T18:03:43.123456Z',
  );
  assert.equal(
    normalizePgTimestamptz('2026-12-26 18:03:43+00'),
    '2026-12-26T18:03:43Z',
  );
  assert.equal(
    normalizePgTimestamptz('2026-12-26 18:03:43.000789+07'),
    '2026-12-26T18:03:43.000789+07:00',
  );
});

test('buildPage computes nextCursor only when limit+1 rows are present', () => {
  const rows = [
    { id: SAMPLE_ID, created_at: '2026-12-07T10:00:00.654321Z' },
    { id: '11111111-1111-4111-8111-111111111102', created_at: '2026-12-06T10:00:00.000000Z' },
  ];
  const full = buildPage(rows, 1);
  assert.equal(full.items.length, 1);
  assert.ok(full.meta.nextCursor);
  assert.equal(decodeCursor(full.meta.nextCursor).createdAt, '2026-12-07T10:00:00.654321Z');

  const last = buildPage(rows, 2);
  assert.equal(last.items.length, 2);
  assert.equal(last.meta.nextCursor, null);
});

test('password hash and verify use scrypt$<saltHex>$<hashHex> format', async () => {
  const hashed = await hashPassword('Password123!');
  assert.match(hashed, /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
  assert.equal(await verifyPassword('Password123!', hashed), true);
  assert.equal(await verifyPassword('WrongPassword!', hashed), false);
  assert.equal(await verifyPassword('Password123!', 'malformed'), false);
});

test('handlePgError maps all 13 P0001 hints, SQLSTATE codes, and redacts raw 500 DB messages', () => {
  const cases = [
    [{ message: 'locked', hint: 'LOCKED_RECORD', code: 'P0001' }, 409, 'LOCKED_RECORD'],
    [{ message: 'period locked', hint: 'PERIOD_LOCKED', code: 'P0001' }, 409, 'PERIOD_LOCKED'],
    [{ message: 'already locked', hint: 'ALREADY_LOCKED', code: 'P0001' }, 409, 'ALREADY_LOCKED'],
    [{ message: 'overlap', hint: 'PERIOD_OVERLAP', code: 'P0001' }, 409, 'PERIOD_OVERLAP'],
    [{ message: 'invalid status', hint: 'INVALID_STATUS', code: 'P0001' }, 409, 'INVALID_STATUS'],
    [{ message: 'pending items', hint: 'PENDING_ITEMS_EXIST', code: 'P0001' }, 409, 'PENDING_ITEMS_EXIST'],
    [{ message: 'self approval', hint: 'SELF_APPROVAL_FORBIDDEN', code: 'P0001' }, 403, 'SELF_APPROVAL_FORBIDDEN'],
    [{ message: 'immutable audit', hint: 'AUDIT_LOG_IMMUTABLE', code: 'P0001' }, 403, 'AUDIT_LOG_IMMUTABLE'],
    [{ message: 'missing', hint: 'NOT_FOUND', code: 'P0001' }, 404, 'NOT_FOUND'],
    [{ message: 'low balance', hint: 'INSUFFICIENT_LEAVE', code: 'P0001' }, 422, 'INSUFFICIENT_LEAVE'],
    [{ message: 'unbalanced', hint: 'UNBALANCED_JOURNAL', code: 'P0001' }, 422, 'UNBALANCED_JOURNAL'],
    [{ message: 'missing ctrl', hint: 'MISSING_CONTROL_ACCOUNT', code: 'P0001' }, 422, 'MISSING_CONTROL_ACCOUNT'],
    [{ message: 'bad offset', hint: 'INVALID_OFFSET_ACCOUNT', code: 'P0001' }, 422, 'INVALID_OFFSET_ACCOUNT'],
    [{ message: 'inactive acct', hint: 'INACTIVE_ACCOUNT', code: 'P0001' }, 422, 'INACTIVE_ACCOUNT'],
    [{ message: 'no billable', hint: 'NO_BILLABLE_TIMESHEETS', code: 'P0001' }, 409, 'NO_BILLABLE_TIMESHEETS'],
    [{ message: 'bad rate', hint: 'INVALID_BILLING_RATE', code: 'P0001' }, 422, 'INVALID_BILLING_RATE'],
    [{ message: 'bad range', hint: 'INVALID_DATE_RANGE', code: 'P0001' }, 400, 'INVALID_DATE_RANGE'],
    [{ message: 'system role', hint: 'SYSTEM_ROLE_PROTECTED', code: 'P0001' }, 409, 'SYSTEM_ROLE_PROTECTED'],
    [{ message: 'role in use', hint: 'ROLE_IN_USE', code: 'P0001' }, 409, 'ROLE_IN_USE'],
    [{ message: 'dup', code: '23505', detail: 'Key (email)=(a@b.c) already exists' }, 409, 'DUPLICATE_RECORD'],
    [{ message: 'fk', code: '23503' }, 422, 'INVALID_REFERENCE'],
    [{ message: 'chk', code: '23514' }, 422, 'CONSTRAINT_VIOLATION'],
    [{ message: 'not null', code: '23502' }, 400, 'MISSING_REQUIRED_FIELD'],
    [{ message: 'bad dt', code: '22007' }, 400, 'INVALID_INPUT_FORMAT'],
    [{ message: 'overflow', code: '22008' }, 400, 'INVALID_DATE_VALUE'],
    [{ message: 'bad uuid', code: '22P02' }, 400, 'INVALID_INPUT_SYNTAX'],
    [{ message: 'rls', code: '42501' }, 403, 'FORBIDDEN'],
    [{ message: 'serial', code: '40001' }, 409, 'SERIALIZATION_FAILURE'],
    [{ message: 'deadlock', code: '40P01' }, 409, 'DEADLOCK_DETECTED'],
  ];

  for (const [pgErr, status, code] of cases) {
    assert.throws(() => handlePgError(pgErr), (err) => {
      assert.ok(err instanceof AppException);
      assert.equal(err.getStatus(), status);
      assert.equal(err.code, code);
      return true;
    });
  }

  // Raw DB error messages must NEVER leak in 500 responses (Audit #18)
  const secretSqlMessage = 'relation "public.secret_internal_table" does not exist';
  assert.throws(
    () => handlePgError({ code: '42P01', message: secretSqlMessage }),
    (err) => {
      assert.ok(err instanceof AppException);
      assert.equal(err.getStatus(), 500);
      assert.equal(err.code, 'DATABASE_ERROR');
      const body = JSON.stringify(err.getResponse());
      assert.equal(body.includes(secretSqlMessage), false);
      return true;
    },
  );
});

test('RolesGuard enforces dynamic permissions and allows public or unrestricted routes', () => {
  const guardPublic = new RolesGuard({
    getAllAndOverride: (key) => (key === 'isPublic' ? true : undefined),
  });
  const emptyCtx = {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({ getRequest: () => ({ user: undefined }) }),
  };
  assert.equal(guardPublic.canActivate(emptyCtx), true);

  const guardOpen = new RolesGuard({
    getAllAndOverride: () => undefined,
  });
  assert.equal(guardOpen.canActivate(emptyCtx), true);

  const guardWithPerms = new RolesGuard({
    getAllAndOverride: (key) => (key === 'permissions' ? ['finance:invoices:approve'] : false),
  });
  const makePermCtx = (role, permissions) => ({
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => ({ user: role ? { role, permissions } : undefined }),
    }),
  });
  assert.equal(guardWithPerms.canActivate(makePermCtx('custom_approver', ['finance:invoices:approve'])), true);
  assert.throws(() => guardWithPerms.canActivate(makePermCtx('junior_accountant', ['finance:invoices:write'])), (err) => {
    assert.ok(err instanceof AppException);
    assert.equal(err.getStatus(), 403);
    return true;
  });
  assert.throws(() => guardWithPerms.canActivate(makePermCtx(null, [])), (err) => {
    assert.ok(err instanceof AppException);
    assert.equal(err.getStatus(), 403);
    return true;
  });
});
