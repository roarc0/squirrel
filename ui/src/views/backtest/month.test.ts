import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectMonth } from './month.ts';

const series = [
  { date: '2024-03-30', value: 9900, contributed: 9900 },
  { date: '2024-03-31', value: 10000, contributed: 9900 },
  { date: '2024-04-01', value: 10500, contributed: 10400 },
  { date: '2024-04-30', value: 10400, contributed: 10400 },
  { date: '2024-05-01', value: 10900.128, contributed: 10900 },
];

test('a deposit can raise the balance during a losing month', () => {
  assert.deepEqual(inspectMonth(series, { year: 2024, month: 4 }), {
    start: 1, end: 3, initial: false, opening: 1000000, closing: 1040000,
    deposits: 50000, change: 40000, result: -10000,
  });
});

test('partial months exclude initial funding and reconcile the displayed cents', () => {
  const opening = inspectMonth(series, { year: 2024, month: 3 })!;
  assert.deepEqual([opening.initial, opening.opening, opening.deposits, opening.result], [true, 990000, 0, 10000]);
  const last = inspectMonth(series, { year: 2024, month: 5 })!;
  assert.deepEqual([last.start, last.end, last.deposits, last.result], [3, 4, 50000, 13]);
  assert.equal(last.opening + last.deposits + last.result, last.closing);
  assert.equal(inspectMonth(series, { year: 2025, month: 4 }), undefined);
});
