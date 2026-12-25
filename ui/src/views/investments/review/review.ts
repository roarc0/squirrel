import type { Account, Holding, Instrument } from '../../../api';
import { accountPlan } from '../pac.ts';
import { labels } from '../performance/performance.ts';
import { movementLabel, reviewActivity, type ActivityDraft, type SavedEntry } from './activity.ts';
import { checkAge, minor, missingCostBasis } from '../../../utils/format.ts';
import { investedBasis, shownReturn } from '../../../utils/snapshot.ts';

type Input = number | string;
export type ReviewScope = { accountIds: number[]; holdingIds: number[]; label: string; quick?: boolean; amount?: 'value' | 'invested' };
export type PositionAction = 'stop_pac' | 'close' | 'remove';

export type PositionDraft = {
  original?: Holding;
  name: string;
  isin?: string;
  instrumentId: number;
  value: Input;
  invested: Input;
  tax: Input;
  returnEdit?: { input: Input; basis: Input };
  action?: PositionAction;
  activity?: ActivityDraft[];
  confirmValue?: boolean;
  confirmInvested?: boolean;
  confirmed?: boolean;
};

export type AccountDraft = {
  account: Account;
  balance: Input;
  statementTotal?: number;
  confirmed?: boolean;
  positions: PositionDraft[];
  ledger?: SavedEntry[];
  loading?: boolean;
  ledgerError?: string;
};

export function existingPosition(h: Holding): PositionDraft {
  return {
    original: h, name: h.instrument_name || h.instrument_isin || `Instrument ${h.instrument_id}`,
    isin: h.instrument_isin, instrumentId: h.instrument_id,
    value: h.value_minor / 100, invested: h.invested_minor / 100, tax: h.tax_bps / 100,
  };
}

export function newPosition(instrument: Instrument, taxBps: number): PositionDraft {
  return {
    name: instrument.name, isin: instrument.isin, instrumentId: instrument.id,
    value: '', invested: '', tax: taxBps / 100,
  };
}

export function startReview(accounts: Account[], holdings: Holding[]): AccountDraft[] {
  return accounts.filter(a => !a.archived).map(account => ({
    account, balance: account.balance_minor / 100,
    positions: holdings.filter(h => h.account_id === account.id).map(existingPosition),
  }));
}

export function validAmount(input: Input, max = 1_000_000_000_000) {
  const cents = minor(input);
  return input !== '' && Number.isSafeInteger(cents) && cents >= 0 && cents <= max;
}

// Keep the exact basis when displaying a rounded percentage or editing just the price.
export function editReturn(draft: PositionDraft, input: Input): PositionDraft {
  const value = minor(draft.value);
  const basis = draft.returnEdit?.basis ?? draft.invested;
  const amount = { value_minor: value, invested_minor: minor(basis) };
  const invested = input !== '' && validReturn(value, input)
    ? investedBasis(amount, value, Number(input)) / 100 : basis;
  return { ...draft, invested, returnEdit: { input, basis } };
}

function validReturn(value: number, input?: Input) {
  return input === undefined || input === '' || (value > 0 && Number.isFinite(Number(input)) && Number(input) > -100);
}

export function previewPosition(draft: PositionDraft, ledger?: SavedEntry[]) {
  const { original, action } = draft;
  const returnInput = draft.returnEdit?.input;
  const zero = action === 'remove' || action === 'close';
  const value = zero ? 0 : minor(draft.value);
  const invested = zero ? 0 : minor(draft.invested);
  const changed = !original || original.value_minor !== value || original.invested_minor !== invested;
  const invalidReturn = !validReturn(value, returnInput);
  const invalid = !action && (invalidReturn || !validAmount(draft.value) || !validAmount(draft.invested) ||
    (!original && !validAmount(draft.tax, 10000)));
  const pct = returnInput ?? (draft.value === '' ? '' : shownReturn({ invested_minor: invested, value_minor: value }));
  const activity = draft.activity && ledger ? reviewActivity(draft.isin ?? '', value, draft.activity, ledger) : undefined;
  const checking = !!(draft.confirmed || draft.confirmValue || draft.confirmInvested);
  return { draft, value, invested, pct, changed, invalid, invalidReturn, activity, checking };
}

export const actionLabels = { stop_pac: 'Stop PAC', close: 'Close position', remove: 'Remove entry' };

