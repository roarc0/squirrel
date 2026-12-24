import type { InvestmentActivity } from '../../../pb/v1/holding_pb.js';

export type Entry = Pick<InvestmentActivity, 'isin' | 'observedOn' | 'kind' | 'amountMinor'>;
export const labels: Record<string, string> = {
  valuation: 'Closing value', contribution: 'Contribution / purchase', withdrawal: 'Withdrawal / sale',
  dividend: 'Dividend paid out', fee: 'Fee paid separately',
};
const day = (date: string) => Date.parse(date) / 86400000;

export function periodEnding(end: string, mode: string) {
  if (!end) return ['', ''];
  const d = new Date(end);
  const y = d.getUTCFullYear(), m = d.getUTCMonth();
  const last = (month: number) => new Date(Date.UTC(y, month, 0)).toISOString().slice(0, 10);
  return mode === 'Monthly' ? [last(m), last(m + 1)] : [last(0), last(12)];
}

export function defaultPeriod(entries: Entry[], today: string) {
  const dates = [...new Set(entries.filter(e => e.kind === 'valuation').map(e => e.observedOn))].sort();
  const [previous] = periodEnding(today, 'Monthly');
  if (!dates.length) return periodEnding(previous, 'Monthly');
  if (dates.length === 1) return [dates[0] === today ? previous : dates[0], today];
  return [dates[0], dates.at(-1)!];
}

export function positions(entries: Entry[], names: Map<string, string>, start: string, end: string) {
  return [...names].map(([isin, name]) => {
    const records = entries.filter(e => e.isin === isin);
    const mark = (date: string) => {
      const e = records.find(e => e.kind === 'valuation' && e.observedOn === date);
      return e ? Number(e.amountMinor) : undefined;
    };
    return { isin, name, open: mark(start), close: mark(end), period: result(records, start, end) };
  });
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
  const change = final - initial;
  const afterFlows = change - net;
  const gain = afterFlows + dividends - fees;
  const flows = movements.map(e => ({
    date: e.observedOn,
    amount: Number(e.amountMinor) * (e.kind === 'contribution' || e.kind === 'fee' ? 1 : -1),
  }));
  const days = day(end) - day(start);
  const capital = flows.reduce((v, f) => v + f.amount * (day(end) - day(f.date)) / days, initial);
  return { start, end, opening, closing, movements, initial, final, change, contributions, withdrawals, net, afterFlows, dividends, fees, gain, flows, capital,
    rate: capital > 0 ? gain / capital : undefined };
}

export type Result = NonNullable<ReturnType<typeof result>>;

export function contributors(rows: ReturnType<typeof positions>) {
  const ranked = [];
  let gains = 0, losses = 0;
  for (const { isin, name, period } of rows) {
    if (!period) return;
    if (period.gain > 0) gains += period.gain;
    else losses += period.gain;
    ranked.push({ isin, name, period });
  }
  ranked.sort((a, b) => b.period.gain - a.period.gain);
  return { ranked, gains, losses };
}

export function breakdown(p: Result) {
  const ofKind = (kind: string) => p.movements.filter(e => e.kind === kind);
  let total = 0;
  return [
    { label: 'Closing value', amount: p.final, entries: p.closing },
    { label: 'Opening value', amount: 0 - p.initial, entries: p.opening },
    { label: 'Contributions', amount: 0 - p.contributions, entries: ofKind('contribution') },
    { label: 'Withdrawals', amount: p.withdrawals, entries: ofKind('withdrawal') },
    { label: 'Dividends paid out', amount: p.dividends, entries: ofKind('dividend') },
    { label: 'External fees', amount: 0 - p.fees, entries: ofKind('fee') },
  ].map(step => {
    total += step.amount;
    return { ...step, total };
  });
}

// Collapse the two closes into one change so account size doesn't dwarf the cash flows.
export function waterfall(steps: ReturnType<typeof breakdown>) {
  const [closing, opening, ...flows] = steps;
  const net = steps.at(-1)!.total;
  const rows = [
    { label: 'Value change', amount: opening.total, total: opening.total, entries: [...opening.entries, ...closing.entries] },
    ...flows.filter(step => step.entries.length),
    { label: 'Net result', amount: net, total: net, entries: steps.flatMap(step => step.entries) },
  ];
  const totals = rows.map(row => row.total);
  return { rows, low: Math.min(0, ...totals), high: Math.max(0, ...totals) };
}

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
