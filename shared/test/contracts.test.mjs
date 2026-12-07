import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isBalanced,
  isDateInPeriod,
  usdSchema,
  weekStartSchema,
} from '../dist/index.js';

test('usdSchema accepts valid 2-decimal floats including 19.99 and 1.15', () => {
  for (const valid of [0, 1, 19.99, 1.15, 2.3, 450900.5]) {
    assert.equal(usdSchema.safeParse(valid).success, true, `expected ${valid} valid`);
  }
  for (const invalid of [-0.01, 19.999, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.equal(usdSchema.safeParse(invalid).success, false, `expected ${invalid} invalid`);
  }
});

test('isBalanced checks double-entry balance in integer cents', () => {
  assert.equal(
    isBalanced([
      { debitUsd: 19.99, creditUsd: 0 },
      { debitUsd: 0, creditUsd: 19.99 },
    ]),
    true,
  );
  assert.equal(
    isBalanced([
      { debitUsd: 10, creditUsd: 0 },
      { debitUsd: 0, creditUsd: 9.99 },
    ]),
    false,
  );
  assert.equal(isBalanced([{ debitUsd: 10, creditUsd: 0 }]), false);
});

test('weekStartSchema requires a Monday UTC calendar date', () => {
  assert.equal(weekStartSchema.safeParse('2026-12-07').success, true);
  assert.equal(weekStartSchema.safeParse('2026-12-08').success, false);
});

test('isDateInPeriod matches inclusive start/end boundaries', () => {
  const period = { startDate: '2026-12-01', endDate: '2026-12-31' };
  assert.equal(isDateInPeriod('2026-12-01', period), true);
  assert.equal(isDateInPeriod('2026-12-31', period), true);
  assert.equal(isDateInPeriod('2026-11-30', period), false);
});
