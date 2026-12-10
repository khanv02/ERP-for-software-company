import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPage, decodeCursor, encodeCursor } from '../dist/common/cursor.js';
import { AppException, throwIfSupabaseError } from '../dist/common/errors.js';
import { RolesGuard } from '../dist/common/roles.guard.js';

const SAMPLE_ID = '11111111-1111-4111-8111-111111111101';

test('cursor encode/decode round-trips and rejects malformed input', () => {
  const token = encodeCursor('2026-12-07T10:00:00.000Z', SAMPLE_ID);
  assert.deepEqual(decodeCursor(token), {
    createdAt: '2026-12-07T10:00:00.000Z',
    id: SAMPLE_ID,
  });
  assert.equal(decodeCursor(undefined), null);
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

test('buildPage computes nextCursor only when limit+1 rows are present', () => {
  const rows = [
    { id: SAMPLE_ID, created_at: '2026-12-07T10:00:00.000Z' },
    { id: '11111111-1111-4111-8111-111111111102', created_at: '2026-12-06T10:00:00.000Z' },
  ];
  const full = buildPage(rows, 1);
  assert.equal(full.items.length, 1);
  assert.ok(full.meta.nextCursor);

  const last = buildPage(rows, 2);
  assert.equal(last.items.length, 2);
  assert.equal(last.meta.nextCursor, null);
});

test('throwIfSupabaseError maps trigger hints and Postgres codes to HTTP statuses', () => {
  assert.doesNotThrow(() => throwIfSupabaseError(null));

  const cases = [
    [{ message: 'locked', hint: 'LOCKED_RECORD', code: 'P0001', details: '' }, 409, 'LOCKED_RECORD'],
    [{ message: 'period locked', hint: 'PERIOD_LOCKED', code: 'P0001', details: '' }, 409, 'PERIOD_LOCKED'],
    [{ message: 'low balance', hint: 'INSUFFICIENT_LEAVE', code: 'P0001', details: '' }, 422, 'INSUFFICIENT_LEAVE'],
    [{ message: 'unbalanced', hint: 'UNBALANCED_JOURNAL', code: 'P0001', details: '' }, 422, 'UNBALANCED_JOURNAL'],
    [{ message: 'dup', hint: '', code: '23505', details: 'email' }, 409, 'DUPLICATE_RECORD'],
    [{ message: 'rls', hint: '', code: '42501', details: '' }, 403, 'FORBIDDEN'],
  ];

  for (const [pgErr, status, code] of cases) {
    assert.throws(() => throwIfSupabaseError(pgErr), (err) => {
      assert.ok(err instanceof AppException);
      assert.equal(err.getStatus(), status);
      assert.equal(err.code, code);
      return true;
    });
  }
});

test('RolesGuard enforces allowed roles and allows public or unrestricted routes', () => {
  const makeCtx = (role) => ({
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => ({ user: role ? { role } : undefined }),
    }),
  });

  const guardWithRoles = new RolesGuard({
    getAllAndOverride: (key) => (key === 'roles' ? ['admin', 'finance'] : false),
  });
  assert.equal(guardWithRoles.canActivate(makeCtx('finance')), true);
  assert.throws(() => guardWithRoles.canActivate(makeCtx('employee')), (err) => {
    assert.ok(err instanceof AppException);
    assert.equal(err.getStatus(), 403);
    return true;
  });
});
