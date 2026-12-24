import { Code, ConnectError } from '@connectrpc/connect';
import type { Holding, Instrument } from '../../../api';
import type { FundComposition } from '../../../pb/v1/summary_pb.js';

export function profileQueue(holdings: Holding[], instruments: Instrument[], profiles: FundComposition[]) {
  const catalog = new Map(instruments.map(i => [i.id, i]));
  const reported = new Set(profiles.filter(p => p.holdings.length && p.holdingsAsOf).map(p => Number(p.instrumentId)));
  const targets = new Map<string, { missing: boolean; fetched: number }>();
  for (const h of holdings) {
    const item = catalog.get(h.instrument_id);
    if ((h.instrument_type ?? item?.instrument_type) !== 'etf') continue;
    const isin = (h.instrument_isin || item?.isin || '').trim().toUpperCase();
    // Lookup accepts ticker searches too. Only submit held ISINs.
    if (!/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(isin)) continue;
    const fetched = item?.data_status === 'enriched' ? Date.parse(item.refreshed_at ?? '') || 0 : 0;
    targets.set(isin, { missing: !fetched || !reported.has(h.instrument_id), fetched });
  }
  return [...targets].sort(([a, x], [b, y]) =>
    Number(y.missing) - Number(x.missing) || x.fetched - y.fetched || a.localeCompare(b)
  ).map(([isin]) => isin);
}

export async function refreshProfiles(
  isins: string[], signal: AbortSignal,
  lookup: (isin: string, signal: AbortSignal) => Promise<unknown>,
  progress: (isin: string, index: number, failures: number) => void,
) {
  const failed: string[] = [];
  let stopped = '';
  let index = 0;
  // The backend paces profile requests. Keep one in flight and never retry automatically.
  for (; index < isins.length; index++) {
    if (signal.aborted) break;
    const isin = isins[index];
    progress(isin, index, failed.length);
    try {
      await lookup(isin, signal);
    } catch (cause) {
      if (signal.aborted) break;
      const { code } = ConnectError.from(cause);
      if (code === Code.NotFound || code === Code.InvalidArgument) {
        failed.push(isin);
        continue;
      }
      // Rate limits and provider outages both arrive as Unavailable.
      stopped = code === Code.PermissionDenied || code === Code.Unauthenticated
        ? 'Access denied' : 'Refresh interrupted. Try again later.';
      break;
    }
  }
  if (signal.aborted) stopped = 'Cancelled';
  return { refreshed: index - failed.length, failed, remaining: [...failed, ...isins.slice(index)], stopped };
}
