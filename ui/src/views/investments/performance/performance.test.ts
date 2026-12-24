import { test } from 'node:test';
import assert from 'node:assert/strict';
import { benchmark, periodEnding, result } from './performance.ts';

const start = '2024-01-31', end = '2024-02-29';
const row = (observedOn: string, amount: number, kind = 'valuation', isin = 'A') =>
  ({ observedOn, amountMinor: BigInt(amount), kind, isin });
const series = [{date:start,changeBps:0n}, {date:end,changeBps:1000n}];

test('calendar periods include leap day and roll back across years', () => {
  assert.deepEqual(periodEnding('2024-02-13', 'Monthly'), [start, end]);
  assert.deepEqual(periodEnding(end, 'Yearly'), ['2023-12-31','2024-12-31']);
  assert.deepEqual(periodEnding(start,'Monthly'), ['2023-12-31', start]);
});

test('cash paid in at close is not performance, opening date flows are already included', () => {
  const p = result([row(start, 10000), row(start, 10000, 'contribution'), row(end, 1000, 'contribution'), row(end, 11000)], start, end)!;
  assert.equal(p.gain, 0);
  assert.equal(p.rate, 0);
  assert.deepEqual(benchmark(p, series), {gain:1000, rate:0.1});
});

test('withdrawals, cash distributions and outside fees count once and dates weight the capital', () => {
  const p = result([row('2024-01-01',10000),row('2024-01-16',2000,'withdrawal'),
    row(start,100,'fee'), row(start,200,'dividend'), row(start,8800)], '2024-01-01',start)!;
  assert.equal(p.net,-2000);
  assert.equal(p.gain,900);
  assert.equal(p.rate,0.1);
  assert.equal(benchmark(p,[...series,{date:'2024-01-01',changeBps:0n}]),undefined);
});

test('missing marks, no capital, unmatched flows and different assets never produce invented returns', () => {
  assert.equal(result([row(start,100)],start,end),undefined);
  assert.equal(result([row(start,100),row(end,100,'valuation','B')],start,end),undefined);
  assert.equal(result([row(start,100),row(end,100),row(end,1,'fee','B')],start,end),undefined);
  assert.equal(result([row(start,0),row(end,100,'contribution'),row(end,100)],start,end)?.rate,undefined);
  const rows = [row(start,100),row(end,120),row(start,500,'valuation','B'),row(end,490,'valuation','B')];
  assert.equal(result(rows,start,end)?.gain,10);
});
