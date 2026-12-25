import { missingCostBasis } from './format.ts';
import type { Holding, Snapshot } from '../api';

// Today's point follows the live portfolio, so compare against the last earlier day.
export function priorSnapshot(rows: Snapshot[], currency: string, today: string) {
  return rows.reduce<Snapshot | undefined>((prior, row) =>
    row.currency === currency && row.observed_on < today && (!prior || row.observed_on > prior.observed_on) ? row : prior, undefined);
}

export function confirmReplacement(rows: Snapshot[], date: string) {
  const existing = rows.filter(row => row.observed_on === date);
  if (!existing.length) return 0;
  const currencies = existing.map(row => row.currency).join(', ');
  return window.confirm(`Replace all snapshot entries for ${date} (${currencies})? This cannot be undone.`) ? existing[0].id : null;
}

export function shownReturn(h: Pick<Holding, 'invested_minor' | 'value_minor'>, value = h.value_minor) {
  return h.invested_minor > 0 ? Math.round((value - h.invested_minor) * 10000 / h.invested_minor) / 100 : '';
}

export function investedBasis(h: Pick<Holding, 'invested_minor' | 'value_minor'>, value: number, pct: number | '') {
  // A displayed return has already lost precision. Preserve the exact basis unless edited.
  if (value === 0 || pct === shownReturn(h, value) || pct === '' || pct <= -100) return h.invested_minor;
  return Math.round(value / (1 + pct / 100));
}

export function historyPoint(row: Snapshot, isin?: string) {
  const position = isin && !row.aggregate_only ? row.positions?.find(p => p.isin === isin) : undefined;
  if (isin && !position) return;
  const value = position?.value_minor ?? row.portfolio_minor;
  const basis = position?.invested_minor ?? row.invested_minor;
  const incomplete = (position ? position.missing_basis : row.missing_basis) || missingCostBasis(value, basis);
  return {
    value,
    invested: incomplete ? undefined : basis,
    gain: incomplete ? undefined : value - basis,
    weight: position && row.portfolio_minor > 0 ? 100 * value / row.portfolio_minor : undefined,
  };
}

export function positionChanges(before: Snapshot, after: Snapshot) {
  if (before.currency !== after.currency || before.aggregate_only || after.aggregate_only ||
      !before.positions || !after.positions) return;
  const start = new Map(before.positions.map(p => [p.isin, p]));
  const end = new Map(after.positions.map(p => [p.isin, p]));
  return [...new Set([...start.keys(), ...end.keys()])].map(isin => {
    const a = start.get(isin);
    const b = end.get(isin);
    return {
      isin, name: b?.name || a?.name || isin,
      status: !a ? 'New entry' : !b ? 'No longer listed' : undefined,
      delta: (b?.value_minor ?? 0) - (a?.value_minor ?? 0),
    };
  }).filter(item => item.delta || item.status).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
}
