import { notifications } from '@mantine/notifications';
import { useEffect, useState } from 'react';
import { watchContinuousRefresh, setContinuousRefresh, type RefreshTickData } from '../api';

export function useContinuousRefresh(userId?: string) {
  const [tick, setTick] = useState<RefreshTickData | null>(null);

  useEffect(() => {
    setTick(null);
    const abortController = new AbortController();

    (async () => {
      while (!abortController.signal.aborted) {
        try {
          for await (const incoming of watchContinuousRefresh({ signal: abortController.signal })) {
            setTick(prev => ({
              ...incoming,
              ticker: incoming.ticker || prev?.ticker || '',
              isin: incoming.isin || prev?.isin || '',
            }));
          }
        } catch {
          // Reconnect to observe the server’s current state.
        }
        if (!abortController.signal.aborted) {
          setTick(null);
          await new Promise(resolve => setTimeout(resolve, 3000));
        }
      }
    })();

    return () => abortController.abort();
  }, [userId]);

  const toggle = async () => {
    if (!tick) return;

    try {
      await setContinuousRefresh(!tick.enabled);
    } catch (error) {
      notifications.show({ color: 'red', message: error instanceof Error ? error.message : String(error) });
    }
  };

  return { tick, toggle };
}
