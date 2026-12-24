import assert from 'node:assert/strict';
import test from 'node:test';
import type { Account, Holding, Instrument } from '../../../api';
import { expectedPAC } from './activity.ts';
import { editReturn, existingPosition, focusReview, newPosition, previewPosition, reviewPortfolio, reviewUpdates, startReview } from './review.ts';

const account = { id: 1, currency: 'EUR', name: 'Cash', balance_minor: 300 } as Account;
const holding = { id: 7, account_id: 1, instrument_id: 2, value_minor: 12345678, invested_minor: 9876543,
  pac_bps: 2500, updated_at: '2026-01-02', tax_bps: 2600 } as Holding;

test('retyping a rounded return preserves exact cents, including a manually entered basis', () => {
  const p = existingPosition(holding);
  assert.equal(previewPosition(p).pct, 25);
  assert.equal(previewPosition(editReturn(editReturn(p, 2), 25)).changed, false);
  const manual = { ...p, invested: 100000 };
  const changed = editReturn(manual, 20);
  assert.equal(previewPosition(changed).invested, 10288065);
  assert.equal(previewPosition(editReturn(changed, '')).invested, 10000000);
  assert.ok(previewPosition(editReturn(p, -100)).invalid);
});

test('additions require explicit amounts and allow zero without implying a PAC', () => {
  const [draft] = startReview([account], []);
  const p = newPosition({ id: 2, name: 'Example' } as Instrument, 2600);
  draft.positions.push(p);
  assert.throws(() => reviewUpdates(reviewPortfolio([draft])));
  p.value = 0;
  assert.throws(() => reviewUpdates(reviewPortfolio([draft])));
  p.invested = 0;
  const changes = reviewUpdates(reviewPortfolio([draft]));
  assert.deepEqual(changes.additions, [{ accountId: 1n, currency: 'EUR', instrumentId: 2n,
    valueMinor: 0n, investedMinor: 0n, taxBps: 2600n }]);
});

test('closing or removing one account position sends the reviewed state and leaves cash and other currencies alone', () => {
  const drafts = startReview([account, { ...account, id: 3, currency: 'USD' }], [
    holding, { ...holding, account_id: 3, id: 8, invested_minor: 0 },
  ]);
  for (const action of ['close', 'remove'] as const) {
    drafts[0].positions[0].action = action;
    const review = reviewPortfolio(drafts);
    assert.deepEqual(review.totals.get('EUR'), { before: 12345978, after: 300, value: 0, invested: 0, missingBasis: false });
    assert.equal(review.totals.get('USD')?.after, 12345978);
    assert.equal(review.totals.get('USD')?.missingBasis, true);
    assert.deepEqual(reviewUpdates(review), { accountUpdates: [], activity: [], statementTotals: [], holdingUpdates: [], additions: [],
      actions: [{ accountId: 1n, currency: 'EUR', holdingId: 7n, instrumentId: 2n, kind: action,
        valueMinor: 12345678n, investedMinor: 9876543n, pacBps: 2500n, updatedAt: holding.updated_at }] });
  }
});

const fresh = '2026-03-08T00:00:00Z';
const now = Date.parse(fresh);
const checked = { ...holding, value_confirmed_at: fresh, invested_confirmed_at: fresh };
const scope = { accountIds: [1], holdingIds: [9], label: 'Selected ETF' };

test('focused rows use holding IDs, keep zeros and leave the full review and totals intact', () => {
  const review = reviewPortfolio(startReview([
    { ...account, balance_confirmed_at: fresh }, { ...account, id: 2, currency: 'USD' },
  ], [
    checked,
    { ...checked, id: 9, instrument_id: 3, value_minor: 0, invested_minor: 0, invested_confirmed_at: undefined },
    { ...checked, id: 10, account_id: 2 },
  ]));
  const selected = focusReview(review.groups, scope, now);
  assert.equal(selected.groups.length, 1);
  assert.ok(selected.groups[0].showCash);
  assert.deepEqual(selected.groups[0].positions.map(p => p.draft.original?.id), [9]);
  const due = focusReview(review.groups, 'review', now);
  assert.equal(due.cashDue, 1);
  assert.equal(due.positionsDue, 1);
  assert.deepEqual(due.groups.map(g => [g.draft.account.id, g.showCash, g.positions.length]), [[1, false, 1], [2, true, 0]]);
  assert.deepEqual(focusReview(review.groups, 'all', now).groups.map(g => g.positions.length), [2, 1]);
  assert.equal(review.totals.get('EUR')?.after, 12345978);
  assert.equal(review.totals.get('USD')?.after, 12345978);
  assert.deepEqual(reviewUpdates(review), { accountUpdates: [], activity: [], statementTotals: [], holdingUpdates: [], actions: [], additions: [] });
});

