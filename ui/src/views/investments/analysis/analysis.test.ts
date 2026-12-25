import test from 'node:test';
import assert from 'node:assert/strict';
import { create } from '@bufbuild/protobuf';
import { FundCompositionSchema } from '../../../pb/v1/summary_pb.js';
import type { Account, Holding } from '../../../api';
import { sourceURL, shareLabel } from './geoRadar.ts';
import { accountContributions, coverageReason, exposure, overlap, positions, reportDate, securityBreakdown } from './analysis.ts';

const accounts = ['EUR', 'EUR', 'USD', 'EUR'].map((currency, id) =>
  ({ id, currency, name: String(id), archived: id === 3, pac_amount_minor: id ? 0 : 101 } as Account));
const holdings = [0, 1, 2, 3, 0].map((account_id, id) => ({
  id, account_id, value_minor: id === 4 ? 0 : 1000, instrument_id: id === 4 ? 2 : 1,
  pac_bps: id === 4 ? 5000 : 0,
} as Holding));
const apple = { name: 'Apple', isin: 'US0378331005', weightBps: 1200n };
const microsoft = { name: 'Microsoft', isin: 'US5949181045', weightBps: 1000n };
const profiles = [
  create(FundCompositionSchema, {instrumentId: 1n, holdings: [apple, microsoft, {name:'Bank', weightBps:2000n}],
    countries: [{name:'USA', weightBps:6000n}, {name:'Other', weightBps:4000n}]}),
  create(FundCompositionSchema, {instrumentId: 2n, holdings: [{...apple, name:'Apple Inc.', weightBps:500n}, {...microsoft, weightBps:2000n}]}),
];

test('one position across accounts, zero planned position, unassigned cents and partial exposures', () => {
  const {funds, now, pac, remaining} = positions(accounts, holdings, 'EUR', profiles);
  assert.deepEqual([now, pac, remaining, funds.length, funds[0].accounts.length], [2000, 51, 50, 2, 2]);
  assert.equal(positions(accounts, holdings, 'USD', profiles).now, 1000);
  assert.equal(exposure(funds, 'countries', false).unknown, 800);
  const current = exposure(funds, 'holdings', false);
  assert.equal(current.unknown, 1560);
  assert.equal(current.rows[0].value, 240);
  const after = exposure(funds, 'holdings', true);
  assert.equal(after.rows[0].value, 242.55);
  assert.deepEqual(after.rows[0].sources.map(s => s.value), [240, 2.55]);
  const countries = exposure(funds, 'countries', true);
  assert.deepEqual(countries.rows[0].sources.map(s => [s.fund.id, s.value]), [[1, 1200]]);
  assert.deepEqual(countries.unknownSources.map(s => [s.fund.id, s.bps, s.value]), [[1, 4000, 800], [2, 10000, 51]]);
  assert.equal(countries.unknown + countries.rows[0].value, after.total);
  assert.equal(after.total, 2051);
  assert.equal(overlap(funds[0].holdings, funds[1].holdings), 1500);
});

test('missing, duplicate and overweight tables stay unknown, distinct securities count as zero overlap', () => {
  for (const rows of [[], [apple, apple], [apple, {...microsoft, weightBps:9000n}], [microsoft]]) {
    const {funds: [a,b]} = positions(accounts, holdings, 'EUR', [
      create(FundCompositionSchema, {instrumentId: 1n, holdings: [apple]}),
      create(FundCompositionSchema, {instrumentId: 2n, holdings: rows}),
    ]);
    assert.equal(overlap(a.holdings, b.holdings), rows.length === 1 ? 0 : undefined);
  }
  assert.equal(positions(accounts, holdings.map(h => ({...h, pac_frequency:'weekly'})), 'EUR', profiles).monthly, false);
});

test('direct stock and ETF combine only on the same ISIN', () => {
  const stock = { ...holdings[0], id: 8, instrument_id: 8, instrument_type: 'stock' as const, instrument_isin: apple.isin };
  const {funds} = positions(accounts, [holdings[0], stock], 'EUR', profiles);
  assert.equal(overlap(funds[0].holdings, funds[1].holdings), 1200);
  assert.equal(exposure(funds, 'holdings', false).rows[0].value, 1120);
});

