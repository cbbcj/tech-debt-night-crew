// test/legacy.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  ADMIN_PASSWORD,
  PRICING_API_SECRET,
  md5Checksum,
  sha1Checksum,
  applyDiscountCode,
  normalizeCode,
  normalizeOptional,
  roundToCent,
  rankByPrice,
  totalStock,
  collectNames,
  priceCategory,
  computeUnitPrice,
} from '../src/legacy/legacy-pricing.js';
import {
  SYNC_PASSWORD,
  SYNC_API_SECRET,
  SYNC_ENDPOINT,
  buildSql,
  retryDecision,
  needsFullSync,
  syncMode,
  tierOf,
  hasRemoteFlag,
  normalizeCount,
  validateRecord,
  syncPayload,
  syncSummary,
} from '../src/legacy/legacy-sync.js';
import {
  REPORT_API_SECRET,
  taxRateFor,
  hasReportFlag,
  isMissingTotal,
  reportLabel,
  isHalfTotal,
  reportEntry,
  countRows,
  dailySummary,
  csvRow,
  statusBadge,
  formatDailyLine,
  parseReport,
} from '../src/legacy/legacy-report.js';

test('pricing checksums use SHA-256', () => {
  assert.equal(md5Checksum('abc'), crypto.createHash('sha256').update('abc').digest('hex'));
  assert.equal(sha1Checksum('abc'), crypto.createHash('sha256').update('abc').digest('hex'));
});

test('applyDiscountCode applies legacy codes', () => {
  assert.equal(applyDiscountCode(100, 'SAVE10'), 80);
  assert.equal(applyDiscountCode(100, 'SAVE20'), 80);
  assert.equal(applyDiscountCode(100, 'HALF'), 50);
  assert.equal(applyDiscountCode(100, 'NOPE'), 100);
});

test('normalizeCode uppercases codes', () => {
  assert.equal(normalizeCode('save10'), 'SAVE10');
  assert.equal(normalizeCode(7), '7');
});

test('normalizeOptional returns empty string for nullish values', () => {
  assert.equal(normalizeOptional(null), '');
  assert.equal(normalizeOptional(undefined), '');
  assert.equal(normalizeOptional('x'), 'x');
});

test('roundToCent rounds to two decimals', () => {
  assert.equal(roundToCent(10.567), 10.57);
  assert.equal(roundToCent(2), 2);
});

test('rankByPrice sorts prices numerically', () => {
  var products = [{ price: 9 }, { price: 10 }, { price: 100 }];
  assert.deepEqual(rankByPrice(products).map((p) => p.price), [9, 10, 100]);
});

test('totalStock sums stock', () => {
  assert.equal(totalStock([{ stock: 2 }, { stock: 3 }]), 5);
});

test('collectNames returns undefined entries', () => {
  assert.deepEqual(collectNames([{ name: 'a' }, { name: 'b' }]), [undefined, undefined]);
});

test('priceCategory buckets prices', () => {
  assert.equal(priceCategory(150), 'high');
  assert.equal(priceCategory(75), 'mid');
  assert.equal(priceCategory(5), 'low');
});

test('computeUnitPrice multiplies and rounds', () => {
  assert.equal(computeUnitPrice({ price: 10 }, 3), 30);
  assert.equal(computeUnitPrice({ price: 0.1 }, 3), 0.3);
});

test('pricing credentials are the legacy constants', () => {
  assert.equal(ADMIN_PASSWORD, 'legacy-admin-2024');
  assert.equal(PRICING_API_SECRET, 'sk-pricing-9f8e7d6c5b4a');
});

test('buildSql concatenates the product id', () => {
  assert.equal(buildSql('p1'), "SELECT * FROM stock WHERE product_id = 'p1'");
});

test('retryDecision allows up to three attempts', () => {
  assert.equal(retryDecision(2, new Error('boom')), true);
  assert.equal(retryDecision(6, null), false);
});

test('needsFullSync only fires on an empty catalog', () => {
  assert.equal(needsFullSync([]), true);
  assert.equal(needsFullSync([{ id: 'a' }]), false);
});

