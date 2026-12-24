import type { Instrument } from '../../../api';
import { minor, money } from '../../../utils/format.ts';
import { labels } from '../performance/performance.ts';
import { newPosition, previewPosition, validAmount, type AccountDraft, type PositionDraft } from './review.ts';
import { reviewActivity, type ActivityDraft, type Correction } from './activity.ts';

export type InputRow = { key: string; value: string; gain?: string; kind?: string; date?: string; error?: string };
export type Resolution = 'keep' | Correction['choice'];
type Choices = Record<string, Resolution>;
export type PreviewRow = InputRow & {
  name: string; cents?: number; previous?: number; basis?: number; skip?: string;
  candidate?: Instrument;
  change?: number;
  conflict?: { key: string; saved: number; choice?: Resolution };
};

// A single separator followed by three digits can represent either grouping or precision.
export function readMoney(raw: string, currency: string) {
  const symbol = currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : currency === 'USD' ? '$' : '';
  let s = raw.trim().toUpperCase();
  for (const token of [currency, symbol]) {
    if (token && s.startsWith(token)) { s = s.slice(token.length).trim(); break; }
    if (token && s.endsWith(token)) { s = s.slice(0, -token.length).trim(); break; }
  }
  if (/^[+-]?\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(s)) s = s.replaceAll('.', '');
  if (/^[+-]?\d{1,3}(?:,\d{3})+\.\d{1,2}$/.test(s)) s = s.replaceAll(',', '');
  if (/^[+-]?\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:[.,]\d{1,2})?$/.test(s)) s = s.replace(/[ \u00a0\u202f]/g, '');
  if (!/^[+-]?\d+(?:[.,]\d{1,2})?$/.test(s)) return;
  const cents = minor(s.replace(',', '.'));
  if (Number.isSafeInteger(cents) && Math.abs(cents) <= 1_000_000_000_000) return cents;
}

function appendEntry(position: PositionDraft, draft: AccountDraft, entry: ActivityDraft, row: PreviewRow, choices: Choices) {
  const { kind, observedOn } = entry;
  if (!draft.ledger) { row.error = 'Waiting for saved activity.'; return; }
  const prior = draft.ledger.find(e => e.isin === position.isin && e.kind === kind && e.observedOn === observedOn);
  if (prior) {
    if (prior.amountMinor === undefined) { row.error = 'Saved amount unavailable.'; return; }
    const saved = Number(prior.amountMinor);
    if (saved === row.cents) { row.skip = 'Already recorded'; return; }
    if (kind === 'valuation') {
      row.error = 'Close already saved at ' + money(saved, draft.account.currency) + '. Check the date or skip recording closes.';
      return;
    }
    if (!prior.id || !row.cents) { row.error = 'Check the saved movement and amount.'; return; }
    const key = [draft.account.id, prior.id, saved, position.isin, kind, observedOn, row.cents].join('/');
    const choice = choices[key];
    row.conflict = { key, saved, choice };
    if (!choice) { row.error = 'Different daily total'; return; }
    if (choice === 'keep') { row.skip = 'Keeping saved total'; return; }
    entry.correction = { id:prior.id, saved:prior.amountMinor, choice };
    if (choice === 'combine') entry.amount = (saved + row.cents) / 100;
  }
  const activity = [...position.activity ?? [], entry];
  const check = reviewActivity(position.isin ?? '', minor(position.value), activity, draft.ledger);
  if (check.invalid) row.error = check.rows.at(-1)?.error ?? 'Check pending activity in the full editor.';
  else position.activity = activity;
}

type Catalog = { instruments: Instrument[]; defaultTaxBps: number; additions: Map<string,string> };