test('coverage stays visibly partial and source links stay on the provider', () => {
  assert.equal(shareLabel(99.99), '>99.9%');
  assert.equal(shareLabel(0.01), '<0.1%');
  assert.equal(shareLabel(0.001, 2), '<0.01%');
  assert.equal(shareLabel(99.999, 2), '>99.99%');
  assert.equal(shareLabel(0, 2), '0.00%');
  assert.equal(shareLabel(undefined, 2), '—');
  assert.equal(shareLabel(NaN), '—');
  const valid = 'https://www.justetf.com/en/';
  assert.equal(sourceURL(valid, 'justetf.com'), valid);
  for (const raw of ['http://justetf.com', 'https://justetf.com.invalid', 'https://invalid@justetf.com', 'javascript:void(0)']) {
    assert.equal(sourceURL(raw, 'justetf.com'), undefined);
  }
});

test('trace a direct stock through two funds and the accounts supplying each position', () => {
  const scope = accounts.slice(0, 2).map((a, i) => ({ ...a, pac_amount_minor: i ? 10000 : 40000 }));
  const rows = [
    { ...holdings[0], instrument_id: 3, instrument_type: 'stock' as const, instrument_isin: apple.isin, value_minor: 10000 },
    { ...holdings[0], id: 8, value_minor: 300000, pac_bps: 10000, value_confirmed_at: '2026-03-16' },
    { ...holdings[1], value_minor: 100000 },
    { ...holdings[1], id: 9, value_minor: 200000, instrument_id: 2, pac_bps: 10000 },
  ];
  const reports = [500n, 300n].map((weightBps, i) => create(FundCompositionSchema, {
    instrumentId: BigInt(i + 1), holdingsAsOf: '2026-02-28', holdings: [{ ...apple, weightBps }],
  }));
  const plan = positions(scope, rows, 'EUR', reports);
  const trace = securityBreakdown(plan, apple.isin);
  for (const projected of [false, true]) {
    const { rows: [row], total } = exposure(plan.funds, 'holdings', projected);
    assert.equal(total, projected ? 660000 : 610000);
    assert.equal(row.value, projected ? trace.after : trace.now);
    assert.deepEqual(row.sources.map(s => [s.fund.id, s.bps, s.value]),
      trace.matches.map(m => [m.fund.id, m.bps, m.now + (projected ? m.added! : 0)]));
  }
  assert.equal(trace.now, 36000);
  assert.equal(trace.added, 2300);
  assert.equal(trace.after, 38300);
  assert.equal(trace.shareNow?.toFixed(2), '5.90');
  assert.equal(trace.shareAfter?.toFixed(2), '5.80');
  assert.deepEqual(trace.matches.map(r => [r.bps, r.now, r.added]), [
    [500, 20000, 2000], [300, 6000, 300], [10000, 10000, 0],
  ]);
  assert.deepEqual(trace.matches[0].fund.accounts.map(a => [a.now, a.pac, a.confirmed]),
    [[300000, 40000, '2026-03-16'], [100000, 0, undefined]]);
  assert.equal(trace.matches[0].fund.profile?.holdingsAsOf, '2026-02-28');

  const partial = positions(scope, rows, 'EUR', [reports[0],
    create(FundCompositionSchema, {instrumentId: 2n, holdings: [{ ...apple, isin: microsoft.isin }]})]);
  const limited = securityBreakdown(partial, apple.isin);
  const identified = exposure(partial.funds, 'holdings', false).rows.find(r => r.key === apple.isin)!;
  assert.equal(identified.value, 30000);
  assert.deepEqual(identified.sources.map(s => s.fund.id), [1, 3]);
  assert.deepEqual([limited.now, limited.added, limited.matches.length], [30000, 2000, 2]);
  assert.equal(limited.shareNow?.toFixed(2), '4.92');
  assert.deepEqual(limited.unreported.map(r => [r.fund.id, r.unknownBps]), [[2, 8800]]);
});

