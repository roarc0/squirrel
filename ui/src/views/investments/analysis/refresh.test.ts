import test from 'node:test';
import assert from 'node:assert/strict';
import { Code, ConnectError } from '@connectrpc/connect';
import { create } from '@bufbuild/protobuf';
import { FundCompositionSchema } from '../../../pb/v1/summary_pb.js';
import type { Account, Holding, Instrument } from '../../../api';
import { investmentScope } from '../filters.ts';
import { profileQueue, refreshProfiles } from './refresh.ts';

const isins = ['IE0000000001', 'IE0000000002', 'IE0000000003', 'IE0000000004'];
test('global scope includes other active currencies but excludes archived and unrelated accounts', () => {
  const accounts = ['EUR', 'USD', 'USD'].map((currency, id) => ({ id, currency, archived: id === 2 } as Account));
  const rows = isins.map((instrument_isin, account_id) => ({
    instrument_isin, account_id, instrument_id: account_id, instrument_type: 'etf',
  } as Holding));
  const scope = investmentScope(accounts, rows, ['0'], 'EUR');
  assert.equal(scope.holdings.length, 1);
  assert.deepEqual(profileQueue(scope.allHoldings, [], []), isins.slice(0, 2));
  assert.deepEqual(profileQueue([{ ...rows[0], instrument_isin: 'TICKER' }], [], []), []);
});

test('only held ETFs, including zero and repeated rows, missing weights then oldest profile first', () => {
  const holdings = isins.map((instrument_isin, instrument_id) => ({
    instrument_id, instrument_isin, instrument_type: 'etf', value_minor: 0,
  } as Holding));
  const instruments = [...isins, 'IE0000000005'].map((isin, id) => ({
    isin, id, instrument_type: 'etf', data_status: 'enriched',
    refreshed_at: id === 1 ? '2026-01-03' : '2026-02-05',
  } as Instrument));
  const funds = [0n, 1n, 3n].map(instrumentId => create(FundCompositionSchema, {
    instrumentId, holdings: [{ name: 'Example', weightBps: 100n }], holdingsAsOf: '2025-12-01',
  }));
  holdings[3].instrument_type = 'stock';
  const queue = profileQueue([...holdings, { ...holdings[2], account_id: 8 }], instruments, funds);
  assert.deepEqual(queue, [isins[2], isins[1], isins[0]]);
});

test('one failed lookup does not hide successes or retry them', async () => {
  const seen: string[] = [];
  const result = await refreshProfiles(isins, new AbortController().signal, async isin => {
    if (isin === isins[1]) throw new ConnectError('Not found', Code.NotFound);
  }, current => seen.push(current));
  assert.deepEqual(seen, isins);
  assert.deepEqual(result.remaining, [isins[1]]);
  assert.deepEqual(result.failed, [isins[1]]);
  assert.equal(result.refreshed, 3);
});

test('provider unavailability or permission failure stops the queue with remaining ISINs intact', async () => {
  for (const code of [Code.Unavailable, Code.ResourceExhausted, Code.PermissionDenied]) {
    const seen: string[] = [];
    const result = await refreshProfiles(isins, new AbortController().signal, async isin => {
      seen.push(isin);
      if (isin === isins[1]) throw new ConnectError('Test', code);
    }, () => {});
    assert.deepEqual(seen, isins.slice(0, 2));
    assert.deepEqual(result.remaining, isins.slice(1));
    assert.equal(result.refreshed, 1);
    assert.ok(result.stopped);
  }
});

test('cancellation includes the interrupted request in retry without discarding earlier failures', async () => {
  const controller = new AbortController();
  const result = await refreshProfiles(isins, controller.signal, async (isin, signal) => {
    if (isin === isins[0]) throw new ConnectError('Invalid', Code.InvalidArgument);
    if (isin === isins[2]) controller.abort();
    signal.throwIfAborted();
  }, () => {});
  assert.equal(result.refreshed, 1);
  assert.deepEqual(result.failed, [isins[0]]);
  assert.deepEqual(result.remaining, [isins[0], ...isins.slice(2)]);
  assert.equal(result.stopped, 'Cancelled');
});

test('one lookup at a time and no implicit retries', async () => {
  const seen: string[] = [];
  let busy = false;
  const result = await refreshProfiles(isins, new AbortController().signal, async isin => {
    assert.equal(busy, false);
    busy = true;
    await Promise.resolve();
    seen.push(isin);
    busy = false;
  }, () => {});
  assert.deepEqual(seen, isins);
  assert.deepEqual(result, { refreshed: 4, remaining: [], failed: [], stopped: '' });
});
