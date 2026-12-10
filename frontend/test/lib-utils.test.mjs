import assert from 'node:assert/strict';
import test from 'node:test';
import { formatCurrencyAmount } from '../src/lib/currency.ts';
import { escapeCsvCell } from '../src/lib/csv.ts';
import { paginate } from '../src/lib/paginate.ts';

test('formatCurrencyAmount formats USD, EUR, zero-decimal VND, and live FX rates', () => {
  assert.equal(formatCurrencyAmount(1250.5, 'USD'), '$1,250.50');
  assert.equal(formatCurrencyAmount(1250.5, 'USD', true), '$1,250.50');
  assert.equal(formatCurrencyAmount(1250, 'USD', true), '$1,250');
  assert.equal(formatCurrencyAmount(100, 'EUR'), '€92.13');
  assert.equal(formatCurrencyAmount(10, 'VND'), '259,874 ₫');
  assert.equal(formatCurrencyAmount(-50, 'USD'), '-$50.00');
  assert.equal(
    formatCurrencyAmount(1, 'VND', false, 'vi', { USD: 1, VND: 25989.5, EUR: 0.92 }),
    '25.990 ₫',
  );
});

test('paginate clamps out-of-range pages and guards invalid pageSize', () => {
  const list = ['a', 'b', 'c', 'd', 'e', 'f'];
  assert.deepEqual(paginate(list, 1, 4), {
    items: ['a', 'b', 'c', 'd'],
    page: 1,
    totalPages: 2,
    offset: 0,
  });
  assert.deepEqual(paginate(list, 99, 4), {
    items: ['e', 'f'],
    page: 2,
    totalPages: 2,
    offset: 4,
  });
  assert.deepEqual(paginate([], 3, 5), {
    items: [],
    page: 1,
    totalPages: 1,
    offset: 0,
  });
  assert.equal(paginate(list, 0, 0).items.length, 1);
});

test('escapeCsvCell neutralizes formula prefixes without corrupting numbers', () => {
  assert.equal(escapeCsvCell('=SUM(A1:A5)'), "'=SUM(A1:A5)");
  assert.equal(escapeCsvCell('+1234'), "'+1234");
  assert.equal(escapeCsvCell('@cmd'), "'@cmd");
  assert.equal(escapeCsvCell(-42.5), '-42.5');
  assert.equal(escapeCsvCell('Hello, "ERP"'), '"Hello, ""ERP"""');
});