test('missing weights stay unknown and a known zero position can still receive a fractional PAC', () => {
  const rows = [holdings[4]];
  const plan = positions(accounts, rows, 'EUR', profiles);
  const trace = securityBreakdown(plan, apple.isin);
  assert.equal(trace.now, 0);
  assert.equal(trace.shareNow, undefined);
  assert.equal(trace.added, 2.55);
  assert.equal(trace.shareAfter, 5);
  assert.equal(exposure(plan.funds, 'holdings', false, true).rows.length, 2);
  assert.equal(exposure(plan.funds, 'holdings', false).rows.length, 0);

  const missing = securityBreakdown(positions(accounts, rows, 'EUR', []), apple.isin);
  assert.equal(missing.now, undefined);
  assert.equal(missing.added, undefined);
  assert.equal(missing.unreported[0].unknownBps, 10000);
  const weekly = securityBreakdown(positions(accounts, [{ ...rows[0], pac_frequency: 'weekly' }], 'EUR', profiles), apple.isin);
  assert.equal(weekly.now, 0);
  assert.equal(weekly.added, undefined);
  assert.equal(weekly.after, undefined);
  assert.equal(weekly.matches[0].added, undefined);
});

test('unknown amounts keep their own denominator and distinguish a partial report from missing research', () => {
  const etf = { instrument_type: 'etf', data_status: 'catalog' } as const;
  const report = create(FundCompositionSchema, {
    instrumentId: 1n, holdingsAsOf: '2025-01-31', asOf: '2025-02-28',
    holdings: [{...apple, weightBps:6000n}], sectors: [{name:'Technology', weightBps:10000n}],
  });
  const {funds} = positions(accounts, [
    {...holdings[0], value_minor:1000000}, {...holdings[4], value_minor:0},
  ], 'EUR', [report]);
  const current = exposure(funds, 'holdings', false, true);
  assert.deepEqual(current.unknownSources.map(s => [s.value,s.bps,coverageReason(s.fund.profile, 'holdings', s.bps, etf)]),
    [[400000,4000,'Partial report'], [0,10000,'ETF profile missing']]);
  assert.equal(current.total-current.unknown,600000);
  assert.equal(exposure(funds,'holdings',true).unknown,400051);
  assert.equal(exposure(funds,'sectors',false).unknown,0);
  assert.equal(coverageReason(report,'countries',10000,etf),'No country breakdown');
  assert.equal(coverageReason(undefined,'holdings',10000,{...etf,data_status:'enriched'}),'No security breakdown');
  assert.equal(coverageReason(undefined,'holdings',10000,{...etf,instrument_type:'stock'}),'Missing or invalid ISIN');
  assert.equal(coverageReason(undefined,'sectors',10000,{...etf,instrument_type:'stock'}),'No sector breakdown');
  assert.equal(coverageReason(undefined,'holdings',10000,{...etf,instrument_type:'bond'}),'No security breakdown');
  const duplicate = create(FundCompositionSchema, {holdings:[apple,apple]});
  assert.equal(coverageReason(duplicate,'holdings',10000,etf),'No usable weights');
  const unnamed = create(FundCompositionSchema, {holdings:[{name:'Bank',weightBps:500n}]});
  assert.equal(coverageReason(unnamed,'holdings',10000,etf),'No matching security IDs');
  assert.equal(coverageReason(report,'sectors',0,etf),'Fully identified');
  assert.equal(reportDate(report,'holdings'),'2025-01-31');
  assert.equal(reportDate(report,'sectors'),'2025-02-28');
  assert.equal(reportDate(report,'countries'),undefined);
});

test('one cent shared between brokers appears once in the contribution list', () => {
  const { funds } = positions(accounts, holdings, 'EUR', profiles);
  const parts = accountContributions(funds.map(fund => ({ fund, bps: 5 })), true);
  assert.deepEqual(parts.map(p => [p.account, p.amount]), [['0', 1], ['1', 0], ['0', 0]]);
});