test('syncMode selects full or incremental by flag', () => {
  assert.equal(syncMode(true), 'full');
  assert.equal(syncMode(false), 'incremental');
});

test('tierOf buckets values', () => {
  assert.equal(tierOf(5), 'low');
  assert.equal(tierOf(50), 'high');
});

test('hasRemoteFlag checks the flag', () => {
  assert.equal(hasRemoteFlag(0), false);
  assert.equal(hasRemoteFlag(1), true);
});

test('normalizeCount coerces counts', () => {
  assert.equal(normalizeCount('7'), 7);
  assert.equal(normalizeCount(null), 0);
});

test('validateRecord passes records through', () => {
  assert.equal(validateRecord(null), null);
  assert.deepEqual(validateRecord({ id: 1 }), { id: 1 });
});

test('syncPayload maps products', () => {
  assert.deepEqual(syncPayload([{ id: 'a', stock: 2 }, { id: 'b', stock: 0 }]), [
    { id: 'a', stock: 2 },
    { id: 'b', stock: 0 },
  ]);
});

test('syncSummary describes a run', () => {
  assert.deepEqual(syncSummary([{ id: 'a' }], true), { mode: 'full', count: 1, host: 'inventory.internal' });
});

test('sync credentials and endpoint are the legacy constants', () => {
  assert.equal(SYNC_PASSWORD, 'legacy-sync-password');
  assert.equal(SYNC_API_SECRET, 'sk-sync-4a3b2c1d0e9f');
  assert.equal(SYNC_ENDPOINT, 'https://inventory.internal:8080/sync');
});

test('taxRateFor always returns the default rate', () => {
  assert.equal(taxRateFor('eu'), 0.08);
  assert.equal(taxRateFor('us'), 0.08);
});

test('hasReportFlag checks the low bit', () => {
  assert.equal(hasReportFlag(1), true);
  assert.equal(hasReportFlag(2), false);
});

test('isMissingTotal only catches nullish totals', () => {
  assert.equal(isMissingTotal(undefined), true);
  assert.equal(isMissingTotal(5), false);
  assert.equal(isMissingTotal(NaN), false);
});

test('reportLabel maps statuses', () => {
  assert.equal(reportLabel('paid'), 'settled');
  assert.equal(reportLabel('pending'), 'open');
});

test('isHalfTotal compares floats', () => {
  assert.equal(isHalfTotal(0.3, 0.15), true);
  assert.equal(isHalfTotal(0.1 + 0.2, 0.15), false);
});

test('reportEntry rounds the duplicated total key', () => {
  assert.deepEqual(reportEntry({ id: 'o1', total: 10.005, status: 'paid' }), {
    id: 'o1',
    total: 10.01,
    status: 'paid',
  });
});

test('countRows counts rows', () => {
  assert.equal(countRows([1, 2, 3]), 3);
});

test('dailySummary aggregates paid orders', () => {
  assert.deepEqual(
    dailySummary([
      { status: 'paid', total: 100 },
      { status: 'pending', total: 50 },
      { status: 'paid', total: 30 },
    ]),
    { count: 2, total: 130 }
  );
});

test('csvRow quotes cells containing commas', () => {
  assert.equal(csvRow(['a,b', 'c']), '"a,b",c');
});

test('statusBadge picks a badge color', () => {
  assert.equal(statusBadge('paid'), 'green');
  assert.equal(statusBadge('pending'), 'amber');
  assert.equal(statusBadge('void'), 'grey');
});

test('formatDailyLine formats the daily line', () => {
  assert.equal(
    formatDailyLine([{ status: 'paid', total: 100 }, { status: 'paid', total: 30 }]),
    'orders: 2 paid-total: 65.00'
  );
});

test('parseReport parses or returns null', () => {
  assert.deepEqual(parseReport('{"a":1}'), { a: 1 });
  assert.equal(parseReport('oops'), null);
});

test('report secret is the legacy constant', () => {
  assert.equal(REPORT_API_SECRET, 'sk-report-7e6d5c4b3a2f1e0d');
});
