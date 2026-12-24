import type { Holding } from '../../../api';
import type { AllocationTarget } from '../../../pb/v1/holding_pb.js';
import type { accountPlan } from '../pac.ts';
import { bps } from '../../../utils/format.ts';

type Target = Pick<AllocationTarget, 'holdingId' | 'instrumentId' | 'weightBps'>;
type Position = Pick<Holding, 'id' | 'instrument_id' | 'value_minor'>;
export type Draft = Partial<Record<number, number | string>>;

export function allocationPlan<T extends Position>(holdings: T[], targets: Target[], draft: Draft, amount: number) {
  const byID = new Map(targets.map(t => [t.holdingId, t]));
  if (holdings.length !== targets.length || holdings.some(h => byID.get(BigInt(h.id))?.instrumentId !== BigInt(h.instrument_id))) return;

  const total = holdings.reduce((sum, h) => sum + h.value_minor, 0);
  const rows = [...holdings].sort((a, b) => a.id - b.id).map(h => {
    const target = byID.get(BigInt(h.id))!;
    const saved = target.weightBps === undefined ? undefined : Number(target.weightBps);
    const input = draft[h.id] ?? (saved === undefined ? '' : saved / 100);
    const weight = input === '' ? undefined : bps(input);
    const invalid = weight !== undefined && (!Number.isSafeInteger(weight) || weight < 0 || weight > 10000);
    const current = total ? Math.round(h.value_minor * 10000 / total) : undefined;
    const drift = current === undefined || weight === undefined || invalid ? undefined : current - weight;
    return { h, target, saved, input, weight, invalid, current, drift };
  });
  const dirty = rows.some(r => r.saved !== r.weight);
  const allocated = rows.reduce((sum, r) => sum + (r.invalid ? 0 : r.weight ?? 0), 0);
  const missing = rows.filter(r => r.weight === undefined || r.invalid).length;
  const complete = !missing && allocated === 10000;
  const validAmount = Number.isSafeInteger(amount) && amount >= 0 && amount <= 1_000_000_000_000;
  const simulate = complete && validAmount;
  // Scale by basis points until the final division. The product can exceed safe integer precision.
  const gaps = rows.map(r => {
    if (!simulate) return 0n;
    const gap = BigInt(total + amount) * BigInt(r.weight!) - BigInt(r.h.value_minor) * 10000n;
    return gap > 0n ? gap : 0n;
  });
  const sum = gaps.reduce((a, b) => a + b, 0n);
  let cumulative = 0n;
  let assigned = 0;
  const preview = rows.map((r, i) => {
    cumulative += gaps[i];
    // Round the running amount so every cent is assigned exactly once.
    const next = sum ? Number((cumulative * BigInt(amount) + sum / 2n) / sum) : 0;
    const suggested = simulate ? next - assigned : undefined;
    assigned = next;
    const projected = suggested !== undefined && total + amount > 0
      ? (r.h.value_minor + suggested) * 10000 / (total + amount) : undefined;
    return { ...r, suggested, projected };
  });
  return { rows: preview, total, allocated, dirty, complete, missing, simulate, validAmount };
}

// Both paths invest only the money assigned by the PAC. Recompute the gaps after every purchase.
export function compareContributions<T extends Position>(holdings: T[], targets: Target[], draft: Draft,
  pac: Pick<ReturnType<typeof accountPlan>, 'allocated' | 'remaining' | 'amounts' | 'share'>, skip: boolean) {
  if (pac.remaining === undefined || pac.share > 10000 || !pac.allocated) return;
  const first = new Map(holdings.map(h => [h.id, h.value_minor]));
  let gapPath = holdings;
  const months = [];
  for (let month = 0; month <= 12; month++) {
    const count = Math.max(0, month - Number(skip));
    const pay = count > 0;
    const plan = allocationPlan(gapPath, targets, draft, pay ? pac.allocated : 0);
    if (!plan?.simulate) return;
    const total = plan.total + (pay ? pac.allocated : 0);
    const rows = plan.rows.map(r => {
      const monthly = pac.amounts.get(r.h.id)!;
      const original = first.get(r.h.id)!;
      return {
        saved: total ? (original + count * monthly) * 10000 / total : undefined,
        gaps: r.projected, weight: r.weight!, savedBuy: pay ? monthly : 0, gapBuy: r.suggested!,
      };
    });
    months.push(rows);
    gapPath = plan.rows.map(r => ({ ...r.h, value_minor: r.h.value_minor + r.suggested! }));
  }
  return months;
}
