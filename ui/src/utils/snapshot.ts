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
