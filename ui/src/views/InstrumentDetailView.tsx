import { useCallback, useEffect, useState } from 'react';
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Card,
  Divider,
  Group,
  Paper,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { LoadError } from '../components/LoadError';
import { errorMessage } from '../utils/errorMessage';
import { IconArrowLeft, IconExternalLink, IconRefresh, IconStar, IconStarFilled } from '@tabler/icons-react';
import { lookupInstrument, instrumentClient, type Instrument } from '../api';
import { useProfile, savingInstrumentStar, toggleInstrumentStar } from '../hooks/useProfile';
import { Chip, ISINBadge, ReplicationChip, TickerBadge } from '../components/Chip';
import { instrumentLabels, label, relativeDate, percent, fundSize } from '../utils/format';
import { computeInstrumentScore, isESG, resolveInstrumentProvider } from '../utils/rankFilters';
import { PerformanceChart, type PerfPoint } from './finder/PerformanceChart';
import { InstrumentAlternatives } from './finder/InstrumentAlternatives';

const DOMICILE_DATA: Record<string, { flag: string; name: string }> = {
  IE: { flag: '🇮🇪', name: 'Ireland' },
  LU: { flag: '🇱🇺', name: 'Luxembourg' },
  DE: { flag: '🇩🇪', name: 'Germany' },
  FR: { flag: '🇫🇷', name: 'France' },
  GB: { flag: '🇬🇧', name: 'United Kingdom' },
  US: { flag: '🇺🇸', name: 'United States' },
  CH: { flag: '🇨🇭', name: 'Switzerland' },
  NL: { flag: '🇳🇱', name: 'Netherlands' },
  SE: { flag: '🇸🇪', name: 'Sweden' },
  IT: { flag: '🇮🇹', name: 'Italy' },
};

