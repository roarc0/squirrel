import type { BacktestMonth, BacktestObservation } from '../../pb/v1/backtest_pb';
import { minor } from '../../utils/format.ts';

export function inspectMonth(
  series: Pick<BacktestObservation, 'date' | 'value' | 'contributed'>[],
  month: Pick<BacktestMonth, 'year' | 'month'>,
) {
  const prefix = `${month.year}-${String(month.month).padStart(2, '0')}-`;
  const first = series.findIndex(d => d.date.startsWith(prefix));
  if (first < 0) return;
  // Match the heatmap baseline. The first observation already includes the initial deposit.
  const start = Math.max(0, first - 1);
  const end = series.findLastIndex(d => d.date.startsWith(prefix));
  const opening = minor(series[start].value);
  const closing = minor(series[end].value);
  const deposits = minor(series[end].contributed - series[start].contributed);
  const change = closing - opening;
  return { start, end, initial: first === 0, opening, closing, deposits, change, result: change - deposits };
}

export type MonthDetail = NonNullable<ReturnType<typeof inspectMonth>>;
