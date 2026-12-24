import type { InvestmentActivity } from '../../../pb/v1/holding_pb.js';

type Entry = Pick<InvestmentActivity, 'isin' | 'observedOn' | 'kind' | 'amountMinor'>;
const day = (date: string) => Date.parse(date) / 86400000;

export function periodEnding(end: string, mode: string) {
  const d = new Date(end);
  const y = d.getUTCFullYear(), m = d.getUTCMonth();
  const last = (month: number) => new Date(Date.UTC(y, month, 0)).toISOString().slice(0, 10);
  return mode === 'Monthly' ? [last(m), last(m + 1)] : [last(0), last(12)];
}

// End-of-day valuations include that day's activity. Only subsequent cash flows belong to the period.
export function result(entries: Entry[], start: string, end: string) {
  if (!start || !end || start >= end) return;
  const marks = entries.filter(e => e.kind === 'valuation');
  const opening = marks.filter(e => e.observedOn === start);
  const closing = marks.filter(e => e.observedOn === end);
  if (!opening.length || opening.length !== closing.length || opening.some(o => !closing.some(c => c.isin === o.isin))) return;
  const sum = (rows: Entry[]) => rows.reduce((total, e) => total + Number(e.amountMinor), 0);
  const initial = sum(opening), final = sum(closing);
  const movements = entries.filter(e => e.observedOn > start && e.observedOn <= end && e.kind !== 'valuation');
  if (movements.some(m => !opening.some(o => o.isin === m.isin))) return;
  const amounts = (kind: string) => sum(movements.filter(e => e.kind === kind));
  const contributions = amounts('contribution'), withdrawals = amounts('withdrawal');
  const dividends = amounts('dividend'), fees = amounts('fee');
  const net = contributions - withdrawals;
  const gain = final - initial - net + dividends - fees;
  const flows = movements.map(e => ({
    date: e.observedOn,
    amount: Number(e.amountMinor) * (e.kind === 'contribution' || e.kind === 'fee' ? 1 : -1),
  }));
  const days = day(end) - day(start);
  const capital = flows.reduce((v, f) => v + f.amount * (day(end) - day(f.date)) / days, initial);
  return { start, end, initial, final, contributions, withdrawals, net, dividends, fees, gain, flows, capital,
    rate: capital > 0 ? gain / capital : undefined };
}

export type Result = NonNullable<ReturnType<typeof result>>;

// Replay the same end-of-day cash flows against justETF's EUR total-return index.
export function benchmark(period: Result, series: { date: string; changeBps: bigint }[]) {
  const levels = new Map(series.map(p => [p.date, 10000 + Number(p.changeBps)]));
  const first = levels.get(period.start), last = levels.get(period.end);
  if (!first || !last || first < 0 || last < 0) return;
  let units = period.initial / first;
  const byDay = new Map<string, number>();
  for (const f of period.flows) byDay.set(f.date, (byDay.get(f.date) ?? 0) + f.amount);
  for (const [date, amount] of [...byDay].sort()) {
    if (!amount) continue;
    const level = levels.get(date);
    if (!level || level < 0) return;
    units += amount / level;
    if (units < 0) return;
  }
  const gain = Math.round(units * last) - period.final + period.gain;
  return { gain, rate: period.capital > 0 ? gain / period.capital : undefined };
}