export function InstrumentDetailView({
  isin,
  instrument,
  instruments = [],
  onBack,
  onCompare,
  onBacktest,
  onOpenDetail,
  reload,
}: {
  isin: string;
  instrument: Instrument | undefined;
  instruments?: Instrument[];
  onBack: () => void;
  onCompare: (isin: string) => void;
  onBacktest: (isin: string) => void;
  onOpenDetail?: (isin: string) => void;
  reload?: (opts?: { refreshInstruments?: boolean }) => Promise<void>;
}) {
  const [series, setSeries] = useState<PerfPoint[]>([]);
  const [fetchedAt, setFetchedAt] = useState('');
  const [status, setStatus] = useState<'idle' | 'loading' | 'refreshing' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState('');
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState('');

  const score = instrument ? computeInstrumentScore(instrument) : null;

  const handleFetch = async () => {
    setFetching(true);
    setFetchError('');
    try {
      await lookupInstrument(isin);
      notifications.show({ color: 'teal', title: 'Instrument imported', message: `Successfully fetched ${isin} from justETF.` });
      await reload?.({ refreshInstruments: true });
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : String(err));
    } finally {
      setFetching(false);
    }
  };

  const [profile] = useProfile();
  const starred = profile.starred_instruments.includes(isin);

  const load = useCallback(async (refresh = false) => {
    setStatus(refresh ? 'refreshing' : 'loading');
    setErrorMsg('');
    try {
      const res = refresh
        ? await instrumentClient.refreshInstrumentPerformance({ isin })
        : await instrumentClient.getInstrumentPerformance({ isin });
      setSeries((res.series ?? []).map((p: { date: string; changeBps: bigint | number | string }) => ({ date: p.date, change_bps: Number(p.changeBps) })));
      setFetchedAt(res.fetchedAt ?? '');
      setStatus('idle');
    } catch (e) {
      setErrorMsg(errorMessage(e));
      setStatus('error');
    }
  }, [isin]);

  useEffect(() => { void load(false); }, [load]);

  if (!instrument) {
    return (
      <Stack p="md" gap="sm">
        <Button variant="subtle" size="compact-sm" leftSection={<IconArrowLeft size={14} />} onClick={onBack} w="fit-content">
          Back to finder
        </Button>
        <Card withBorder p="xl" radius="md">
          <Stack gap="sm" align="flex-start">
            <Group gap="xs">
              <Text fw={700} size="lg">{isin}</Text>
              <Badge color="gray" variant="light">Uncataloged Instrument</Badge>
            </Group>
            <Text size="sm" c="dimmed">
              This instrument is not yet stored in your local catalog. You can fetch and enrich it directly from justETF right now.
            </Text>
            {fetchError && <Alert color="red" title="Fetch failed">{fetchError}</Alert>}
            <Group gap="sm" mt="xs">
              <Button
                color="teal"
                loading={fetching}
                leftSection={<IconRefresh size={16} />}
                onClick={() => void handleFetch()}
              >
                Fetch & Add from justETF
              </Button>
              <Button variant="default" onClick={onBack}>
                Return to Finder
              </Button>
            </Group>
          </Stack>
        </Card>
      </Stack>
    );
  }

  const domicileInfo = instrument.domicile ? DOMICILE_DATA[instrument.domicile] : undefined;
  const domicileText = domicileInfo ? `${domicileInfo.flag} ${domicileInfo.name} (${instrument.domicile})` : (instrument.domicile || '—');

  return (
    <Stack p="md" gap="md">
      {/* Top action bar */}
      <Group justify="space-between" align="center">
        <Button
          variant="subtle"
          size="sm"
          leftSection={<IconArrowLeft size={16} />}
          onClick={onBack}
          px={8}
        >
          Back to finder
        </Button>
        <Group gap="xs">
          <Button size="xs" variant="default" onClick={() => onCompare(isin)}>Compare in Finder</Button>
          <Button size="xs" onClick={() => onBacktest(isin)}>Open in Backtest</Button>
          {instrument.source_url && (
            <Tooltip label="Open profile on justETF" withArrow>
              <Button
                component="a"
                href={instrument.source_url}
                target="_blank"
                rel="noopener noreferrer"
                variant="default"
                size="xs"
                rightSection={<IconExternalLink size={13} />}
              >
                justETF
              </Button>
            </Tooltip>
          )}
          <Tooltip label={starred ? 'Remove from starred' : 'Star this instrument'} withArrow>
            <ActionIcon
              variant={starred ? 'light' : 'default'}
              color={starred ? 'yellow' : undefined}
              size="md"
              disabled={savingInstrumentStar(isin)}
              onClick={() => void toggleInstrumentStar(isin)}
              aria-label={starred ? 'Remove from starred' : 'Star this instrument'}
            >
              {starred ? <IconStarFilled size={16} /> : <IconStar size={16} />}
            </ActionIcon>
          </Tooltip>
          <Tooltip label={status === 'refreshing' ? 'Refreshing performance…' : 'Refresh performance data'} withArrow>
            <ActionIcon
              variant="default"
              size="md"
              loading={status === 'refreshing'}
              onClick={() => void load(true)}
              aria-label="Refresh performance data"
            >
              <IconRefresh size={15} />
            </ActionIcon>
          </Tooltip>
        </Group>
      </Group>

      {/* Main Header Banner Card with Clickable Chips */}
      <Paper withBorder p="md" radius="md" style={{ backgroundColor: 'var(--mantine-color-body)' }}>
        <Stack gap="sm">
          <Group justify="space-between" align="flex-start" wrap="nowrap">
            <Group gap="sm" align="center" wrap="wrap" style={{ minWidth: 0, flex: 1 }}>
              {instrument.ticker && <TickerBadge ticker={instrument.ticker} size="lg" />}
              <Text fw={700} size="xl" style={{ lineHeight: 1.25 }}>
                {instrument.name}
              </Text>
            </Group>
            {score !== null && (
              <Tooltip label={`Composite ETF Score: ${score.toFixed(1)} / 100 · based on TER, tracking diff, fund size, and history`} withArrow>
                <Badge size="lg" variant="filled" color="grape" style={{ flexShrink: 0, height: 28, fontSize: 13 }}>
                  Score {score.toFixed(1)}
                </Badge>
              </Tooltip>
            )}
          </Group>

          {/* Chips Row: Clickable ISINBadge, Type, Asset Class, Policy, Replication, UCITS, Hedged */}
          <Group gap={6} wrap="wrap" align="center">
            <ISINBadge isin={instrument.isin} size="sm" />
            <Chip size="sm">{instrumentLabels[instrument.instrument_type] || instrument.instrument_type.toUpperCase()}</Chip>
            {instrument.asset_class && (
              <Chip size="sm" colorKey={instrument.asset_class}>
                {label(instrument.asset_class)}
              </Chip>
            )}
            <Chip size="sm" colorKey={instrument.distribution === 'accumulating' ? 'acc' : 'dist'}>
              {instrument.distribution === 'accumulating' ? 'Accumulating (Acc)' : 'Distributing (Dist)'}
            </Chip>
            {instrument.replication && (
              <ReplicationChip value={instrument.replication} size="sm" />
            )}
            {instrument.strategy && (
              <Badge size="sm" variant="light" color="indigo">
                {label(instrument.strategy)}
              </Badge>
            )}
            {isESG(instrument) && (
              <Badge size="sm" variant="light" color="green">
                ESG / SRI Screened
              </Badge>
            )}
            <Badge size="sm" variant="light" color={instrument.ucits ? 'teal' : 'gray'}>
              {instrument.ucits ? 'UCITS Compliant' : 'Non-UCITS'}
            </Badge>
            {instrument.currency_hedged && (
              <Badge size="sm" variant="light" color="blue">
                Hedged
              </Badge>
            )}
            {instrument.refreshed_at && (
              <Tooltip label={`Last refreshed: ${new Date(instrument.refreshed_at).toLocaleString()}`} withArrow>
                <Badge size="sm" variant="outline" color="gray">
                  Refreshed {relativeDate(instrument.refreshed_at)}
                </Badge>
              </Tooltip>
            )}
          </Group>
        </Stack>
      </Paper>

      {/* Hero Key Metrics Strip */}
      <SimpleGrid cols={{ base: 2, sm: 3, md: 6 }} spacing="sm">
        <Paper withBorder p="xs" radius="sm" ta="center">
          <Text size="11px" c="dimmed" tt="uppercase" fw={600}>TER</Text>
          <Text size="lg" fw={700} c="teal">{percent(instrument.ter_bps)}</Text>
        </Paper>

        <Paper withBorder p="xs" radius="sm" ta="center">
          <Text size="11px" c="dimmed" tt="uppercase" fw={600}>Fund Size</Text>
          <Text size="lg" fw={700}>{fundSize(instrument.fund_size_million)}</Text>
        </Paper>

        <Paper withBorder p="xs" radius="sm" ta="center">
          <Text size="11px" c="dimmed" tt="uppercase" fw={600}>Currency</Text>
          <Text size="lg" fw={700}>{instrument.fund_currency}</Text>
        </Paper>

        <Paper withBorder p="xs" radius="sm" ta="center">
          <Text size="11px" c="dimmed" tt="uppercase" fw={600}>Inception</Text>
          {instrument.inception_date ? (
            <Tooltip label={`Incepted: ${instrument.inception_date}`} withArrow>
              <div>
                <Text size="sm" fw={700}>{new Date(`${instrument.inception_date}T00:00:00`).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}</Text>
                <Text size="10px" c="dimmed">{relativeDate(instrument.inception_date)}</Text>
              </div>
            </Tooltip>
          ) : (
            <Text size="lg" fw={700} c="dimmed">—</Text>
          )}
        </Paper>

        <Paper withBorder p="xs" radius="sm" ta="center">
          <Text size="11px" c="dimmed" tt="uppercase" fw={600}>Domicile</Text>
          <Text size="sm" fw={700}>
            {domicileInfo?.flag ?? '🌐'} {instrument.domicile || '—'}
          </Text>
          {domicileInfo && <Text size="10px" c="dimmed" truncate>{domicileInfo.name}</Text>}
        </Paper>

        <Paper withBorder p="xs" radius="sm" ta="center">
          <Text size="11px" c="dimmed" tt="uppercase" fw={600}>
            {instrument.tracking_difference_bps !== null ? 'Tracking Diff' : 'Replication'}
          </Text>
          {instrument.tracking_difference_bps !== null ? (
            <Text size="lg" fw={700} c={instrument.tracking_difference_bps > 0 ? 'orange' : 'teal'}>
              {(instrument.tracking_difference_bps / 100).toFixed(2)}%
            </Text>
          ) : (
            <Text size="sm" fw={700} tt="capitalize" truncate>
              {instrument.replication ? instrument.replication.replace(/_/g, ' ') : '—'}
            </Text>
          )}
        </Paper>
      </SimpleGrid>

      {instrument.instrument_type === 'etf' && (
        <InstrumentAlternatives instrument={instrument} instruments={instruments} score={score} onOpenDetail={onOpenDetail} />
      )}

      {/* Chart card */}
      <Card withBorder p="md" radius="md">
        <Text fw={600} mb="sm">Historical Performance (EUR, total return incl. dividends)</Text>
        {status === 'error' && series.length > 0 && <Text c="red" size="sm" mb="sm">Refresh failed; showing saved data. {errorMsg}</Text>}
        {status === 'loading' ? (
          <Skeleton height={300} radius="sm" />
        ) : status === 'error' && series.length === 0 ? (
          <LoadError title="Could not load performance data" message={errorMsg} retry={() => void load(false)} />
        ) : series.length === 0 ? (
          <Stack align="center" py="xl" gap="xs">
            <Text c="dimmed" size="sm">No performance data loaded yet</Text>
            <Button size="xs" variant="light" onClick={() => void load(false)}>Load data</Button>
          </Stack>
        ) : (
          <PerformanceChart key={isin} points={series} isin={isin} fetchedAt={fetchedAt} />
        )}
        {fetchedAt && status !== 'loading' && series.length > 0 && (
          <Text size="xs" c="dimmed" mt="xs">
            Latest observation {series[series.length - 1].date}
            {' · '}Last fetched {new Date(fetchedAt).toLocaleString()}
            {' · '}{series.length.toLocaleString()} data points
          </Text>
        )}
      </Card>

      {/* Fund Internals & Details in Modern Cards Grid */}
      <Card withBorder p="md" radius="md">
        <Group justify="space-between" align="center" mb="md">
          <Text fw={700} size="md">Fund Internals & Specifications</Text>
          {instrument.data_status === 'enriched' && (
            <Badge size="xs" variant="light" color="teal">Enriched Profile</Badge>
          )}
        </Group>

        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg">
          {/* Column 1: Investment Profile & Benchmark */}
          <Stack gap="xs">
            <Text size="xs" fw={700} c="dimmed" tt="uppercase">Benchmark & Classification</Text>
            <Divider />

            <Group justify="space-between" align="center">
              <Text size="sm" c="dimmed">Tracked Index</Text>
              <Text size="sm" fw={600} ta="right">{instrument.index_name || '—'}</Text>
            </Group>

            <Group justify="space-between" align="center">
              <Text size="sm" c="dimmed">Provider / Issuer</Text>
              <Text size="sm" fw={600} ta="right">{resolveInstrumentProvider(instrument) || '—'}</Text>
            </Group>

            <Group justify="space-between" align="center">
              <Text size="sm" c="dimmed">Investment Focus</Text>
              <Text size="sm" ta="right">{instrument.investment_focus || '—'}</Text>
            </Group>

            <Group justify="space-between" align="center">
              <Text size="sm" c="dimmed">Asset Class</Text>
              {instrument.asset_class ? (
                <Chip size="sm" colorKey={instrument.asset_class}>{label(instrument.asset_class)}</Chip>
              ) : <Text size="sm" c="dimmed">—</Text>}
            </Group>

            <Group justify="space-between" align="center">
              <Text size="sm" c="dimmed">Strategy</Text>
              {instrument.strategy ? (
                <Badge size="sm" variant="light" color="indigo">{label(instrument.strategy)}</Badge>
              ) : <Text size="sm" c="dimmed">—</Text>}
            </Group>

            <Group justify="space-between" align="center">
              <Text size="sm" c="dimmed">ESG Screening</Text>
              {isESG(instrument) ? (
                <Badge size="sm" variant="light" color="green">✓ ESG / SRI Screened</Badge>
              ) : (
                <Text size="sm" c="dimmed">Standard / Traditional</Text>
              )}
            </Group>

            <Group justify="space-between" align="center">
              <Text size="sm" c="dimmed">Legal Wrapper</Text>
              <Chip size="sm">{instrumentLabels[instrument.instrument_type] || instrument.instrument_type.toUpperCase()}</Chip>
            </Group>
          </Stack>

          {/* Column 2: Mechanics, Structure & Quality */}
          <Stack gap="xs">
            <Text size="xs" fw={700} c="dimmed" tt="uppercase">Mechanics, Quality & Structure</Text>
            <Divider />

            <Group justify="space-between" align="center">
              <Text size="sm" c="dimmed">Distribution Policy</Text>
              <Group gap="xs">
                <Chip size="sm" colorKey={instrument.distribution === 'accumulating' ? 'acc' : 'dist'}>
                  {instrument.distribution === 'accumulating' ? 'Accumulating (Acc)' : 'Distributing (Dist)'}
                </Chip>
              </Group>
            </Group>

            <Group justify="space-between" align="center">
              <Text size="sm" c="dimmed">Replication Method</Text>
              <ReplicationChip value={instrument.replication} size="sm" />
            </Group>

            <Group justify="space-between" align="center">
              <Text size="sm" c="dimmed">UCITS Compliant</Text>
              <Badge size="sm" variant="light" color={instrument.ucits ? 'teal' : 'gray'}>
                {instrument.ucits ? '✓ UCITS Compliant' : '✕ Non-UCITS'}
              </Badge>
            </Group>

            <Group justify="space-between" align="center">
              <Text size="sm" c="dimmed">Currency Hedged</Text>
              <Badge size="sm" variant="light" color={instrument.currency_hedged ? 'blue' : 'gray'}>
                {instrument.currency_hedged ? 'Hedged' : 'Unhedged'}
              </Badge>
            </Group>

            <Group justify="space-between" align="center">
              <Text size="sm" c="dimmed">Domicile</Text>
              <Text size="sm" fw={500}>{domicileText}</Text>
            </Group>

            {instrument.tracking_difference_bps !== null && (
              <Group justify="space-between" align="center">
                <Tooltip label="Difference between fund return and index return over 1 year" withArrow>
                  <Text size="sm" c="dimmed" style={{ cursor: 'help', textDecoration: 'underline dotted' }}>
                    Tracking Difference (1Y)
                  </Text>
                </Tooltip>
                <Text size="sm" fw={600}>
                  {(instrument.tracking_difference_bps / 100).toFixed(2)}%
                </Text>
              </Group>
            )}

            {instrument.tracking_error_bps !== null && (
              <Group justify="space-between" align="center">
                <Tooltip label="Annualized volatility of excess returns relative to benchmark index" withArrow>
                  <Text size="sm" c="dimmed" style={{ cursor: 'help', textDecoration: 'underline dotted' }}>
                    Tracking Error (1Y)
                  </Text>
                </Tooltip>
                <Text size="sm" fw={600}>
                  {(instrument.tracking_error_bps / 100).toFixed(2)}%
                </Text>
              </Group>
            )}
          </Stack>
        </SimpleGrid>
      </Card>
    </Stack>
  );
}
