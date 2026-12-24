import { useEffect, useState } from 'react';
import { Anchor, Box, Button, Group, SegmentedControl, Stack, Text } from '@mantine/core';
import { summaryClient, type Account, type Instrument, type Snapshot } from '../../api';
import type { FundComposition } from '../../pb/v1/summary_pb.js';
import { coverageReason, reportDate, unidentifiedBps, weights, type Dimension } from './analysis/analysis';
import { CoverageNote } from './analysis/ExposureCoverage';
import { SnapshotPlot } from '../../components/SnapshotChart';
import { label, money, percent, relativeDate } from '../../utils/format';
import { positionHistory } from './history';

export function PositionDetails({ instrument, isin, valueMinor, snapshots, account, openDetail }: {
  valueMinor: number;
  instrument?: Instrument;
  isin: string;
  snapshots: Snapshot[];
  account: Account;
  openDetail: (isin: string) => void;
}) {
  const { currency } = account;
  const { rows, points } = positionHistory(snapshots, currency, isin);
  const known = instrument?.data_status === 'enriched';
  const facts = instrument ? [
    instrument.provider, instrument.domicile, instrument.fund_currency,
    known && instrument.distribution && label(instrument.distribution),
    known && instrument.replication && label(instrument.replication),
    known && 'TER ' + percent(instrument.ter_bps),
    instrument.fund_size_million > 0 && '€' + instrument.fund_size_million.toLocaleString() + 'm fund size',
  ].filter(Boolean) : [];
  return (
    <div className="investment-position-details">
      <Stack gap={6} align="start">
        <Text fw={650} size="sm">{instrument?.index_name || instrument?.investment_focus || isin}</Text>
        {!!facts.length && <Text size="xs">{facts.join(' · ')}</Text>}
        {!known && <Text size="xs" c="dimmed">Full instrument details unavailable.</Text>}
        {instrument?.refreshed_at && <Text size="xs" c="dimmed" title={instrument.refreshed_at}>
          Catalog refreshed {relativeDate(instrument.refreshed_at)}
        </Text>}
        <Button size="xs" variant="light" onClick={() => openDetail(isin)}>Open instrument</Button>
        <Group gap="xs">
          <Anchor size="xs" href={`/investments/performance?accounts=${account.id}&isin=${encodeURIComponent(isin)}`}>Performance</Anchor>
          <Anchor size="xs" href={`/investments/targets?accounts=${account.id}`}>Targets</Anchor>
        </Group>
      </Stack>
      <Box>
        <Text size="xs" fw={600} mb={4}>Position history · All {currency} accounts · Saved snapshots</Text>
        {points.some(p => p) ? <>
          <SnapshotPlot title="Position history" rows={rows} height={148} lines={[
            { label: 'Value', color: 'blue', values: points.map(p => p?.value) },
            { label: 'Invested', color: 'orange', values: points.map(p => p?.invested), dashed: true },
          ]} />
          {points.some(p => p?.invested === undefined) && <Text size="xs" c="dimmed">
            Gaps indicate missing position details or cost basis.
          </Text>}
        </> : <Text size="xs" c="dimmed">No snapshots with this position yet.</Text>}
      </Box>
      {instrument?.instrument_type === 'etf' && <FundExposure key={instrument.id + '/' + instrument.refreshed_at}
        instrument={instrument} currency={currency} valueMinor={valueMinor} />}
    </div>
  );
}

// Mounted only while the ETF is expanded. Opening the panel reads stored
// composition data, never fetches a quote or initiates a provider refresh.
function FundExposure({ instrument, currency, valueMinor }: { instrument: Instrument; currency: string; valueMinor: number }) {
  const instrumentId = instrument.id;
  const [dimension, setDimension] = useState<Dimension>('holdings');
  const [profile, setProfile] = useState<FundComposition | null>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    summaryClient.listFundCompositions({}, { signal }).then(({ funds }) => {
      if (!signal.aborted) setProfile(funds.find(f => Number(f.instrumentId) === instrumentId) ?? null);
    }).catch(() => { if (!signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [instrumentId]);

  if (failed) return <Text size="xs" c="orange">Could not load fund weights. Reopen this position to retry.</Text>;
  if (profile === undefined) return <Text size="xs" c="dimmed">Loading fund weights…</Text>;
  const date = reportDate(profile ?? undefined, dimension);
  const table = weights(profile ?? undefined, dimension);
  const missing = unidentifiedBps(table);
  const ranked = [...table].sort(([, a], [, b]) => b.bps - a.bps);
  return (
    <Stack gap={6}>
      <Text size="xs" fw={600}>Fund weights{profile?.[dimension].length ? ' · ' + (date || 'Date unavailable') : ''}</Text>
      <SegmentedControl size="xs" value={dimension} onChange={value => setDimension(value as Dimension)} data={[
        { value: 'holdings', label: 'Holdings' }, { value: 'countries', label: 'Countries' }, { value: 'sectors', label: 'Sectors' },
      ]} />
      <CoverageNote bps={missing} amount={money(Math.round(valueMinor * missing / 10000), currency)}
        reason={coverageReason(profile ?? undefined, dimension, missing, instrument)} />
      {ranked.slice(0, 5).map(([key, row]) => (
        <Group key={key} gap="xs" justify="space-between" wrap="nowrap">
          {dimension === 'holdings' ? <Anchor size="xs" title={`View ${key} across all ${currency} accounts`}
            href={`/investments/analysis?currency=${encodeURIComponent(currency)}&isin=${key}`}>{row.name}</Anchor>
            : <Text size="xs">{row.name}</Text>}
          <Text size="xs" fw={600}>{percent(row.bps)}</Text>
        </Group>
      ))}
      {ranked.length > 5 && <Text size="xs" c="dimmed">Showing the five largest of {ranked.length} identified weights</Text>}
    </Stack>
  );
}
