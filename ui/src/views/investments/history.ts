import type { Snapshot } from '../../api';
import { missingCostBasis } from '../../utils/format.ts';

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

// Use a fixed set of ISINs throughout the range so the lines never switch funds.
export function allocationHistory(rows: Snapshot[]) {
  const latest = rows.findLast(row => !row.aggregate_only && row.portfolio_minor > 0 && row.positions?.length);
  const leaders = (latest?.positions ?? []).filter(p => p.value_minor > 0)
    .sort((a, b) => b.value_minor - a.value_minor).slice(0, 4);
  const colors = ['blue', 'orange', 'violet', 'teal'];
  const series = leaders.map(({ isin, name }, i) => ({
    label: isin, title: name, color: colors[i], values: rows.map(row => historyPoint(row, isin)?.weight),
  }));
  const others = rows.map(row => {
    if (row.aggregate_only || !row.portfolio_minor || !row.positions?.length) return;
    const value = row.positions.reduce((sum, p) => leaders.some(l => l.isin === p.isin) ? sum : sum + p.value_minor, 0);
    return value * 100 / row.portfolio_minor;
  });
  if (others.some(n => n)) series.push({ label: 'Others', title: 'All other investments', color: 'gray', values: others });
  return series;
}

export function positionHistory(snapshots: Snapshot[], currency: string, isin: string) {
  const rows = snapshots.filter(s => s.currency === currency).sort((a, b) => a.observed_on.localeCompare(b.observed_on));
  const points = rows.map(row => historyPoint(row, isin));
  return { rows, points };
}