function applyValue(row: PreviewRow, cents: number, position: PositionDraft | undefined, draft: AccountDraft, catalog?: Catalog) {
  const {key, gain} = row;
  let enteredBasis: string | undefined;
  if (!position && catalog && key) {
    const match = catalog.instruments.find(i => i.isin === key);
    if (match && !draft.positions.some(p => p.instrumentId === match.id)) {
      row.candidate = match;
      row.name = match.name;
      enteredBasis = catalog.additions.get(key);
      if (enteredBasis === undefined) { row.error = 'New holding'; return; }
      position = newPosition(match, catalog.defaultTaxBps);
      draft.positions.push(position);
    }
  }
  if (!position || position.action || (!position.original && !row.candidate)) {
    row.error = 'No matching active holding in this account. Check the ISIN or add it to Instruments first.';
    return;
  }
  if (position.original) {
    const current = previewPosition(position);
    if (current.invalid || current.changed || current.checking || position.returnEdit || position.activity?.some(e => e.kind === 'valuation')) {
      row.error = 'Position already edited. Check it in the full review.';
      return;
    }
    row.previous = position.original.value_minor;
    if (row.previous) row.change = (cents - row.previous) * 100 / row.previous;
    position.confirmValue = cents === row.previous;
  }
  position.value = cents / 100;
  if (gain || enteredBasis !== undefined) {
    const {currency} = draft.account;
    const profit = readMoney(gain ?? '', currency);
    const basis = gain ? (profit === undefined ? undefined : cents - profit) : readMoney(enteredBasis ?? '', currency);
    if (basis === undefined || !validAmount(basis / 100)) {
      row.error = gain ? 'Check the signed gain. Invested capital must be zero or more.' : 'Enter invested capital or zero.';
      return;
    }
    row.basis = basis;
    position.invested = basis / 100;
    position.confirmInvested = basis === position.original?.invested_minor;
  }
  return position;
}

export function previewStatement(source: AccountDraft, inputs: InputRow[], closeDate?: string, choices: Choices = {},
  catalog?: Catalog) {
  const draft = { ...source, positions: source.positions.map(p => ({...p})) };
  const seen = new Set<string>();
  const { currency } = draft.account;
  const rows: PreviewRow[] = inputs.map(input => {
    const { key, kind, value, date, gain } = input;
    const cash = key === 'CASH';
    const p = draft.positions.find(p => p.isin === key && !!key);
    const cents = readMoney(value, currency);
    const row: PreviewRow = { ...input, cents, name:cash ? 'Cash' : p?.name ?? key };
    if (row.error) return row;
    const identity = [key, kind, date].join('/');
    if (seen.has(identity)) row.error = kind ? 'Repeated row. Combine daily totals yourself.' : 'Duplicate ISIN or cash row. Keep one value per position.';
    else if (cents === undefined || cents < 0) row.error = 'Check currency and separators. Use up to two decimals.';
    else if (cash && !kind) {
      row.previous = minor(source.balance);
      if (gain) row.error = 'Cash has no gain column.';
      else if (row.previous !== source.account.balance_minor || source.confirmed) row.error = 'Cash already edited in this review.';
      else {
        draft.balance = cents / 100;
        draft.confirmed = cents === source.account.balance_minor;
      }
    } else if (kind) {
      if (!p?.original || p.action) { row.error = 'No matching active holding in this account.'; return row; }
      if (!date || !Object.hasOwn(labels, kind) || kind === 'valuation') row.error = 'Check movement type and date.';
      else appendEntry(p, draft, {kind, observedOn:date, amount:cents / 100}, row, choices);
    } else {
      const position = applyValue(row, cents, p, draft, catalog);
      if (closeDate !== undefined && position) {
        appendEntry(position, draft, {kind:'valuation', observedOn:closeDate, amount:''}, row, choices);
        if (row.skip) row.skip = 'Close already recorded';
      }
    }
    seen.add(identity);
    return row;
  });
  const supplied = new Set(inputs.filter(r => !r.kind && !r.date && r.key && r.key !== 'CASH').map(r => r.key));
  const missing = supplied.size ? source.positions.filter(p => p.original && !p.action && !supplied.has(p.isin ?? '')) : [];
  const count = rows.filter(r => !r.error && !(r.kind && r.skip)).length;
  return { rows, missing, count, draft: count && !rows.some(r => r.error) ? draft : undefined };
}

export function reconcile(draft: AccountDraft, expected: string) {
  const positions = draft.positions.map(p => previewPosition(p));
  if (positions.some(p => p.invalid)) return;
  const total = positions.reduce((sum,p) => sum + p.value, 0);
  const target = readMoney(expected, draft.account.currency);
  const difference = target !== undefined && target >= 0 ? total - target : undefined;
  const suspects = difference ? positions.filter(({value}) => value > 0 &&
    (value === (value - difference) * 10 || value * 10 === value - difference)) : [];
  return { total, difference, suspects: suspects.map(p => p.draft.name) };
}
