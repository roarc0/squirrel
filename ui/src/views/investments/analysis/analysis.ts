import type { Account, Holding } from '../../../api';
import type { FundComposition } from '../../../pb/v1/summary_pb.js';
import { accountPlan } from '../pac.ts';

const isinPattern = /^[A-Z]{2}[A-Z0-9]{9}\d$/;
export type Dimension = 'holdings' | 'countries' | 'sectors';
type Weight = { name: string; bps: number };
type Weights = Map<string, Weight>;

function weights(profile: FundComposition | undefined, dimension: Dimension): Weights {
  const result: Weights = new Map();
  let total = 0;
  for (const w of profile?.[dimension] ?? []) {
    const bps = Number(w.weightBps);
    total += bps;
    if (bps < 0 || total > 10000) return new Map();
    const name = w.name.trim();
    const key = dimension === 'holdings' ? w.isin : name.toLowerCase();
    if (!bps || !name || /^(others?|unknown|unclassified|n\/a)$/i.test(name)) continue;
    if (dimension === 'holdings' && !isinPattern.test(key)) continue;
    if (result.has(key)) return new Map();
    result.set(key, { name, bps });
  }
  return result;
}

export function positions(accounts: Account[], holdings: Holding[], currency: string, profiles: FundComposition[]) {
  const grouped = new Map<number, { holding: Holding; accounts: string[]; now: number; pac: number }>();
  let remaining = 0;
  let monthly = true;
  for (const a of accounts) {
    if (a.archived || a.currency !== currency) continue;
    const rows = holdings.filter(h => h.account_id === a.id);
    const plan = accountPlan(a, rows);
    if (plan.remaining === undefined || plan.share > 10000) monthly = false;
    else remaining += plan.remaining;
    for (const h of rows) {
      const row = grouped.get(h.instrument_id) ?? { holding: h, accounts: [], now: 0, pac: 0 };
      row.accounts.push(a.name);
      row.now += h.value_minor;
      row.pac += plan.amounts.get(h.id) ?? 0;
      grouped.set(h.instrument_id, row);
    }
  }

  const byId = new Map(profiles.map(p => [Number(p.instrumentId), p]));
  const funds = Array.from(grouped.values(), ({ holding: h, ...row }) => {
    const profile = byId.get(h.instrument_id);
    const isin = h.instrument_isin ?? '';
    const name = h.instrument_name || isin || 'Unnamed position';
    const stock = h.instrument_type === 'stock';
    const securities: Weights = stock ? new Map() : weights(profile, 'holdings');
    if (stock && isinPattern.test(isin)) securities.set(isin, { name, bps: 10000 });
    return { ...row, name, isin, id: h.instrument_id, stock, profile, holdings: securities,
      countries: weights(profile, 'countries'), sectors: weights(profile, 'sectors') };
  }).sort((a, b) => b.now - a.now || b.pac - a.pac || a.id - b.id);
  const now = funds.reduce((sum, f) => sum + f.now, 0);
  const pac = monthly ? funds.reduce((sum, f) => sum + f.pac, 0) : 0;
  return { funds, monthly, remaining, now, pac };
}

export type Fund = ReturnType<typeof positions>['funds'][number];

export function exposure(funds: Fund[], dimension: Dimension, projected: boolean) {
  const rows = new Map<string, { key: string; name: string; value: number; sources: string[] }>();
  let total = 0, known = 0;
  for (const fund of funds) {
    const amount = fund.now + (projected ? fund.pac : 0);
    total += amount;
    if (!amount) continue;
    for (const [key, w] of fund[dimension]) {
      const row = rows.get(key) ?? { key, name: w.name, value: 0, sources: [] };
      row.value += amount * w.bps;
      known += amount * w.bps;
      row.sources.push(fund.isin);
      rows.set(key, row);
    }
  }
  // Keep fractions of cents until display so tiny weights across funds still add up.
  return { total, unknown: total - known / 10000, rows: Array.from(rows.values(), r => ({
    ...r, value: r.value / 10000,
  })).sort((a, b) => b.value - a.value) };
}

export function overlap(a: Weights, b: Weights) {
  if (!a.size || !b.size) return;
  let shared = 0;
  for (const [isin, w] of a) shared += Math.min(w.bps, b.get(isin)?.bps ?? 0);
  return shared;
}
