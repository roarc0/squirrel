import type { Account, Holding, Instrument, Snapshot } from '../../api';
import type { FundComposition } from '../../pb/v1/summary_pb.js';
import { checkAge, localDateISO, missingCostBasis } from '../../utils/format.ts';
import { exposure, overlap, positions, type Fund } from '../investments/analysis/analysis.ts';
import { positionChanges } from '../investments/history.ts';

export function latestChanges(accounts: Account[], holdings: Holding[], snapshots: Snapshot[], currency: string, today = localDateISO()) {
  const before = snapshots.filter(s => s.currency === currency && s.observed_on <= today)
    .sort((a, b) => b.observed_on.localeCompare(a.observed_on))[0];
  if (!before) return;
  const cash = accounts.reduce((sum, a) => sum + a.balance_minor, 0);
  const value = holdings.reduce((sum, h) => sum + h.value_minor, 0);
  const invested = holdings.some(h => missingCostBasis(h.value_minor, h.invested_minor))
    ? undefined : holdings.reduce((sum, h) => sum + h.invested_minor, 0);
  const byISIN = new Map<string, NonNullable<Snapshot['positions']>[number]>();
  for (const h of holdings) {
    const isin = h.instrument_isin;
    if (!isin) return { before, cash, value, invested };
    const row = byISIN.get(isin) ?? { isin, name: h.instrument_name || isin, value_minor: 0, invested_minor: 0 };
    row.value_minor += h.value_minor;
    row.invested_minor += h.invested_minor;
    byISIN.set(isin, row);
  }
  const changes = positionChanges(before, { ...before, positions: [...byISIN.values()] });
  return { before, cash, value, invested, changes };
}

export function mostOverlap(funds: Fund[]) {
  const comparable = funds.filter(f => f.now > 0 && f.holdings.size);
  let best: { a: Fund; b: Fund; bps: number; ties: number; count: number } | undefined;
  for (const [i, a] of comparable.entries()) {
    for (let j = i + 1; j < comparable.length; j++) {
      const b = comparable[j];
      const bps = overlap(a.holdings, b.holdings)!;
      if (!best || bps > best.bps) best = { a, b, bps, ties: 1, count: comparable.length };
      else if (bps === best.bps) best.ties++;
    }
  }
  return best;
}

export function pacPreview(accounts: Account[], holdings: Holding[], currency: string, profiles: FundComposition[],
  accountId: number, budget: number) {
  const draft = accounts.map(a => a.id === accountId ? { ...a, pac_amount_minor: budget } : a);
  const plan = positions(draft, holdings, currency, profiles);
  if (!plan.monthly) return;
  return { plan, before: exposure(plan.funds, 'holdings', false), after: exposure(plan.funds, 'holdings', true) };
}

export function staleAmounts(accounts: Account[], holdings: Holding[], now = Date.now()) {
  const rows: { name: string; field: string; date?: string }[] = [];
  const add = (name: string, field: string, date?: string) => {
    if (checkAge({ balance_confirmed_at: date }, now).review) rows.push({ name, field, date });
  };
  for (const a of accounts) add(a.name, 'Cash', a.balance_confirmed_at);
  for (const h of holdings) {
    const name = [h.account_name, h.instrument_name || h.instrument_isin].filter(Boolean).join(' · ');
    add(name, 'Value', h.value_confirmed_at);
    if (missingCostBasis(h.value_minor, h.invested_minor)) rows.push({ name, field: 'Missing cost basis' });
    else add(name, 'Invested', h.invested_confirmed_at);
  }
  return rows;
}

export function staleProfiles(holdings: Holding[], instruments: Instrument[], now = Date.now()) {
  const catalog = new Map(instruments.map(i => [i.id, i]));
  const rows = new Map<number, { name: string; isin?: string; status: string }>();
  for (const h of holdings) {
    const item = catalog.get(h.instrument_id);
    if ((h.instrument_type ?? item?.instrument_type) !== 'etf' || rows.has(h.instrument_id)) continue;
    const age = now - Date.parse(item?.refreshed_at ?? '');
    const unknown = !Number.isFinite(age) || age < -60000;
    if (item?.data_status === 'enriched' && !unknown && age <= 30 * 86400000) continue;
    rows.set(h.instrument_id, {
      name: item?.name || h.instrument_name || h.instrument_isin || 'ETF',
      isin: h.instrument_isin || item?.isin,
      status: item?.data_status === 'catalog' ? 'Catalog only' : unknown ? 'Unknown refresh date' : item!.refreshed_at!.slice(0, 10),
    });
  }
  return [...rows.values()];
}
