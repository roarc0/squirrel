import test from 'node:test';
import assert from 'node:assert/strict';
import { create } from '@bufbuild/protobuf';
import { FundCompositionSchema } from '../../../pb/v1/summary_pb.js';
import type { Account, Holding } from '../../../api';
import { positions } from './analysis.ts';
import { investmentInputs, researchChanges } from './changes.ts';

const accounts = ['EUR','EUR','USD'].map((currency,id) => ({ id, currency, pac_amount_minor: 10000 } as Account));
const holdings = accounts.map(({id}) => ({
  id, account_id:id, instrument_id:1, instrument_isin:'IE00BK5BQT80', pac_bps:10000,
  value_minor:id ? 400000 : 600000, invested_minor:100000,
} as Holding));
const profile = (bps: bigint, asOf: string) => create(FundCompositionSchema, {
  instrumentId:1n, asOf, countries:[{name:'Italy',weightBps:bps}],
  holdingsAsOf:'2025-01-31', holdings:[{name:'Stock',isin:'US0378331005',weightBps:1000n}],
});
const old = profile(5000n,'2025-01-31');
const current = profile(5800n,'2025-02-28');
const {funds} = positions(accounts,holdings,'EUR',[current]);
const refreshed = new Set([holdings[0].instrument_isin!]);

test('same funds at fixed values explain €800 of new country coverage without mixing currencies or report dates', () => {
  const change = researchChanges(funds,[old],refreshed,'countries',false);
  assert.equal(change.delta,80000);
  assert.equal(change.reports.length,1);
  const [report] = change.reports;
  assert.deepEqual([report.beforeDate,report.afterDate],['2025-01-31','2025-02-28']);
  assert.deepEqual([report.before,report.after],[500000,580000]);
  assert.equal(researchChanges(funds,[old],refreshed,'countries',true).delta,81600);
  const security = researchChanges(funds,[old],refreshed,'holdings',false);
  assert.equal(security.delta,0);
  assert.equal(security.reports[0].afterDate,'2025-01-31');
  assert.deepEqual(security.reports[0].rows,[]);
  assert.equal(researchChanges(funds,[old],new Set(),'countries',false).reports.length,0);
});

test('missing weights remain absent, including a replacement with unchanged overall coverage', () => {
  const prior = profile(5800n,'2024-12-31');
  prior.countries[0].name = 'France';
  const swap = researchChanges(funds,[prior],refreshed,'countries',false);
  assert.equal(swap.delta,0);
  assert.deepEqual(swap.reports[0].rows.map(r => [r.name,r.before,r.after]).sort(),
    [['France',5800,undefined],['Italy',undefined,5800]]);
  assert.equal(researchChanges(funds,[],refreshed,'countries',false).delta,580000);
  const empty = positions(accounts,holdings,'EUR',[]).funds;
  assert.equal(researchChanges(empty,[prior],refreshed,'countries',false).delta,-580000);
});

test('any amount, PAC or position change cancels comparison even if totals match', () => {
  const input = investmentInputs(accounts,holdings);
  assert.equal(investmentInputs([...accounts].reverse(),[...holdings].reverse()),input);
  assert.equal(investmentInputs(accounts,holdings.map(h => ({...h,instrument_name:'New name'}))),input);
  for (const patch of [{value_minor:0},{invested_minor:0},{pac_bps:0},{instrument_id:9},{account_id:9}])
    assert.notEqual(investmentInputs(accounts,[{...holdings[0],...patch},...holdings.slice(1)]),input);
  assert.notEqual(investmentInputs(accounts,holdings.map((h,i) => ({...h,value_minor:h.value_minor+[1,-1,0][i]}))),input);
  assert.notEqual(investmentInputs(accounts.map(a => ({...a,pac_amount_minor:0})),holdings),input);
  assert.notEqual(investmentInputs(accounts,holdings.slice(1)),input);
});
