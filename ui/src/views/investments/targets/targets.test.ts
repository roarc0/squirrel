import test from 'node:test';
import assert from 'node:assert/strict';
import { allocationPlan } from './targets.ts';

const holdings = [800, 200, 0].map((value_minor, id) => ({ id, instrument_id: id + 10, value_minor }));
const targets = [5000n, 2500n, 2500n].map((weightBps, id) => ({
  holdingId: BigInt(id), instrumentId: BigInt(id + 10), weightBps,
}));

test('money only goes to post-contribution shortfalls, including empty positions', () => {
  const plan = allocationPlan(holdings, targets, {}, 200)!;
  // After adding 200 the gaps are -200, 100 and 300. Split in the ratio 1 to 3.
  assert.deepEqual(plan.rows.map(r => r.suggested), [0, 50, 150]);
  assert.deepEqual(plan.rows.map(r => r.drift), [3000, -500, -2500]);
  assert.equal(plan.rows[2].projected, 1250);
  assert.equal(plan.dirty, false);
  assert.deepEqual(allocationPlan(holdings, targets, {}, 0)!.rows.map(r => r.suggested), [0, 0, 0]);
});

test('zero targets are explicit and a partial or invalid plan produces no suggestions', () => {
  const partial = targets.map((t, i) => ({ ...t, weightBps: [5000n, 5000n, undefined][i] }));
  for (const draft of [{}, { 2: '' }, { 2: 1 }, { 2: -1 }, { 2: 'bad' }, { 0: 49, 2: 0 }]) {
    const plan = allocationPlan(holdings, partial, draft, 50)!;
    assert.equal(plan.complete, false);
    assert.ok(plan.rows.every(r => r.suggested === undefined));
  }
  const plan = allocationPlan(holdings, partial, { 2: 0 }, 50)!;
  assert.equal(plan.dirty, true);
  assert.equal(plan.complete, true);
  assert.deepEqual(plan.rows.map(r => r.suggested), [0, 50, 0]);
  assert.equal(partial[2].weightBps, undefined);
});

test('previews retain every cent in holding ID order including an empty portfolio', () => {
  const empty = holdings.map(h => ({ ...h, value_minor: 0 }));
  for (const amount of [1, 101, 999_999_999_999]) {
    const a = allocationPlan(empty, targets, {}, amount)!;
    const b = allocationPlan([...empty].reverse(), [...targets].reverse(), {}, amount)!;
    assert.ok(a.rows.every(r => r.drift === undefined && r.suggested! >= 0));
    assert.deepEqual(a.rows, b.rows);
    assert.equal(a.rows.reduce((sum, r) => sum + r.suggested!, 0), amount);
  }
  assert.equal(allocationPlan(empty, targets, {}, 0)!.rows[0].projected, undefined);
  for (const bad of [NaN, -1, 0.1, 1_000_000_000_001]) {
    const plan = allocationPlan(empty, targets, {}, bad)!;
    assert.equal(plan.simulate, false);
    assert.ok(plan.rows.every(r => r.suggested === undefined));
  }
});

test('stale holding identities block editing and saving', () => {
  assert.equal(allocationPlan(holdings, targets.slice(1), {}, 100), undefined);
  assert.equal(allocationPlan(holdings, [{...targets[0], instrumentId:99n}, ...targets.slice(1)], {}, 100), undefined);
});
