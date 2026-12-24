import test from 'node:test';
import assert from 'node:assert/strict';
import type { BacktestStart } from '../../pb/v1/backtest_pb';
import { recovery, matchStarts, modelStrategy, validateStrategy } from './comparison.ts';

test('recovery begins at the deepest trough and ends only at the previous peak', () => {
  const days = (...drops: number[]) => drops.map((drawdown) => ({ drawdown }));
  assert.equal(recovery(days(0, 0.1, 0.2, 0.1, 0.05, 0, 0.1)), '3d');
  assert.equal(recovery(days(0, 0.1, 0, 0.2, 0.1)), 'Open');
  assert.equal(recovery(days(0, 0)), '—');
});

const row = (month: string, value: number, years = 3) =>
  ({
    startDate: '2010-' + month + '-01',
    endDate: 2010 + years + '-' + month + '-01',
    years,
    value,
    annualizedReturn: 0.01,
  }) as BacktestStart;

test('matching starts uses exact dates, counts ties to the cent once and excludes incomplete comparisons', () => {
  const a = [row('01', 110), row('02', 130), row('03', 140), row('04', 100), row('05', 200, 1)];
  const b = [row('04', 99), row('03', 140.001), row('01', 120), { ...row('02', 100), endDate: '2013-02-02' }];
  const result = matchStarts([a, b], 3);
  assert.deepEqual(
    result.rows.map((r) => [r.start, r.winner]),
    [
      ['2010-01-01', 1],
      ['2010-03-01', -1],
      ['2010-04-01', 0],
    ],
  );
  assert.deepEqual(result.wins, [1, 1]);
  assert.equal(result.ties, 1);
  assert.deepEqual(
    matchStarts([b, a], 3).rows.map((r) => r.winner),
    [0, -1, 1],
  );
  assert.deepEqual(matchStarts([a, b, [row('03', 130), row('04', 102)]], 3).wins, [0, 0, 1]);
  assert.equal(matchStarts([a, b], 15).rows.length, 0);
});

test('Sandbox targets and monthly splits stay separate, with missing identities surfaced for mapping', () => {
  const draft = {
    name: 'Draft',
    id: 'd',
    description: '',
    updatedAt: '',
    allocations: [
      { name: 'One', isin: 'ONE', target_pct: 75, pac_share_pct: 0 },
      { name: 'Two', target_pct: 20, pac_share_pct: 50 },
    ],
  };
  const known = new Set(['ONE', 'TWO']);
  const a = modelStrategy('A', draft, 'target_pct');
  assert.match(validateStrategy(a, known)!, /Two/);
  a.allocations[1].isin = 'TWO';
  assert.equal(validateStrategy(a, known), undefined);
  assert.equal(draft.allocations[1].isin, undefined);
  a.allocations[1].weight = 26;
  assert.match(validateStrategy(a, known)!, /100%/);
  a.allocations[1].weight = 20;
  a.allocations[1].isin = 'ONE';
  assert.match(validateStrategy(a, known)!, /twice/);
  const b = modelStrategy('B', draft, 'pac_share_pct');
  assert.deepEqual(
    b.allocations.map((r) => r.weight),
    [0, 50],
  );
  b.allocations[1].isin = 'TWO';
  assert.equal(validateStrategy(b, new Set(['TWO'])), undefined);
});
