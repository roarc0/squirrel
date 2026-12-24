import { localDateISO, minor } from '../../../utils/format.ts';
import { labels, result, type Entry } from '../performance/performance.ts';

export type ActivityDraft = { kind: string; observedOn: string; amount: number | string };

// A month boundary counts once. The current budget may differ from earlier plans.
export function expectedPAC(monthly: number, checked?: string, now = new Date()) {
  if (!checked) return;
  const start = new Date(checked);
  if (!Number.isFinite(start.getTime()) || start > now) return;
  const months = (now.getFullYear() - start.getFullYear()) * 12 + now.getMonth() - start.getMonth();
  return { since: localDateISO(start), months, amount: monthly * months };
}

export function reviewActivity(isin: string, value: number, drafts: ActivityDraft[], ledger: Entry[], today = localDateISO()) {
  const saved = ledger.filter(e => e.isin === isin);
  const seen = new Set(saved.map(e => e.kind + '/' + e.observedOn));
  const rows = drafts.map(({ kind, observedOn, amount }) => {
    const key = kind + '/' + observedOn;
    const mark = kind === 'valuation';
    const cents = mark ? value : minor(amount);
    const date = new Date(observedOn);
    const error = !isin || !Object.hasOwn(labels, kind) ? 'Choose a security and activity.'
      : !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== observedOn || observedOn > today ? 'Choose a valid date through today.'
      : !Number.isSafeInteger(cents) || cents < (mark ? 0 : 1) || cents > 1_000_000_000_000 ? 'Check the amount.'
      : seen.has(key) ? 'Already recorded. Use one daily total per type.' : undefined;
    seen.add(key);
    return { kind, observedOn, cents, error };
  });
  const entries = rows.filter(r => !r.error).map(r => ({
    isin, kind: r.kind, observedOn: r.observedOn, amountMinor: BigInt(r.cents),
  }));
  const close = entries.find(e => e.kind === 'valuation');
  const previous = saved.filter(e => e.kind === 'valuation' && (!close || e.observedOn < close.observedOn))
    .sort((a,b) => a.observedOn.localeCompare(b.observedOn)).at(-1);
  const invalid = entries.length !== rows.length || rows.filter(r => r.kind === 'valuation').length > 1;
  const period = !invalid && previous && close ? result([...saved, ...entries], previous.observedOn, close.observedOn) : undefined;
  return { rows, entries, invalid, previous, period };
}
