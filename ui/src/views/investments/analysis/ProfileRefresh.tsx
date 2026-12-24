import { useEffect, useRef, useState } from 'react';
import { Box, Button, Group, Progress, Text } from '@mantine/core';
import { IconRefresh } from '@tabler/icons-react';
import { instrumentClient } from '../../../api';
import { refreshProfiles } from './refresh';

type Result = Awaited<ReturnType<typeof refreshProfiles>>;
type ProgressInfo = { isin: string; index: number; total: number; failures: number };

export function ProfileRefresh({ queue, disabled, onBusyChange, onRefreshed }: {
  queue: string[];
  disabled: boolean;
  onBusyChange: (busy: boolean) => void;
  onRefreshed: (isins: string[]) => Promise<void>;
}) {
  const request = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState<ProgressInfo>();
  const [result, setResult] = useState<Result>();
  useEffect(() => () => {
    if (request.current) {
      request.current.abort();
      request.current = null;
      onBusyChange(false);
    }
  }, [onBusyChange]);

  const run = async (isins: string[]) => {
    if (request.current || disabled || !isins.length) return;
    const controller = new AbortController();
    request.current = controller;
    setResult(undefined);
    onBusyChange(true);
    try {
      const outcome = await refreshProfiles(isins, controller.signal,
        (query, signal) => instrumentClient.lookupInstrument({ query }, { signal }),
        (isin, index, failures) => setProgress({ isin, index, failures, total: isins.length }));
      if (request.current !== controller) return;
      setProgress(undefined);
      setResult(outcome);
      if (outcome.refreshed) await onRefreshed(isins.filter(isin => !outcome.remaining.includes(isin)));
    } finally {
      if (request.current === controller) {
        request.current = null;
        onBusyChange(false);
      }
    }
  };

  const retry = queue.filter(isin => result?.remaining.includes(isin));
  return <Box>
    <Group justify="space-between" gap="xs">
      <Box flex="1 1 240px">
        <Text size="sm" fw={600}>justETF · {queue.length} {queue.length === 1 ? 'ETF' : 'ETFs'} across all active accounts</Text>
        <Text size="xs" c="dimmed">All currencies. Missing breakdowns and oldest profiles first. Your balances stay unchanged.</Text>
      </Box>
      {progress ? <Button size="xs" variant="default" onClick={() => request.current?.abort()}>Cancel</Button> : <>
        {retry.length > 0 && <Button size="xs" disabled={disabled} onClick={() => void run(retry)}>Retry remaining ({retry.length})</Button>}
        <Button size="xs" variant="light" leftSection={<IconRefresh size={14} />} disabled={disabled}
          onClick={() => void run(queue)}>Refresh ETF profiles</Button>
      </>}
    </Group>
    <Box role="status">
      {progress && <>
        <Progress aria-label="ETF profiles checked" size={5} mt="xs" value={100 * progress.index / progress.total} />
        <Text size="xs" mt={4}>{progress.index + 1} of {progress.total} · Fetching {progress.isin} · {progress.failures} failed</Text>
      </>}
      {result && <>
        <Text size="xs" mt={4} c={result.remaining.length ? 'orange' : 'teal'}>
          {result.stopped && result.stopped + ' · '}{result.refreshed} of {result.refreshed + result.remaining.length} refreshed
          {result.failed.length > 0 && ` · ${result.failed.length} failed`}
        </Text>
        {result.remaining.length > 0 && <Box component="details" fz="xs">
          <summary style={{ cursor: 'pointer' }}>Show {result.remaining.length} remaining</summary>
          {result.failed.length > 0 && <div>Failed · {result.failed.join(', ')}</div>}
          {result.stopped && <div>Unfinished · {result.remaining.slice(result.failed.length).join(', ')}</div>}
        </Box>}
      </>}
    </Box>
  </Box>;
}
