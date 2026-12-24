import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { BtpBond } from '../api';
import { annualCoupon, couponLabel, matchesForTarget, priceLabel, withinTarget } from './btpRank.ts';

const now = Date.parse('2026-03-04T10:00:00Z');
const bond = { isin: 'A', bond_type: 'Fixed', coupon: 3, price: 99.915, is_traded: true, snapshot_at: '2026-03-03T17:00:00Z',
  analytics_available: true, maturity_years: 6, expiry_date: '01/03/2032', duration_mod: 5.1, ytm_net: 3 } as BtpBond;

test('duration window uses net yield at the quote, then nearest duration, distinct from maturity', () => {
  const bonds = [bond, { ...bond, isin: 'B', duration_mod: 5.6, ytm_net: 3.2 },
    { ...bond, isin: 'C', duration_mod: 4.6 }, { ...bond, isin: 'D', duration_mod: 5.61, ytm_net: 5 }];
  assert.deepEqual(matchesForTarget(bonds, { axis: 'duration', value: 5.1 }, now).map(b => b.isin), ['B', 'A', 'C']);
  assert.equal(matchesForTarget(bonds, { axis: 'maturity', value: 2032 }, now)[0].isin, 'D');
  assert.equal(matchesForTarget(bonds, { axis: 'maturity', value: 2031 }, now).length, 0);
  assert.equal(priceLabel(bond), '99.915');
  assert.equal(annualCoupon({ ...bond, bond_type: 'Valore', coupon: 0 }), undefined);
});

test('missing, old, unpriced and ineligible issues never earn a suggestion', () => {
  const exclusions = [{ snapshot_at: '' }, { snapshot_at: '2026-02-26' }, { snapshot_at: '2026-03-05' },
    { price: 0 }, { is_traded: false }, { analytics_available: false }, { maturity_years: 0.1 }, { ytm_net: 0 }];
  assert.deepEqual(matchesForTarget(exclusions.map(patch => ({ ...bond, ...patch })), { axis: 'duration', value: 5 }, now), []);
});

test('target suggestions include verified retail schedules and exclude unmodeled issues', () => {
  const retail = { ...bond, bond_type: 'Valore Insieme', isin: 'B', coupon: 0, ytm_net: 3.2 };
  const indexed = { ...bond, bond_type: 'Inflation', isin: 'C', analytics_available: false, ytm_net: 6 };
  assert.deepEqual(matchesForTarget([bond, indexed, retail], { axis: 'duration', value: 5 }, now).map(b => b.isin), ['B', 'A']);
  assert.equal(annualCoupon(retail), undefined);
  assert.equal(couponLabel(retail), 'At maturity');
  assert.equal(couponLabel(indexed), '3% real');
});

test('upper limit includes the target and measures actual maturity separately from duration', () => {
  const b = { ...bond, duration_mod: 1.9, maturity_years: 2 };
  const target = { axis: 'years', value: 2 } as const;
  const later = { ...b, maturity_years: 2.01, isin: 'later' };
  assert.ok(withinTarget(b, target));
  assert.ok(!withinTarget(later, target));
  assert.ok(withinTarget(later, { axis: 'duration', value: 2 }));
  assert.ok(!withinTarget({ ...b, analytics_available: false }, { axis: 'duration', value: 2 }));
  assert.ok(withinTarget(bond, { axis: 'maturity', value: 2032 }));
  assert.ok(!withinTarget(bond, { axis: 'maturity', value: 2031 }));
  assert.equal(matchesForTarget([b, later], target, now).length, 2);
});
