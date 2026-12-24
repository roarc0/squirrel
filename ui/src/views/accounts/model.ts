import type { Account, InterestTier, ReferenceRate } from '../../api';
import { reviewPortfolio, startReview } from '../investments/review/review.ts';

export function cashReview(account: Account, cents: number) {
  const [draft] = startReview([account], []);
  if (!draft) throw new Error('Restore the account before changing its balance.');
  draft.balance = cents / 100;
  const review = reviewPortfolio([draft]);
  if (review.invalid) throw new Error('Check the cash balance.');
  return review;
}

// Use the server's annual results, including its rounding, taxes and account fees.
// Round averages to the nearest minor unit, with ties away from zero.
export function average(annual: number, periods: 12 | 365) {
  const amount = Math.round(Math.abs(annual) / periods);
  return amount && annual < 0 ? -amount : amount;
}

export function projection(a: Pick<Account, 'archived' | 'balance_minor' | 'net_revenue_minor'>) {
  if (a.archived) return;
  return {
    monthly: average(a.net_revenue_minor, 12),
    effectiveBps: a.balance_minor > 0 ? a.net_revenue_minor / a.balance_minor * 10000 : undefined,
  };
}

export function tierRate(tier: InterestTier, rates: ReferenceRate[]) {
  const code = tier.reference_code?.toUpperCase();
  const reference = tier.fixed_rate_bps === null && code
    ? rates.find(rate => rate.code.toUpperCase() === code) : undefined;
  const base = tier.fixed_rate_bps ?? reference?.rate_bps;
  // The wire format can omit a resolved zero. Never substitute zero for a missing reference.
  const resolved = tier.resolved_rate_bps ?? (base === undefined ? undefined : base + tier.spread_bps);
  return { reference, base, resolved };
}
