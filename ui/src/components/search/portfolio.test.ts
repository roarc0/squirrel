import assert from 'node:assert/strict';
import test from 'node:test';
import type { Account, Holding, Instrument } from '../../api';
import { portfolioIndex, searchPortfolio } from './portfolio.ts';

const accounts = ['North', 'South', 'Archived', 'Reserve'].map((name, id) => ({
  id: id + 1, name, currency: 'EUR', institution: 'Example Bank', archived: name === 'Archived',
  balance_minor: 987654, notes: 'private',
} as Account));
const instruments = ['World', 'Small', 'Index'].map((name, id) => ({
  id, name, ticker: 'X' + id, isin: 'IE000000000' + id, instrument_type: 'etf',
} as Instrument));
const holdings = [1, 2, 1, 3, 99].map((account_id, id) => ({
  id: id + 10, account_id, instrument_id: id === 2 ? 1 : 0, value_minor: 0, notes: 'private',
} as Holding));
const index = portfolioIndex(accounts, holdings, instruments);

test('account opens a filtered view or a review with all its own positions, including zero', () => {
  const commands = searchPortfolio(index, 'north');
  const account = commands[0];
  assert.ok(account.kind === 'account');
  assert.equal(account.accountId, 1);
  const review = commands[1];
  assert.ok(review.kind === 'update');
  assert.deepEqual(review.scope, {accountIds:[1], holdingIds:[10, 12], label:'North'});
  const cash = searchPortfolio(index, 'update reserve')[0];
  assert.ok(cash.kind === 'update');
  assert.deepEqual(cash.scope.holdingIds, []);
  assert.equal(searchPortfolio(index, 'archived').length, 0);
});

test('one detail and comparison per ISIN with independent edits across accounts', () => {
  const hits = searchPortfolio(index, instruments[0].isin);
  assert.equal(hits[0].kind, 'detail');
  assert.equal(hits.filter(h => h.kind === 'detail').length, 1);
  assert.equal(hits.filter(h => h.kind === 'compare').length, 1);
  const updates = hits.filter(h => h.kind === 'update');
  assert.deepEqual(updates.map(h => h.scope.holdingIds), [[10], [11]]);
  const scoped = searchPortfolio(index, 'update  X0 south')[0];
  assert.ok(scoped.kind === 'update');
  assert.deepEqual([scoped.scope.accountIds, scoped.scope.holdingIds], [[2], [11]]);
  assert.equal(searchPortfolio(index, 'compare X0')[0].kind, 'compare');
  const catalog = searchPortfolio(index, 'compare index')[0];
  assert.ok(catalog.kind === 'compare');
  assert.equal(catalog.isin, instruments[2].isin);
});

test('empty query reveals no personal results and private fields never enter search', () => {
  assert.deepEqual(searchPortfolio(index, ' '), []);
  assert.doesNotMatch(JSON.stringify(index), /private|987654/);
  assert.equal(searchPortfolio(index, 'private').length, 0);
  assert.equal(searchPortfolio(index, '987654').length, 0);
});

test('a missing catalog row leaves a holding editable without offering an unusable comparison', () => {
  const holding = { ...holdings[0], instrument_name: 'Local ETF', instrument_isin: 'IE0000000009' };
  const local = portfolioIndex(accounts, [holding], []);
  assert.deepEqual(searchPortfolio(local, 'local').map(c => c.kind), ['detail', 'update']);
  assert.deepEqual(searchPortfolio(local, 'compare local'), []);
  assert.deepEqual(searchPortfolio(local, 'update local').map(c => c.kind), ['update']);
});
