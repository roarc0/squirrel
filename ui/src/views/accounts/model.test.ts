import assert from 'node:assert/strict';
import test from 'node:test';
import type { Account, InterestTier } from '../../api';
import { reviewUpdates } from '../investments/review/review.ts';
import { average, cashReview, projection, tierRate } from './model.ts';

test('annual net includes the fee even when no cash can earn interest', () => {
  const account = { archived: false, balance_minor: 10000, net_revenue_minor: 150 };
  assert.deepEqual(projection(account), { monthly: 13, effectiveBps: 150 });
  assert.deepEqual(projection({ ...account, balance_minor: 0, net_revenue_minor: -150 }), { monthly: -13, effectiveBps: undefined });
  assert.equal(projection({ ...account, archived: true }), undefined);
  assert.equal(average(-1, 12), 0);
  assert.equal(average(-183, 365), -1);
});

test('zero fixed rates and linked rates offset by spreads differ from a missing reference', () => {
  const tier: InterestTier = { fixed_rate_bps: null, spread_bps: -225, reference_code: 'ref', up_to_minor: null };
  const rate = { code: 'REF', label: 'Sample', rate_bps: 225, observed_on: '2026-04-15' };
  assert.deepEqual(tierRate(tier, [rate]), { reference: rate, base: 225, resolved: 0 });
  assert.equal(tierRate(tier, []).resolved, undefined);
  assert.equal(tierRate({ ...tier, fixed_rate_bps: 0, spread_bps: 0 }, []).resolved, 0);
  assert.equal(tierRate({ ...tier, resolved_rate_bps: -25 }, [rate]).resolved, -25);
});

test('inline cash sends one checked update with its original currency and balance, including zero', () => {
  const account = { id: 8, currency: 'USD', balance_minor: 300, archived: false } as Account;
  const review = cashReview(account, 0);
  assert.equal(review.updatesHistory, true);
  const { accountUpdates, ...rest } = reviewUpdates(review);
  assert.deepEqual(accountUpdates, [{
    accountId: 8n, balanceMinor: 0n, expectedBalanceMinor: 300n, expectedCurrency: 'USD', confirmUnchanged: undefined,
  }]);
  for (const changes of Object.values(rest)) assert.deepEqual(changes, []);
  assert.equal(reviewUpdates(cashReview(account, 300)).accountUpdates.length, 0);
  assert.throws(() => cashReview({ ...account, archived: true }, 50));
  assert.throws(() => cashReview(account, -1));
});
