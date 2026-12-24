import test from 'node:test';
import assert from 'node:assert/strict';
import { create } from '@bufbuild/protobuf';
import { FundCompositionSchema } from '../../../pb/v1/summary_pb.js';
import type { Account, Holding } from '../../../api';
import { sourceURL, shareLabel } from './geoRadar.ts';
import { exposure, overlap, positions } from './analysis.ts';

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
  assert.equal(after.rows[0].sources.length, 2);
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
  assert.equal(shareLabel(NaN), '—');
  const valid = 'https://www.justetf.com/en/';
  assert.equal(sourceURL(valid, 'justetf.com'), valid);
  for (const raw of ['http://justetf.com', 'https://justetf.com.invalid', 'https://invalid@justetf.com', 'javascript:void(0)']) {
    assert.equal(sourceURL(raw, 'justetf.com'), undefined);
  }
});
