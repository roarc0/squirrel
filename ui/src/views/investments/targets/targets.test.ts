import test from 'node:test';
import assert from 'node:assert/strict';
import { accountPlan } from '../pac.ts';
import { allocationPlan, compareContributions } from './targets.ts';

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

test('two paths use the same assigned cents and adapt the split in month four without editing holdings', () => {
  const rows = holdings.map((h,i) => ({...h, value_minor:[700000,300000,0][i], account_id:1, pac_bps:[7200,1800,0][i]}));
  const pac = accountPlan({id:1,pac_amount_minor:55556}, rows);
  assert.equal(pac.allocated,50000);
  const draft = {0:60,1:40,2:0};
  const paths = compareContributions([...rows].reverse(), targets, draft, pac, false)!;
  assert.equal(paths.length,13);
  assert.deepEqual(paths[3].map(r => r.gapBuy), [0,50000,0]);
  assert.deepEqual(paths[4].map(r => r.gapBuy), [20000,30000,0]);
  assert.equal(paths[4][0].gaps,6000);
  assert.equal(paths[4][0].saved,860000/1200000*10000);
  for (const month of paths.slice(1)) {
    assert.equal(month.reduce((s,r) => s+r.savedBuy,0),50000);
    assert.equal(month.reduce((s,r) => s+r.gapBuy,0),50000);
  }
  const skipped = compareContributions(rows, targets, draft, pac, true)!;
  assert.deepEqual(skipped[0], skipped[1]);
  assert.deepEqual(skipped[5], paths[4]);
  assert.equal(rows[1].value_minor,300000);
  assert.equal(compareContributions(rows, targets, {0:''}, pac, false), undefined);
  assert.equal(compareContributions(rows, targets, draft, {...pac, remaining:undefined}, false), undefined);
});
