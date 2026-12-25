import { useEffect, useMemo, useRef, useState } from 'react';
import { summaryClient, type Account, type Holding } from '../../../api';
import type { FundComposition } from '../../../pb/v1/summary_pb.js';
import { errorMessage } from '../../../utils/errorMessage';
import { useRefreshInstrument } from '../useRefreshInstrument';
import { investmentInputs, type BeforeRefresh } from './changes';

export type ReloadPortfolio = (opts?: { refreshInstruments?: boolean; onLoaded?: () => void }) => Promise<void>;

export function useFundProfiles(allAccounts: Account[], allHoldings: Holding[], revision: string, reload: ReloadPortfolio) {
  const [profiles, setProfiles] = useState<FundComposition[]>();
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState('');
  const inputs = useMemo(() => investmentInputs(allAccounts, allHoldings), [allAccounts, allHoldings]);
  const pending = useRef<BeforeRefresh | undefined>(undefined);
  const [comparison, setComparison] = useState<BeforeRefresh | 'changed'>();

  // Capture the initiating render, but pair it only with the read after a successful reload.
  const onRefreshed = (isins: string[]) => reload({
    refreshInstruments: true,
    onLoaded: () => {
      pending.current = profiles ? { inputs, profiles, refreshed: new Set(isins) } : undefined;
    },
  });
  const { refreshingISIN, refreshInstrument } = useRefreshInstrument(isin => onRefreshed([isin]));
  const [batchBusy, setBatchBusy] = useState(false);
  useEffect(() => {
    if (batchBusy || refreshingISIN) setComparison(undefined);
  }, [batchBusy, refreshingISIN]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const previous = pending.current;
    setComparison(undefined);
    setError('');
    setProfiles(undefined);
    summaryClient.listFundCompositions({}, { signal }).then(res => {
      if (signal.aborted) return;
      // A failed read can be retried without repeating the provider refresh.
      if (pending.current === previous) pending.current = undefined;
      setProfiles(res.funds);
      if (previous) setComparison(previous.inputs === inputs ? previous : 'changed');
    }).catch(cause => {
      if (!signal.aborted) setError(errorMessage(cause));
    });
    return () => controller.abort();
  }, [allHoldings, revision, inputs, attempt]);

  return { profiles, error, retry: () => setAttempt(n => n + 1), comparison, dismiss: () => setComparison(undefined),
    refreshingISIN, refreshInstrument, batchBusy, setBatchBusy, onRefreshed };
}
