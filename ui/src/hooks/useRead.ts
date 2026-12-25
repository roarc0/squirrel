import { useEffect, useState } from 'react';
import { errorMessage } from '../utils/errorMessage';

// Pass a stable read function. Changing it cancels the previous panel request.
export function useRead<T>(read: (signal: AbortSignal) => Promise<T>) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setError('');
    setData(undefined);
    read(signal)
      .then(value => { if (!signal.aborted) setData(value); })
      .catch(cause => { if (!signal.aborted) setError(errorMessage(cause)); });
    return () => controller.abort();
  }, [read, attempt]);

  return { data, error, retry: () => setAttempt(n => n + 1) };
}
