import type { Holding } from '../../../api';
import type { AllocationTarget } from '../../../pb/v1/holding_pb.js';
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
    const current = total ? h.value_minor * 10000 / total : undefined;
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
