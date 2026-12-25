import test from 'node:test';
import assert from 'node:assert/strict';
import type { Snapshot } from '../../api';
import { historyPoint, positionChanges } from '../../utils/snapshot.ts';
import { allocationHistory, positionHistory } from './history.ts';

const first: Snapshot = {
  id: 1, currency: 'EUR', observed_on: '2026-01-01', cash_minor: 900, total_minor: 1000,
  portfolio_minor: 100, invested_minor: 200,
  positions: [
    { isin: 'A', name: 'Fund', value_minor: 100, invested_minor: 150 },
    { isin: 'B', name: 'Closed', value_minor: 0, invested_minor: 50 },
  ],
};

test('separate losses, zero positions, missing instruments and undefined allocation', () => {
  assert.deepEqual(historyPoint(first), { value: 100, invested: 200, gain: -100, weight: undefined });
  assert.equal(historyPoint(first, 'A')?.weight, 100);
  assert.deepEqual(historyPoint(first, 'B'), { value: 0, invested: 50, gain: -50, weight: 0 });
  assert.equal(historyPoint(first, 'C'), undefined);
  assert.equal(historyPoint({ ...first, portfolio_minor: 0 }, 'B')?.weight, undefined);
});

test('missing basis in one account suppresses group and total gains but preserves other funds', () => {
  const partial = { ...first, missing_basis: true,
    positions: first.positions!.map(p => ({ ...p, missing_basis: p.isin === 'A' })) };
  assert.equal(historyPoint(partial)?.gain, undefined);
  assert.equal(historyPoint(partial, 'A')?.invested, undefined);
  assert.equal(historyPoint(partial, 'A')?.value, 100);
  assert.equal(historyPoint(partial, 'B')?.gain, -50);
  assert.equal(historyPoint({ ...first, invested_minor: 0 })?.gain, undefined);
});

test('match by ISIN across name changes, rank by absolute change and distinguish removal from zero', () => {
  const next = { ...first, positions: [
    { isin: 'A', name: 'Renamed', value_minor: 60, invested_minor: 150 },
    { isin: 'C', name: 'New', value_minor: 90, invested_minor: 60 },
  ] };
  assert.deepEqual(positionChanges(first, next), [
    { isin: 'C', name: 'New', delta: 90, status: 'New entry' },
    { isin: 'A', name: 'Renamed', delta: -40, status: undefined },
    { isin: 'B', name: 'Closed', delta: 0, status: 'No longer listed' },
  ]);
  assert.equal(positionChanges(first, { ...next, currency: 'USD' }), undefined);
  const aggregate = { ...first, aggregate_only: true };
  assert.equal(positionChanges(aggregate, next), undefined);
  assert.equal(historyPoint(aggregate, 'A'), undefined);
  assert.equal(historyPoint(aggregate)?.value, 100);
});

test('allocation keeps the latest leaders fixed and leaves gaps in undetailed snapshots', () => {
  const latest = { ...first, positions: ['A', 'B', 'C', 'D', 'E'].map((isin, i) => ({
    isin, name: isin, value_minor: 10 + i * 5, invested_minor: 10,
  })) };
  const lines = allocationHistory([first, { ...first, aggregate_only: true }, latest]);
  assert.deepEqual(lines.map(l => l.label), ['E', 'D', 'C', 'B', 'Others']);
  assert.deepEqual(lines[0].values, [undefined, undefined, 30]);
  assert.deepEqual(lines.at(-1)?.values, [100, undefined, 10]);
});

test('inline position history uses dated snapshots in account currency, preserving gaps and true zeros', () => {
  const history = positionHistory([
    { ...first, observed_on: '2026-03-01', positions: [] },
    { ...first, observed_on: '2026-02-01', aggregate_only: true },
    { ...first, currency: 'USD' },
    first,
  ], 'EUR', 'B');
  assert.deepEqual(history.rows.map(row => row.observed_on), ['2026-01-01', '2026-02-01', '2026-03-01']);
  assert.deepEqual(history.points.map(point => point?.value), [0, undefined, undefined]);
  assert.deepEqual(history.points.map(point => point?.invested), [50, undefined, undefined]);
});
