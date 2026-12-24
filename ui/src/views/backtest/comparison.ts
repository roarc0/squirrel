import type { BacktestStart } from '../../pb/v1/backtest_pb';
import type { DraftPortfolio } from '../../utils/modelPortfolios';
import type { AllocationRow, DraftPlan } from './draft';

type Split = 'target_pct' | 'pac_share_pct';
export type Strategy = {
  id: string;
  name: string;
  source?: string;
  split?: Split;
  allocations: (AllocationRow & { label?: string })[];
};

export function modelStrategy(id: string, model: DraftPortfolio, split: Split): Strategy {
  return {
    id,
    name: model.name,
    source: 'model/' + model.id,
    split,
    allocations: model.allocations.map((a) => ({
      isin: (a.isin ?? '').trim().toUpperCase(),
      weight: a[split] ?? 0,
      label: a.name,
    })),
  };
}

export function strategy(id: string, plan?: DraftPlan): Strategy {
  return plan
    ? { id, name: plan.name, source: 'pac/' + plan.id, allocations: plan.allocations.map((a) => ({ ...a })) }
    : { id, name: 'Strategy ' + id, allocations: [] };
}

export function validateStrategy(plan: Strategy, catalog: Set<string>) {
  const seen = new Set<string>();
  let total = 0;
  for (const row of plan.allocations) {
    if (!Number.isFinite(row.weight) || row.weight < 0 || row.weight > 100)
      return 'Check the allocation weights.';
    const bps = Math.round(row.weight * 100);
    if (!bps) continue;
    if (!catalog.has(row.isin))
      return 'Choose a catalog match for ' + (row.label || row.isin || 'this row') + '.';
    if (seen.has(row.isin)) return 'The same instrument appears twice.';
    seen.add(row.isin);
    total += bps;
  }
  if (!total) return 'Choose an investment and assign a positive weight.';
  if (total > 10000) return 'Reduce the weights to 100% or less.';
  if (!plan.name.trim()) return 'Give this strategy a name.';
}

// The engine validates one observation per calendar day before replay.
export function recovery(series: { drawdown: number }[]) {
  let trough = 0;
  for (let i = 1; i < series.length; i++) if (series[i].drawdown > series[trough].drawdown) trough = i;
  if (!series[trough]?.drawdown) return '—';
  for (let i = trough + 1; i < series.length; i++) if (series[i].drawdown === 0) return i - trough + 'd';
  return 'Open';
}

export function matchStarts(series: BacktestStart[][], years: number) {
  const maps = series.map(
    (starts) =>
      new Map(starts.filter((s) => s.years === years).map((s) => [s.startDate + '/' + s.endDate, s])),
  );
  const wins = series.map(() => 0);
  let ties = 0;
  const rows = [];
  for (const key of maps[0]?.keys() ?? []) {
    if (!maps.every((m) => m.has(key))) continue;
    const points = maps.map((m) => m.get(key)!);
    const amounts = points.map((p) => Math.round(p.value * 100));
    const max = Math.max(...amounts);
    const first = amounts.indexOf(max);
    const winner = first === amounts.lastIndexOf(max) ? first : -1;
    if (winner < 0) ties++;
    else wins[winner]++;
    rows.push({ start: points[0].startDate, end: points[0].endDate, points, winner });
  }
  rows.sort((a, b) => a.start.localeCompare(b.start));
  return { rows, wins, ties };
}