test('pending, invalid and confirmed rows stay visible outside a selection or review filter', () => {
  const [draft] = startReview([{ ...account, balance_minor: 0, balance_confirmed_at: fresh }],
    [1, 2, 3, 4, 5].map(id => ({ ...checked, id, instrument_id: id })));
  draft.balance = '';
  draft.positions[0].value = 7;
  draft.positions[1].confirmed = true;
  draft.positions[2].action = 'stop_pac';
  draft.positions[3].invested = '';
  draft.positions.push(newPosition({ id: 6, name: 'New' } as Instrument, 2600));
  const outside = { accountIds: [2], holdingIds: [], label: 'Other' };
  const review = reviewPortfolio([draft]);
  assert.throws(() => reviewUpdates(review));
  for (const focus of [outside, 'review'] as const) {
    const [group] = focusReview(review.groups, focus, now).groups;
    assert.ok(group.showCash);
    assert.deepEqual(group.positions.map(p => p.draft.instrumentId), [1, 2, 3, 4, 6]);
  }
  draft.balance = 0;
  draft.confirmed = true;
  assert.ok(focusReview(reviewPortfolio([draft]).groups, outside, now).groups[0].showCash);
});

test('activity stays visible, needs a daily total, and never modifies cash or creates a trade from a PAC', () => {
  const isin = 'IE00B4L5Y983';
  const [draft] = startReview([{ ...account, pac_amount_minor: 10000 }], [{ ...checked, instrument_isin: isin }]);
  assert.deepEqual(reviewUpdates(reviewPortfolio([draft])).activity, []);
  const p = draft.positions[0];
  const buy = { kind: 'contribution', observedOn: '2024-01-03', amount: 25.11 };
  p.activity = [buy];
  assert.throws(() => reviewUpdates(reviewPortfolio([draft])));
  draft.ledger = [{ isin, observedOn: '2024-01-01', kind: 'valuation', amountMinor: 7500n }];
  const review = reviewPortfolio([draft]);
  assert.equal(review.groups[0].monthly?.get(7), 2500);
  assert.equal(focusReview(review.groups, scope, now).pendingOutside, true);
  assert.equal(review.operations.length, 1);
  const changes = reviewUpdates(review);
  assert.equal(changes.activity[0].entry.amountMinor, 2511n);
  assert.equal(changes.activity[0].holdingId, 7n);
  assert.deepEqual([changes.accountUpdates, changes.holdingUpdates], [[], []]);
  for (const bad of [buy, { ...buy, amount: 0, observedOn:'2024-01-04' }, { ...buy, observedOn:'2024-02-31' },
    { ...buy, observedOn:'2099-01-01' }, { ...buy, kind:'valuation', observedOn:'2024-01-01' }]) {
    p.activity = [buy, bad];
    assert.throws(() => reviewUpdates(reviewPortfolio([draft])));
  }
  p.value = 110;
  p.activity = [buy, { kind:'valuation', observedOn:'2024-01-31', amount:'' }];
  assert.equal(reviewPortfolio([draft]).groups[0].positions[0].activity?.period?.gain, 989);
  p.action = 'close';
  assert.equal(reviewUpdates(reviewPortfolio([draft])).activity[1].entry.amountMinor, 0n);
  p.action = 'remove';
  assert.throws(() => reviewUpdates(reviewPortfolio([draft])));
});

test('PAC estimates count calendar months since a basis check, including a year boundary', () => {
  const now = new Date(2026, 1, 1);
  assert.deepEqual(expectedPAC(1055, '2025-12-31T12:00:00', now), { since: '2025-12-31', months: 2, amount: 2110 });
  assert.equal(expectedPAC(1055, '2026-02-01T00:00:00', now)?.amount, 0);
  for (const date of [undefined, 'unknown', '2026-03-01']) assert.equal(expectedPAC(1055, date, now), undefined);
});
