import { useEffect, useState } from 'react';
import { Alert, Box, Button, Group, Paper, Progress, Text } from '@mantine/core';
import {
  syncInstrumentCatalog,
  enrichInstrumentCatalog,
  reclassifyInstruments,
  instrumentClient,
  type Instrument,
} from '../../api';

type EnrichmentMode = 'missing' | 'discover' | 'oldest';
type EnrichmentProgress = {
  mode: EnrichmentMode;
  phase: string;
  current?: string;
  processed: number;
  total: number;
  available?: number;
  enriched: number;
  skipped: number;
  failed: number;
  done: boolean;
  error?: string;
};

export function CatalogSync({
  instruments,
  reload,
}: {
  instruments: Instrument[];
  reload: (opts?: { refreshInstruments?: boolean }) => Promise<void>;
}) {
  const [error, setError] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [enriching, setEnriching] = useState(false);
  const [reclassifying, setReclassifying] = useState(false);
  const [notice, setNotice] = useState('');
  const [streamController, setStreamController] = useState<AbortController>();
  const [streamProgress, setStreamProgress] = useState<EnrichmentProgress>();
  const busy = syncing || enriching || reclassifying || !!streamController;
  const syncCatalog = async () => {
    setSyncing(true);
    try {
      const result = await syncInstrumentCatalog(4000);
      setNotice(
        `Received ${result.received} of ${result.available}. Saved ${result.saved}, skipped ${result.received - result.saved}.${result.truncated ? ' Partial catalog.' : ''}`,
      );
      setError('');
      await reload({ refreshInstruments: true });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSyncing(false);
    }
  };

  const enrichCatalog = async () => {
    setEnriching(true);
    try {
      const result = await enrichInstrumentCatalog(20);
      setNotice(
        `Refreshed ${result.enriched} product profiles${result.failed ? `; ${result.failed} failed and can be retried` : ''}.`,
      );
      setError('');
      await reload({ refreshInstruments: true });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setEnriching(false);
    }
  };

  const localReclassify = async () => {
    setReclassifying(true);
    try {
      const result = await reclassifyInstruments();
      setNotice(
        `Local refresh complete: ${result.updated.toLocaleString()} of ${result.total.toLocaleString()} instruments re-classified with updated strategies and providers.`,
      );
      setError('');
      await reload({ refreshInstruments: true });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setReclassifying(false);
    }
  };

  const streamEnrichment = async (mode: EnrichmentMode) => {
    const controller = new AbortController();
    setStreamController(controller);
    setStreamProgress({
      mode,
      phase: 'loading',
      processed: 0,
      total: 0,
      enriched: 0,
      skipped: 0,
      failed: 0,
      done: false,
    });
    setNotice('');
    setError('');
    try {
      let latest: EnrichmentProgress | undefined;
      for await (const res of instrumentClient.streamInstrumentCatalog({ mode }, { signal: controller.signal })) {
        latest = {
          mode: res.mode as EnrichmentMode,
          phase: res.phase,
          current: res.current ?? undefined,
          processed: res.processed,
          total: res.total,
          available: res.available ?? undefined,
          enriched: res.enriched,
          skipped: res.skipped,
          failed: res.failed,
          done: res.done,
          error: res.error ?? undefined,
        };
        setStreamProgress(latest);
        if (latest?.error) setError(latest.error);
      }
      if (latest?.done && !latest.error)
        setNotice(`Finished: ${latest.enriched} refreshed, ${latest.skipped} skipped, ${latest.failed} failed.`);
      else if (!latest?.error) setError('Refresh ended before completion. Retry to resume.');
    } catch (cause) {
      if (controller.signal.aborted) {
        setNotice(
          'Refresh stopped. Completed profiles were saved. The next run will resume from the remaining or oldest records.',
        );
      } else {
        setError(cause instanceof Error ? cause.message : String(cause));
      }
    } finally {
      try {
        await reload({ refreshInstruments: true });
      } finally {
        setStreamController((current) => (current === controller ? undefined : current));
      }
    }
  };

  const refreshedCount = instruments.filter((instrument) => instrument.data_status === 'enriched').length;
  const nonUCITSCount = instruments.filter((instrument) => !instrument.ucits).length;
  const streamLabel =
    streamProgress?.mode === 'discover'
      ? 'Enriching missing profiles'
      : streamProgress?.mode === 'oldest'
        ? 'Refreshing oldest profiles first'
        : 'Refreshing missing profiles';
  const staleCount = instruments.filter((i) => {
    if (i.data_status !== 'enriched' || !i.refreshed_at) return false;
    const parsed = new Date(i.refreshed_at).getTime();
    return Date.now() - parsed > 30 * 24 * 3600 * 1000;
  }).length;
  const enrichedDates = instruments
    .filter((i) => i.data_status === 'enriched')
    .map((i) => i.refreshed_at)
    .filter((d): d is string => Boolean(d))
    .sort();
  const oldestRefreshDate = enrichedDates.length > 0 ? new Date(enrichedDates[0]).toLocaleDateString() : 'None';

  useEffect(() => () => streamController?.abort(), [streamController]);
  return (
    <>
      {error && <Alert color="red">{error}</Alert>}
      {notice && (
        <Alert color="teal" withCloseButton onClose={() => setNotice('')}>
          {notice}
        </Alert>
      )}
      <Paper className="metric" p="lg" radius="lg">
        <Group justify="space-between" align="end" wrap="wrap">
          <Box>
            <Text fw={700}>Local catalog health</Text>
            <Text size="sm" c="dimmed">
              {instruments.length.toLocaleString()} total · {refreshedCount.toLocaleString()} refreshed ·{' '}
              {staleCount.toLocaleString()} stale (&gt;30d) · {nonUCITSCount.toLocaleString()} non-UCITS · Oldest
              refresh: {oldestRefreshDate}
            </Text>
          </Box>
          <Group wrap="wrap">
            <Button
              variant="light"
              color="teal"
              loading={reclassifying}
              disabled={busy}
              onClick={() => void localReclassify()}
            >
              Local refresh
            </Button>
            <Button variant="light" loading={syncing} disabled={busy} onClick={() => void syncCatalog()}>
              Sync catalog
            </Button>
            <Button variant="light" disabled={busy} onClick={() => void streamEnrichment('discover')}>
              Enrich missing
            </Button>
            <Button
              variant="light"
              loading={enriching}
              disabled={busy || refreshedCount === instruments.length}
              onClick={() => void enrichCatalog()}
            >
              Refresh next 20
            </Button>
            <Button
              disabled={busy || instruments.length === 0}
              onClick={() => void streamEnrichment(refreshedCount < instruments.length ? 'missing' : 'oldest')}
            >
              Refresh all
            </Button>
            {streamController && (
              <Button color="red" variant="light" onClick={() => streamController.abort()}>
                Stop
              </Button>
            )}
          </Group>
        </Group>
        <Text size="xs" c="dimmed" mt="xs">
          Local refresh recalculates categories offline. Sync downloads the justETF catalog.
        </Text>
        {streamProgress && (
          <Box mt="md">
            <Group justify="space-between" mb={5}>
              <Text size="sm" fw={650}>
                {streamLabel}
              </Text>
              <Text size="sm" c="dimmed">
                {streamProgress.phase === 'loading'
                  ? 'Loading screener…'
                  : `${streamProgress.processed.toLocaleString()} / ${streamProgress.total.toLocaleString()}`}
              </Text>
            </Group>
            <Progress
              value={streamProgress.total ? (streamProgress.processed / streamProgress.total) * 100 : 0}
              animated={!streamProgress.done}
              striped={!streamProgress.done}
            />
            <Text size="xs" c="dimmed" mt={5}>
              {streamProgress.current ? `Current ${streamProgress.current} · ` : ''}
              {streamProgress.enriched} refreshed · {streamProgress.skipped} skipped · {streamProgress.failed} failed
            </Text>
          </Box>
        )}
      </Paper>
    </>
  );
}
