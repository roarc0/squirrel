import { Box, Button, Group, Stack, Text } from '@mantine/core';
import type { Instrument, Snapshot } from '../../api';
import { SnapshotPlot } from '../../components/SnapshotChart';
import { label, percent, relativeDate } from '../../utils/format';
import { positionHistory } from './history';

export function PositionDetails({ instrument, isin, snapshots, currency, openDetail }: {
  instrument?: Instrument;
  isin: string;
  snapshots: Snapshot[];
  currency: string;
  openDetail: (isin: string) => void;
}) {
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
    <Group gap="md" align="start" p="xs" style={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}>
      <Stack gap={6} style={{ flex: '1 1 190px' }}>
        <Text fw={650} size="sm">{instrument?.index_name || instrument?.investment_focus || isin}</Text>
        {!!facts.length && <Text size="xs">{facts.join(' · ')}</Text>}
        {!known && <Text size="xs" c="dimmed">Full instrument details unavailable.</Text>}
        {instrument?.refreshed_at && <Text size="xs" c="dimmed" title={instrument.refreshed_at}>
          Catalog refreshed {relativeDate(instrument.refreshed_at)}
        </Text>}
        <Button size="xs" variant="light" style={{ alignSelf: 'start' }} onClick={() => openDetail(isin)}>Open instrument</Button>
      </Stack>
      <Box style={{ flex: '2 1 320px', minWidth: 0 }}>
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
    </Group>
  );
}
