import assert from 'node:assert/strict';
import test from 'node:test';
import type { Account, Holding, Instrument } from '../../../api';
import { editReturn, existingPosition, newPosition, previewPosition, reviewPortfolio, reviewUpdates, startReview } from './review.ts';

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
    assert.deepEqual(reviewUpdates(review), { accountUpdates: [], holdingUpdates: [], additions: [],
      actions: [{ accountId: 1n, currency: 'EUR', holdingId: 7n, instrumentId: 2n, kind: action,
        valueMinor: 12345678n, investedMinor: 9876543n, pacBps: 2500n, updatedAt: holding.updated_at }] });
  }
});
