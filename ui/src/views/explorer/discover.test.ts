import assert from 'node:assert/strict';
import test from 'node:test';
import type { Instrument } from '../../api.ts';
import { computeInstrumentScore } from '../../utils/rankFilters.ts';
import { discover } from './discover.ts';

function fund(isin: string, patch: Partial<Instrument> = {}) {
  const instrument: Instrument = {
    id: 1, isin, name: 'Example fund', instrument_type: 'etf', ucits: true, data_status: 'enriched',
    asset_class: 'equity', investment_focus: 'Equity, World', index_name: 'Index ' + isin,
    currency_hedged: false, starred: false, distribution: 'accumulating', replication: 'physical_full',
    fund_currency: 'EUR', ter_bps: 10, fund_size_million: 100,
    tracking_difference_bps: null, tracking_error_bps: null, ...patch,
  };
  return { instrument, score: computeInstrumentScore(instrument) };
}

test('show three distinct benchmarks by Finder score, independent of stars and input order', () => {
  const rows = [
    fund('Z', { starred: true, index_name: 'Index-A', ter_bps: 11 }),
    fund('B'), fund('A'), fund('D'), fund('C', { tracking_error_bps: 0 }),
  ];
  for (const input of [rows, rows.toReversed()]) {
    const [group] = discover(input);
    assert.equal(group.title, 'Global equities');
    assert.equal(group.count, 5);
    assert.deepEqual(group.picks.map(row => row.peers), [1, 2, 1]);
    assert.deepEqual(group.picks.map(row => row.instrument.isin), ['C', 'A', 'B']);
  }
});

test('skip unscored profiles, ambiguous fees and missing exposure', () => {
  assert.deepEqual(discover([
    fund('A', { ucits: false }), fund('B', { instrument_type: 'etc' }),
    fund('C', { data_status: 'catalog' }), fund('D', { ter_bps: 0 }),
    fund('E', { investment_focus: '', index_name: '-' }),
  ]), []);
});

test('specific exposures take priority over region and equity strategies stay out of bonds', () => {
  const groups = discover([
    fund('A', { strategy: 'factor', index_name: 'World Quality' }),
    fund('B', { investment_focus: 'Equity, Europe, Small Cap' }),
    fund('C', { investment_focus: 'Equity, Emerging Markets' }),
    fund('D', { investment_focus: 'Bonds, World, Corporate', asset_class: 'bond', strategy: 'dividend' }),
    fund('E', { investment_focus: 'Equity, World, Technology', index_name: '' }),
  ]);
  assert.deepEqual(Object.fromEntries(groups.map(g => [g.title, g.picks[0].instrument.isin])), {
    Factors: 'A', 'Small caps': 'B', 'Emerging markets': 'C', 'Fixed income': 'D', 'Sectors & themes': 'E',
  });
});

test('do not classify by an excluded region or merge unrelated missing indices', () => {
  const groups = discover([
    fund('A', { index_name: 'World ex USA' }),
    fund('B', { index_name: 'N/A', investment_focus: 'Equity, Europe' }),
    fund('C', { index_name: 'N/A', investment_focus: 'Equity, North America' }),
  ]);
  assert.deepEqual(groups.map(g => [g.title, g.picks[0].exposure]), [
    ['Global equities', 'World ex USA'], ['Europe', 'Equity, Europe'], ['North America', 'Equity, North America'],
  ]);
});
