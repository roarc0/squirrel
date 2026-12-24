import type { BtpBond } from '../api';

export type Target = { axis: 'years' | 'duration' | 'maturity'; value: number };

export function position(b: BtpBond, axis: Target['axis']) {
  if (axis === 'years') return b.maturity_years;
  return axis === 'duration' ? b.duration_mod : Number(b.expiry_date.slice(-4));
}

export function withinTarget(b: BtpBond, target: Target) {
  if (target.axis === 'duration' && !b.analytics_available) return false;
  const value = position(b, target.axis);
  return value > 0 && value <= target.value;
}

export function recentSnapshot(stamp: string, now: number) {
  const age = now - Date.parse(stamp);
  return age >= 0 && age <= 96 * 3600_000;
}

export function ranked(b: BtpBond) {
  return b.analytics_available && b.is_traded && b.price > 0 && b.duration_mod > 0 &&
    b.ytm_net > 0 && b.maturity_years > 0.1 && Boolean(b.snapshot_at);
}

export function matchesForTarget(bonds: BtpBond[], target: Target, now: number) {
  const distance = (b: BtpBond) => Math.abs(Math.round(position(b, target.axis) * 100) - Math.round(target.value * 100));
  return bonds.filter(b => ranked(b) && recentSnapshot(b.snapshot_at, now) &&
    distance(b) <= (target.axis === 'maturity' ? 0 : 50))
    .sort((a, b) => b.ytm_net - a.ytm_net || distance(a) - distance(b) || a.isin.localeCompare(b.isin));
}

export function annualCoupon(b: BtpBond) {
  return b.coupon > 0 || b.bond_type === 'ZeroCoupon' ? b.coupon : undefined;
}

export function couponLabel(b: BtpBond) {
  if (b.bond_type === 'Valore Insieme') return 'At maturity';
  const rate = annualCoupon(b);
  if (rate == null) return '—';
  return b.bond_type === 'Inflation' || b.bond_type === 'Italia' ? `${rate}% real` : `${rate}%`;
}

export function priceLabel(b: BtpBond) {
  return b.price > 0 ? b.price.toFixed(3).replace(/0$/, '') : '—';
}

export function timestamp(value: string) {
  return Number.isFinite(Date.parse(value))
    ? new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'Unknown';
}
