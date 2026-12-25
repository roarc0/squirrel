import test from 'node:test';
import assert from 'node:assert/strict';
import type { Account, Holding } from '../../api';
import { filterPositions, investmentScope } from './filters.ts';

test('show zeros by default and explain every excluded position when combining filters', () => {
  const zero: Holding = {
    id: 1, account_id: 1, instrument_id: 42, instrument_ticker: 'TEST', asset_class: 'equity',
    updated_at: '2026-01-08T00:00:00Z', value_minor: 0, invested_minor: 0, actual_bps: 0, tax_bps: 0, pac_bps: 0,
  };
  const rows = [
    zero,
    { ...zero, id: 2, account_id: 2 },
    { ...zero, id: 3, asset_class: 'bond' },
    { ...zero, id: 4, instrument_ticker: 'OTHER' },
    { ...zero, id: 5, value_confirmed_at: '2026-01-03T00:00:00Z', invested_confirmed_at: '2026-01-02T00:00:00Z', value_minor: 500, pac_bps: 10000 },
  ];
  const now = Date.parse('2026-01-08T00:00:00Z');
  const defaults = { excluded: new Map(), query: '', assetClass: null, reviewOnly: false };
  const all = filterPositions(rows, new Map(), defaults, now);
  assert.deepEqual(all.shown, rows);
  assert.equal(all.reviewCount, 4);
  const stock: Holding = { ...zero, asset_class: undefined, instrument_type: 'stock' };
  assert.deepEqual(filterPositions([stock], new Map(), { ...defaults, assetClass: 'equity' }).shown, [stock]);
  const filters = { excluded: new Map([[2, 'Account']]), query: ' teST ', assetClass: 'equity', reviewOnly: true };
  const filtered = filterPositions(rows, new Map(), filters, now);
  assert.deepEqual(filtered.shown, [zero]);
  assert.equal(filtered.reviewCount, 1);
  assert.deepEqual(filtered.hidden.map(row => row.reason), ['Account', 'Asset class', 'Search', 'Recently checked']);
});

test('workspace keeps active cash-only accounts and zero positions while intersecting account and currency filters', () => {
  const accounts = ['EUR', 'USD', 'EUR', 'GBP'].map((currency, id) => ({ id, currency, archived: id === 3 } as Account));
  const holdings = [0, 1, 3].map(account_id => ({ account_id, value_minor: 0 } as Holding));
  const all = investmentScope(accounts, holdings, ['3'], 'GBP');
  assert.equal(all.scoped, false);
  assert.deepEqual(all.holdings, holdings.slice(0, 2));
  assert.deepEqual(all.accounts, accounts.slice(0, 3));
  assert.deepEqual(all.currencies, ['EUR', 'USD']);

  const selected = investmentScope(accounts, holdings, ['0', '1'], 'EUR');
  assert.deepEqual(selected.accounts, [accounts[0]]);
  assert.deepEqual(selected.holdings, [holdings[0]]);
  assert.deepEqual(selected.allHoldings, all.holdings);
  assert.deepEqual([...selected.excluded], [[1, 'Currency'], [2, 'Account']]);
  assert.deepEqual(investmentScope(accounts, holdings, ['1'], 'EUR').accounts, []);
});
