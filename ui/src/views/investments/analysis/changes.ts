import type { Account, Holding } from '../../../api';
import type { FundComposition } from '../../../pb/v1/summary_pb.js';
import { reportDate, unidentifiedBps, weights, type Dimension, type Fund } from './analysis.ts';

// Identify the individual inputs, since offsetting edits can leave portfolio totals unchanged.
export function investmentInputs(accounts: Account[], holdings: Holding[]) {
  return JSON.stringify([
    accounts.map(a => [a.id, a.currency, a.balance_minor, a.pac_amount_minor]).sort(),
    holdings.map(h => [h.id, h.account_id, h.instrument_id, h.instrument_isin, h.instrument_type,
      h.value_minor, h.invested_minor, h.pac_bps, h.pac_frequency]).sort(),
  ]);
}

export type BeforeRefresh = { inputs: string; profiles: FundComposition[]; refreshed: Set<string> };

export function researchChanges(funds: Fund[], profiles: FundComposition[], refreshed: Set<string>,
  dimension: Dimension, projected: boolean) {
  const prior = new Map(profiles.map(p => [Number(p.instrumentId), p]));
  let delta = 0;
  const reports = funds.filter(f => !f.stock && refreshed.has(f.isin)).map(fund => {
    const profile = prior.get(fund.id);
    const old = weights(profile, dimension);
    const current = fund[dimension];
    const value = fund.now + (projected ? fund.pac : 0);
    const before = value * (10000 - unidentifiedBps(old));
    const after = value * (10000 - unidentifiedBps(current));
    delta += after - before;
    const rows = [...new Set([...old.keys(), ...current.keys()])].flatMap(key => {
      const a = old.get(key), b = current.get(key);
      if (a?.bps === b?.bps) return [];
      return [{ key, name: b?.name ?? a!.name, before: a?.bps, after: b?.bps }];
    });
    return { fund, value, before: before / 10000, after: after / 10000, rows,
      beforeDate: reportDate(profile, dimension), afterDate: reportDate(fund.profile, dimension) };
  });
  return { delta: delta / 10000, reports };
}
