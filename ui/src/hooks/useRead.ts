import { useEffect, useState } from 'react';
import { errorMessage } from '../utils/errorMessage';

// Pass a stable read function. Changing it cancels the previous panel request.
export function useRead<T>(read: ((signal: AbortSignal) => Promise<T>) | undefined) {
  const [result, setResult] = useState<{ read: typeof read; data?: T; error?: string }>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setResult(undefined);
    if (!read) return;
    const controller = new AbortController();
    const { signal } = controller;
    read(signal)
      .then(value => { if (!signal.aborted) setResult({ read, data: value }); })
      .catch(cause => { if (!signal.aborted) setResult({ read, error: errorMessage(cause) }); });
    return () => controller.abort();
  }, [read, attempt]);

  // Never render the previous selection while waiting for the new effect.
  const current = result?.read === read ? result : undefined;
  return { data: current?.data, error: current?.error, retry: () => setAttempt(n => n + 1) };
}
