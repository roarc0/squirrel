import test from 'node:test';
import assert from 'node:assert/strict';
import { create } from '@bufbuild/protobuf';
import { FundCompositionSchema } from '../../pb/v1/summary_pb.js';
import type { Account, Holding, Instrument, Snapshot } from '../../api';
import { positions } from '../investments/analysis/analysis.ts';
import { latestChanges, mostOverlap, pacPreview, staleAmounts, staleProfiles } from './checks.ts';

const accounts = [1, 2].map(id => ({
  id, name: 'Test ' + id, balance_minor: 300, currency: 'EUR', pac_amount_minor: 100,
} as Account));
const holdings = [1, 1, 2].map((instrument_id, id) => ({
  id, account_id: id === 1 ? 2 : 1, instrument_id, instrument_type: 'etf', instrument_isin: 'Fund ' + instrument_id,
  invested_minor: 50, value_minor: 100, pac_bps: 5000,
} as Holding));
const profiles = [1, 2].map(id => create(FundCompositionSchema, {
  instrumentId: BigInt(id), holdings: [{ name: 'Example', isin: 'US0378331005', weightBps: BigInt(id * 1000) }],
}));

test('compares latest saved currency with current cash and grouped positions, preserving missing basis', () => {
  const prior: Snapshot = {id: 1, currency: 'EUR', observed_on: '2026-03-01', cash_minor: 500, total_minor: 750,
    portfolio_minor: 250, invested_minor: 200, positions: [{ isin: 'Fund 1', name:'Demo', value_minor:250, invested_minor:200 }]};
  const rows = [{ ...prior, observed_on:'2026-03-04' }, { ...prior, observed_on:'2026-03-05' }, { ...prior, currency: 'USD', observed_on: '2026-03-03' }, prior, { ...prior, observed_on:'2026-01-01' }];
  const current = [{...holdings[0], invested_minor:0}, ...holdings.slice(1)];
  const result = latestChanges(accounts, current, rows, 'EUR', '2026-03-04')!;
  assert.equal(result.before, prior);
  assert.equal(result.cash, 600);
  assert.equal(result.value, 300);
  assert.equal(result.invested, undefined);
  assert.deepEqual(result.changes?.map(r => r.delta), [100, -50]);
  assert.equal(latestChanges(accounts, current, [{ ...prior, aggregate_only:true }], 'EUR', '2026-03-04')?.changes, undefined);
  assert.equal(latestChanges(accounts, current, [], 'EUR'), undefined);
});

test('overlap excludes zero-value ETF positions and missing lists, retaining a measured zero', () => {
  const {funds} = positions(accounts, holdings, 'EUR', profiles);
  assert.equal(mostOverlap(funds)?.bps, 1000);
  assert.equal(mostOverlap([funds[0], { ...funds[1], now: 0 }]), undefined);
  assert.equal(mostOverlap([funds[0], { ...funds[1], holdings: new Map() }]), undefined);
  assert.equal(mostOverlap([funds[0], { ...funds[1], holdings: new Map([['other', {name:'Other', bps:20}]]) }])?.bps, 0);
});

test('PAC simulation changes one budget, preserves cents and original data, and separates unidentified weights', () => {
  const result = pacPreview(accounts, holdings, 'EUR', profiles, 1, 201)!;
  assert.equal(result.plan.pac, 251);
  assert.equal(result.plan.remaining, 50);
  assert.equal(result.after.total, 551);
  assert.equal(result.after.rows[0].value, 75.1);
  assert.equal(result.after.unknown, 475.9);
  assert.equal(accounts[0].pac_amount_minor, 100);
  assert.equal(pacPreview(accounts, [{...holdings[0],pac_frequency:'weekly'}], 'EUR', profiles, 1, 100), undefined);
});

test('old and unknown confirmations stay distinct from recent record edits', () => {
  const now = Date.parse('2026-03-08T12:00:00Z');
  const recent = '2026-03-08T11:00:00Z';
  const h = {...holdings[0], updated_at:recent, value_confirmed_at:recent, invested_confirmed_at:'2026-03-01T12:00:00Z'};
  const rows = staleAmounts([accounts[0]], [h], now);
  assert.deepEqual(rows.map(r => r.field), ['Cash', 'Invested']);
  assert.equal(rows[1].date, h.invested_confirmed_at);
});

test('research freshness is by ETF, independent of the last amount check', () => {
  const now = Date.parse('2026-03-08T12:00:00Z');
  const item = {id: 1, data_status:'enriched', refreshed_at:'2026-03-08T11:00:00Z'} as Instrument;
  assert.equal(staleProfiles(holdings, [item], now).length, 1);
  assert.equal(staleProfiles(holdings, [{...item, data_status:'catalog'}], now).length, 2);
  assert.equal(staleProfiles(holdings, [{...item, refreshed_at:'2026-01-03T11:00:00Z'}], now)[0].status, '2026-01-03');
});
