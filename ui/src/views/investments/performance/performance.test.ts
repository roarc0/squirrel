import { test } from 'node:test';
import assert from 'node:assert/strict';
import { benchmark, breakdown, contributors, defaultPeriod, periodEnding, positions, result, waterfall } from './performance.ts';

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

test('missing closes distinguish an explicit zero from no statement, including inactive positions', () => {
  const names = new Map([['A','North'], ['B','Lake'], ['C','Pine']]);
  const rows = positions([row(start, 0), row(end, 0), row(start, 200000, 'valuation', 'B')], names, start, end);
  assert.deepEqual(rows.map(p => [p.isin, p.open, p.close, p.period?.gain]), [
    ['A', 0, 0, 0], ['B', 200000, undefined, undefined], ['C', undefined, undefined, undefined],
  ]);
});

test('explain a higher balance with an investment loss and trace it to statement entries', () => {
  const fee = row('2024-02-20', 500, 'fee');
  const p = result([row(start, 1000000), row(start, 700, 'fee'), row('2024-02-02', 50000, 'contribution'),
    row('2024-02-10', 2000, 'dividend'), fee, row('2024-02-25', 1030000), row(end, 1042000)], start, end)!;
  const steps = breakdown(p);
  assert.deepEqual(steps.map(s => s.total), [1042000, 42000, -8000, -8000, -6000, -6500]);
  assert.equal(steps.at(-1)?.total, p.gain);
  assert.deepEqual(steps.at(-1)?.entries, [fee]);
  assert.deepEqual(steps[0].entries, [row(end, 1042000)]);
  const { rows, low, high } = waterfall(steps);
  assert.deepEqual([low, high], [-8000, 42000]);
  assert.deepEqual(rows.map(s => [s.label, s.amount, s.total]), [
    ['Value change', 42000, 42000], ['Contributions', -50000, -8000],
    ['Dividends paid out', 2000, -6000], ['External fees', -500, -6500], ['Net result', -6500, -6500],
  ]);
  assert.deepEqual(rows[0].entries, [...p.opening, ...p.closing]);
  assert.deepEqual(rows[3].entries, [fee]);
  assert.equal(rows.at(-1)?.entries.length, 5);
});

test('statement date suggestions stay in the past and ignore cash flow dates', () => {
  const today = '2024-03-15';
  assert.deepEqual(defaultPeriod([], today), [start, end]);
  assert.deepEqual(defaultPeriod([row(start, 0), row(end, 1000, 'contribution')], today), [start, today]);
  assert.deepEqual(defaultPeriod([row(today, 100)], today), [end, today]);
  assert.deepEqual(defaultPeriod([row(end, 0), row(start, 0)], today), [start, end]);
});

test('zero adjustments stay unsigned for closed positions', () => {
  const p = result([row(start, 0), row(end, 0)], start, end)!;
  assert.deepEqual(breakdown(p).map(s => s.amount), [0, 0, 0, 0, 0, 0]);
  const { low, high, rows } = waterfall(breakdown(p));
  assert.deepEqual([low, high, rows[0].amount], [0, 0, 0]);
});

test('rank contributors by money and reconcile a large loss against a higher percentage gain', () => {
  const names = new Map([['B', 'Lake'], ['A', 'North'], ['C', 'Pine']]);
  const entries = [row(start, 10000), row(end, 12000),
    row(start, 990000, 'valuation', 'B'), row(end, 980100, 'valuation', 'B'),
    row(start, 0, 'valuation', 'C'), row(end, 0, 'valuation', 'C')];
  const { ranked, gains, losses } = contributors(positions(entries, names, start, end))!;
  assert.deepEqual(ranked.map(r => [r.isin, r.period.gain, r.period.rate]), [
    ['A', 2000, 0.2], ['C', 0, undefined], ['B', -9900, -0.01],
  ]);
  assert.equal(gains + losses, -7900);
  assert.equal(gains + losses, result(entries, start, end)!.gain);
  assert.equal(contributors(positions(entries.slice(0, -1), names, start, end)), undefined);
});

test('cash flows, paid dividends and fees reconcile even when net gains cancel', () => {
  const entries = [row(start, 10000), row(end, 16000), row(end, 5000, 'contribution'),
    row(end, 200, 'dividend'), row(end, 100, 'fee'),
    row(start, 40000, 'valuation', 'B'), row(end, 38900, 'valuation', 'B')];
  const { ranked, gains, losses } = contributors(positions(entries, new Map([['A', 'North'], ['B', 'Lake']]), start, end))!;
  assert.equal(ranked[0].period.afterFlows, 1000);
  assert.deepEqual([gains, losses, result(entries, start, end)!.gain], [1100, -1100, 0]);
});