export function reviewPortfolio(drafts: AccountDraft[]) {
  const totals = new Map<string, { before: number; after: number; invested: number; value: number; missingBasis: boolean }>();
  const operations: string[] = [];
  let edits = 0;
  let confirmations = 0;
  let invalid = false;
  const groups = drafts.map(draft => {
    const { account } = draft;
    const cash = minor(draft.balance);
    const cashChanged = cash !== account.balance_minor;
    if (!validAmount(draft.balance)) invalid = true;
    if (cashChanged) edits++;
    if (draft.confirmed) confirmations++;
    const positions = draft.positions.map(p => previewPosition(p, draft.ledger));
    const plan = accountPlan(account, draft.positions.flatMap(p => p.original ?? []));
    const monthly = plan.remaining !== undefined && plan.share <= 10000 ? plan.amounts : undefined;
    const total = totals.get(account.currency) ?? { before: 0, after: 0, invested: 0, value: 0, missingBasis: false };
    let before = account.balance_minor;
    let after = cash;
    for (const p of positions) {
      const { original, name, action } = p.draft;
      if (p.invalid) invalid = true;
      if (p.changed || action || p.draft.activity?.length) edits++;
      else if (p.checking) confirmations++;
      if (p.draft.activity?.length && (action === 'remove' || !p.activity || p.activity.invalid)) invalid = true;
      if (!original || action) {
        operations.push(`${account.name} · ${account.currency} · ${action ? actionLabels[action] : 'Add position'} · ${name}`);
      }
      for (const e of p.activity?.entries ?? []) {
        operations.push([account.name, name, e.observedOn, labels[e.kind], movementLabel(Number(e.amountMinor), account.currency, e.correction)].join(' · '));
      }
      before += original?.value_minor ?? 0;
      after += p.value;
      total.invested += p.invested;
      total.value += p.value;
      total.missingBasis ||= missingCostBasis(p.value, p.invested);
    }
    total.before += before;
    total.after += after;
    totals.set(account.currency, total);
    const investments = after - cash;
    const mismatch = draft.statementTotal !== undefined && draft.statementTotal !== investments;
    if (mismatch) invalid = true;
    return { draft, cash, cashChanged, before, after, positions, monthly, investments, mismatch };
  });
  const updatesHistory = groups.some(g => g.cashChanged || g.draft.confirmed ||
    g.positions.some(p => p.changed || p.checking || (p.draft.action && p.draft.action !== 'stop_pac')));
  return { groups, totals, edits, confirmations, operations, invalid, updatesHistory };
}

// Filter only the editor. Totals and writes always use the complete review.
export function focusReview(all: ReturnType<typeof reviewPortfolio>['groups'], focus: ReviewScope | 'all' | 'review' | 'pending', now = Date.now()) {
  let cashDue = 0;
  let positionsDue = 0;
  let pendingOutside = false;
  const groups = all.map(group => {
    const { account, balance, confirmed } = group.draft;
    const due = checkAge(account, now).review;
    if (due) cashDue++;
    const selected = focus === 'all' || (focus === 'review' ? due : typeof focus === 'object' && focus.accountIds.includes(account.id));
    const showCash = selected || group.cashChanged || !!confirmed || !validAmount(balance);
    if (!selected && showCash) pendingOutside = true;
    const positions = group.positions.filter(p => {
      const { original, action } = p.draft;
      const needsReview = original && checkAge(original, now).review;
      if (needsReview) positionsDue++;
      const inFocus = focus === 'all' || (focus === 'review' ? needsReview
        : typeof focus === 'object' && (selected || !!focus.amount) && original && focus.holdingIds.includes(original.id));
      if (inFocus) return true;
      if (!p.changed && !p.invalid && !action && !p.checking && !p.draft.activity?.length) return false;
      pendingOutside = true;
      return true;
    });
    return { ...group, positions, showCash };
  }).filter(group => group.showCash || group.positions.length || group.mismatch);
  return { groups, cashDue, positionsDue, pendingOutside };
}

export function reviewUpdates(review: ReturnType<typeof reviewPortfolio>) {
  if (review.invalid) throw new Error('Check the highlighted amounts before saving.');
  const accountUpdates = [];
  const statementTotals = [];
  const holdingUpdates = [];
  const additions = [];
  const actions = [];
  const activity = [];
  for (const { draft, cash, cashChanged, positions } of review.groups) {
    const accountId = BigInt(draft.account.id);
    const currency = draft.account.currency;
    if (draft.statementTotal !== undefined) statementTotals.push({
      accountId, currency, investmentsMinor: BigInt(draft.statementTotal),
    });
    if (cashChanged || draft.confirmed) {
      accountUpdates.push({ accountId, balanceMinor: BigInt(cash), confirmUnchanged: draft.confirmed,
        expectedBalanceMinor: BigInt(draft.account.balance_minor), expectedCurrency: currency });
    }
    for (const { draft: p, value, invested, changed, checking, activity: reviewed } of positions) {
      const h = p.original;
      const instrumentId = BigInt(p.instrumentId);
      for (const { correction, ...entry } of reviewed?.entries ?? []) {
        activity.push({ accountId, instrumentId, currency, holdingId: h ? BigInt(h.id) : undefined,
          entry: { ...entry, id: correction?.id }, expectedAmountMinor: correction?.saved });
      }
      if (!h) {
        additions.push({ accountId, instrumentId, currency, valueMinor: BigInt(value),
          investedMinor: BigInt(invested), taxBps: BigInt(minor(p.tax)) });
      } else if (p.action) {
        actions.push({ accountId, instrumentId, currency, holdingId: BigInt(h.id), kind: p.action,
          valueMinor: BigInt(h.value_minor), investedMinor: BigInt(h.invested_minor),
          pacBps: BigInt(h.pac_bps ?? 0), updatedAt: h.updated_at ?? '' });
      } else if (changed || checking) {
        holdingUpdates.push({ holdingId: BigInt(h.id), valueMinor: BigInt(value),
          investedMinor: !p.confirmed && !p.confirmInvested && invested === h.invested_minor ? undefined : BigInt(invested),
          confirmValue: !!p.confirmValue && value === h.value_minor,
          confirmInvested: !!p.confirmInvested && invested === h.invested_minor,
          confirmUnchanged: p.confirmed, expectedCurrency: currency,
          expectedAccountId: accountId, expectedInstrumentId: instrumentId,
          expectedValueMinor: BigInt(h.value_minor), expectedInvestedMinor: BigInt(h.invested_minor) });
      }
    }
  }
  return { accountUpdates, holdingUpdates, additions, actions, activity, statementTotals };
}
