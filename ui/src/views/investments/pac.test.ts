import test from 'node:test';
import assert from 'node:assert/strict';
import { accountPlan, availablePacBps, availablePacPercent, contributionCosts, monthlyAllocations } from './pac.ts';
import type { Holding } from '../../api';

test('available PAC percentage calculates unallocated budget correctly', () => {
  const dummyHoldings: Holding[] = [
    {
      id: 1,
      account_id: 10,
      instrument_id: 101,
      invested_minor: 1000,
      value_minor: 1200,
      tax_bps: 2600,
      actual_bps: 5000,
      ter_bps: 20,
      is_pac: true,
      pac_bps: 6000, // 60%
    },
    {
      id: 2,
      account_id: 10,
      instrument_id: 102,
      invested_minor: 500,
      value_minor: 600,
      tax_bps: 2600,
      actual_bps: 2500,
      ter_bps: 15,
      is_pac: true,
      pac_bps: 1500, // 15%
    },
    {
      id: 3,
      account_id: 20, // different account
      instrument_id: 103,
      invested_minor: 200,
      value_minor: 250,
      tax_bps: 2600,
      actual_bps: 1000,
      ter_bps: 10,
      is_pac: true,
      pac_bps: 5000,
    },
  ];

  // For account 10, 60% + 15% = 75% used, 25% left
  assert.equal(availablePacBps(10, dummyHoldings), 2500);
  assert.equal(availablePacPercent(10, dummyHoldings), 25);

  // When editing holding 1 in account 10, holding 1's 60% is excluded, so 15% used, 85% available
  assert.equal(availablePacBps(10, dummyHoldings, 1), 8500);
  assert.equal(availablePacPercent(10, dummyHoldings, 1), 85);

  // For account 20, 50% used, 50% left
  assert.equal(availablePacPercent(20, dummyHoldings), 50);

  // For an empty account with no holdings, 100% available
  assert.equal(availablePacPercent(99, dummyHoldings), 100);
});

test('available PAC percentage clamps at 0 if over-allocated', () => {
  const overAllocated: Holding[] = [
    {
      id: 1,
      account_id: 1,
      instrument_id: 101,
      invested_minor: 0,
      value_minor: 0,
      tax_bps: 2600,
      actual_bps: 0,
      ter_bps: 20,
      is_pac: true,
      pac_bps: 11000,
    },
  ];
  assert.equal(availablePacBps(1, overAllocated), 0);
  assert.equal(availablePacPercent(1, overAllocated), 0);
});

test('monthly budgets determine weighted TER and residual cents stay within the account', () => {
  const accounts = new Map([[1, { pac_amount_minor: 10000 }], [2, { pac_amount_minor: 90000 }], [3, { pac_amount_minor: 1 }]]);
  const rows = [1, 2, 3, 4].map(id => ({ id, account_id: Math.min(id, 3), pac_bps: id < 3 ? 10000 : 5000 }));
  const amounts = monthlyAllocations(rows.reverse(), accounts);
  assert.deepEqual([...amounts.values()], [10000, 90000, 1, 0]);
  assert.deepEqual(contributionCosts([1, 2].map(id => ({ itemMonthlyMinor: amounts.get(id)!, terBps: id === 1 ? 10 : 30 }))),
    { allocated: 100000, weightedTER: 28, annualFees: 3360 });
  assert.equal(monthlyAllocations([{id: 1, account_id: 1, pac_bps: 2500}], accounts).get(1), 2500);
});

test('budget, shares and actual holdings stay independent, including zero and non-monthly rows', () => {
  const account = { id: 7, pac_amount_minor: 12000 };
  const rows = [1, 2, 3, 4].map(id => ({ id, account_id: 7, pac_bps: 0, pac_frequency: 'monthly', ter_bps: 20 }));
  const idle = accountPlan(account, rows);
  assert.equal(idle.amounts.size, 4);
  assert.equal(idle.remaining, 12000);
  assert.equal(idle.share, 0);
  rows[0].pac_bps = 2500;
  const planned = accountPlan(account, rows);
  assert.equal(planned.remaining, 9000);
  assert.equal(planned.amounts.get(1), 3000);
  assert.equal(accountPlan({ ...account, pac_amount_minor: 0 }, rows).share, 2500);
  rows[1].pac_frequency = 'weekly';
  rows[1].pac_bps = 1000;
  const mixed = accountPlan(account, rows);
  assert.equal(mixed.share, 3500);
  assert.equal(mixed.remaining, undefined);
  assert.equal(mixed.amounts.get(1), 3000);
  assert.equal(mixed.amounts.get(2), undefined);
});
