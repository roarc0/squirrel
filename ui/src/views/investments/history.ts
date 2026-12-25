import type { Snapshot } from '../../api';
import { historyPoint } from '../../utils/snapshot.ts';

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
