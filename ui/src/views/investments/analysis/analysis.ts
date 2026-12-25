import type { Account, Holding, Instrument } from '../../../api';
import type { FundComposition } from '../../../pb/v1/summary_pb.js';
import { holdingClass } from '../filters.ts';
import { accountPlan } from '../pac.ts';

const isinPattern = /^[A-Z]{2}[A-Z0-9]{9}\d$/;
export type Dimension = 'holdings' | 'countries' | 'sectors';
type Weight = { name: string; bps: number };
type Weights = Map<string, Weight>;

export function weights(profile: FundComposition | undefined, dimension: Dimension): Weights {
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

export function reportDate(profile: FundComposition | undefined, dimension: Dimension) {
  if (!profile?.[dimension].length) return;
  return dimension === 'holdings' ? profile.holdingsAsOf : profile.asOf;
}

export function unidentifiedBps(table: Weights) {
  let missing = 10000;
  for (const w of table.values()) missing -= w.bps;
  return missing;
}

export function coverageReason(profile: FundComposition | undefined, dimension: Dimension, missing: number,
  instrument?: Pick<Instrument, 'instrument_type' | 'data_status'>) {
  if (!missing) return 'Fully identified';
  if (missing < 10000) return 'Partial report';
  if (instrument?.instrument_type === 'stock' && dimension === 'holdings') return 'Missing or invalid ISIN';
  if (!profile && instrument?.instrument_type === 'etf' && instrument.data_status === 'catalog') return 'ETF profile missing';
  if (profile?.[dimension].length) {
    if (dimension === 'holdings' && !profile.holdings.some(w => isinPattern.test(w.isin))) return 'No matching security IDs';
    return 'No usable weights';
  }
  return { holdings: 'No security breakdown', countries: 'No country breakdown', sectors: 'No sector breakdown' }[dimension];
}

export function positions(accounts: Account[], holdings: Holding[], currency: string, profiles: FundComposition[]) {
  type Source = { id: number; name: string; now: number; pac: number; confirmed?: string };
  const grouped = new Map<number, { holding: Holding; accounts: Source[]; now: number; pac: number }>();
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
      const pac = plan.amounts.get(h.id) ?? 0;
      row.accounts.push({ id: a.id, name: a.name, now: h.value_minor, pac, confirmed: h.value_confirmed_at });
      row.now += h.value_minor;
      row.pac += pac;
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
      assetClass: holdingClass(h),
      countries: weights(profile, 'countries'), sectors: weights(profile, 'sectors') };
  }).sort((a, b) => b.now - a.now || b.pac - a.pac || a.id - b.id);
  const now = funds.reduce((sum, f) => sum + f.now, 0);
  const pac = monthly ? funds.reduce((sum, f) => sum + f.pac, 0) : 0;
  return { funds, monthly, remaining, now, pac };
}

export type Portfolio = ReturnType<typeof positions>;
export type Fund = Portfolio['funds'][number];

export type ExposureSource = { fund: Fund; bps: number; value: number };

export function exposure(funds: Fund[], dimension: Dimension, projected: boolean, includeZero = false) {
  const rows = new Map<string, { key: string; name: string; value: number; sources: ExposureSource[] }>();
  const unknownSources: ExposureSource[] = [];
  let total = 0, unknown = 0;
  for (const fund of funds) {
    const amount = fund.now + (projected ? fund.pac : 0);
    total += amount;
    if (!amount && !includeZero) continue;
    let missing = 10000;
    for (const [key, w] of fund[dimension]) {
      const row = rows.get(key) ?? { key, name: w.name, value: 0, sources: [] };
      const weighted = amount * w.bps;
      row.value += weighted;
      missing -= w.bps;
      row.sources.push({ fund, bps: w.bps, value: weighted / 10000 });
      rows.set(key, row);
    }
    if (missing > 0) {
      unknown += amount * missing;
      unknownSources.push({ fund, bps: missing, value: amount * missing / 10000 });
    }
  }
  // Keep fractions of cents until display so tiny weights across funds still add up.
  return { total, unknown: unknown / 10000, unknownSources, rows: Array.from(rows.values(), r => ({
    ...r, value: r.value / 10000,
  })).sort((a, b) => b.value - a.value) };
}

export function securityBreakdown(portfolio: Portfolio, isin: string) {
  const { funds, monthly, now: total, pac } = portfolio;
  const matches = [];
  const unreported = [];
  let weighted = 0, contribution = 0;
  for (const fund of funds) {
    const bps = fund.holdings.get(isin)?.bps;
    const unknownBps = unidentifiedBps(fund.holdings);
    if (bps === undefined) {
      if (unknownBps) unreported.push({ fund, unknownBps });
      continue;
    }
    weighted += fund.now * bps;
    contribution += fund.pac * bps;
    matches.push({ fund, bps, unknownBps, now: fund.now * bps / 10000, added: monthly ? fund.pac * bps / 10000 : undefined });
  }
  // Keep the entire selected portfolio as denominator, including unpublished positions.
  const now = matches.length ? weighted / 10000 : undefined;
  const added = matches.length && monthly ? contribution / 10000 : undefined;
  const after = added === undefined ? undefined : (weighted + contribution) / 10000;
  const shareNow = now !== undefined && total ? weighted / (total * 100) : undefined;
  const shareAfter = after !== undefined && total + pac > 0 ? (weighted + contribution) / ((total + pac) * 100) : undefined;
  return { matches, unreported, now, added, after, shareNow, shareAfter };
}

export function overlap(a: Weights, b: Weights) {
  if (!a.size || !b.size) return;
  let shared = 0;
  for (const [isin, w] of a) shared += Math.min(w.bps, b.get(isin)?.bps ?? 0);
  return shared;
}

export function accountContributions(sources: { fund: Fund; bps: number }[], projected: boolean) {
  // Round cumulative weights so the individual accounts add up to the displayed total.
  let weighted = 0;
  return sources.flatMap(({ fund, bps }) => fund.accounts.map(account => {
    const before = Math.round(weighted / 10000);
    weighted += (account.now + (projected ? account.pac : 0)) * bps;
    return { name: fund.name, isin: fund.isin, assetClass: fund.assetClass, account: account.name,
      amount: Math.round(weighted / 10000) - before };
  }));
}
