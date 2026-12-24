import assert from 'node:assert/strict';
import test from 'node:test';
import type { Account, Holding } from '../../../api';
import { reviewPortfolio, reviewUpdates, startReview } from './review.ts';
import { recoverReview } from './recovery.ts';

const bank = {id:1,currency:'EUR',name:'Bank',balance_minor:800} as Account;
const fund = {id:7,account_id:1,instrument_id:2,instrument_isin:'IE00BK5BQT80',
  value_minor:4000,invested_minor:3500,tax_bps:2600} as Holding;

test('a stale review keeps independent edits, replaces the baseline and requires an explicit decision', () => {
  const [draft] = startReview([bank],[fund]);
  draft.positions[0].invested = 38;
  draft.balance = 0;
  const fresh = startReview([{...bank,balance_minor:850}],[{...fund,value_minor:5000}]);
  const check = (choices: boolean[]) => recoverReview([draft],fresh,choices);
  assert.equal(check([]).ready,false);
  const updated = reviewUpdates(reviewPortfolio(check([true]).drafts));
  assert.equal(updated.accountUpdates[0].expectedBalanceMinor,850n);
  assert.equal(updated.accountUpdates[0].balanceMinor,0n);
  assert.equal(updated.holdingUpdates[0].valueMinor,5000n);
  assert.equal(updated.holdingUpdates[0].expectedValueMinor,5000n);
  assert.equal(updated.holdingUpdates[0].investedMinor,3800n);
  assert.equal(reviewUpdates(reviewPortfolio(check([false]).drafts)).accountUpdates.length,0);
  assert.equal(draft.positions[0].value,40);
  assert.equal(fresh[0].balance,8.5);
  draft.statementTotal = 4000;
  assert.ok(reviewPortfolio(check([true]).drafts).invalid);
  assert.throws(() => recoverReview([draft],startReview([{...bank,currency:'USD'}],[fund]),[]));
  assert.throws(() => recoverReview([draft],startReview([bank],[]),[]));
});

test('a stale confirmation never turns into a write and a changed action cannot be silently retried', () => {
  const [draft] = startReview([bank],[fund]);
  draft.confirmed = true;
  draft.positions[0].confirmed = true;
  const fresh = startReview([{...bank,balance_minor:850}],[{...fund,value_minor:5000}]);
  const result = recoverReview([draft],fresh,[]);
  const updates = reviewUpdates(reviewPortfolio(result.drafts));
  assert.equal(updates.accountUpdates.length,0);
  assert.equal(updates.holdingUpdates[0].confirmValue,false);
  assert.equal(updates.holdingUpdates[0].confirmInvested,true);
  draft.positions[0].action = 'remove';
  assert.throws(() => recoverReview([draft],fresh,[]));
});

test('picking a different value never records it as the original statement close', () => {
  const [draft] = startReview([bank],[fund]);
  draft.positions[0].activity = [{kind:'valuation',observedOn:'2024-01-03',amount:''}];
  const fresh = startReview([bank],[{...fund,value_minor:5000}]);
  assert.equal(recoverReview([draft],fresh,[]).ready,false);
  assert.deepEqual(recoverReview([draft],fresh,[false]).drafts[0].positions[0].activity,[]);
  const kept = recoverReview([draft],fresh,[true]).drafts[0].positions[0];
  assert.equal(kept.value,40);
  assert.equal(kept.activity?.length,1);
});

test('PAC and activity alone leave daily history alone, confirmations and closing a zero position refresh it', () => {
  const [draft] = startReview([bank],[{...fund,invested_minor:0,value_minor:0}]);
  draft.ledger = [];
  const p = draft.positions[0];
  p.activity = [{kind:'fee',observedOn:'2024-01-03',amount:3}];
  assert.equal(reviewPortfolio([draft]).updatesHistory,false);
  p.action = 'stop_pac';
  assert.equal(reviewPortfolio([draft]).updatesHistory,false);
  p.action = 'close';
  assert.equal(reviewPortfolio([draft]).updatesHistory,true);
  p.action = undefined;
  draft.confirmed = true;
  assert.equal(reviewPortfolio([draft]).updatesHistory,true);
});
