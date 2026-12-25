import { useState } from 'react';
import { Group, SegmentedControl, Select, Stack, Text } from '@mantine/core';
import type { Snapshot } from '../../api';
import { SnapshotChart, SnapshotPlot } from '../../components/SnapshotChart';
import { historyPoint } from '../../utils/snapshot';
import { allocationHistory } from './history';

export function InvestmentHistory({ snapshots }: { snapshots: Snapshot[] }) {
  return (
    <SnapshotChart snapshots={snapshots}>
      {(rows, history) => <HistoryDetails key={rows[0].currency} rows={rows} history={history} />}
    </SnapshotChart>
  );
}

function HistoryDetails({ rows, history }: { rows: Snapshot[]; history: Snapshot[] }) {
  const [mode, setMode] = useState('value');
  const [chosen, setChosen] = useState<string | null>(null);
  const names = new Map<string, string>();
  for (const row of history) {
    for (const p of row.positions ?? []) names.set(p.isin, p.name || p.isin);
  }
  const isin = chosen && names.has(chosen) ? chosen : undefined;
  const points = rows.map(row => historyPoint(row, isin));
  const weight = mode === 'weight';
  const lines = weight && !isin ? allocationHistory(rows) : weight ? [
    { label: 'Portfolio weight', color: 'violet', values: points.map(p => p?.weight) },
  ] : mode === 'gain' ? [
    { label: 'Unrealized gain / loss', color: 'teal', values: points.map(p => p?.gain) },
  ] : [
    { label: 'Investment value', color: 'blue', values: points.map(p => p?.value) },
    { label: 'Invested', color: 'orange', values: points.map(p => p?.invested), dashed: true },
  ];
  return (
    <Stack gap="xs">
      <Group gap="xs">
        <SegmentedControl size="xs" value={mode} onChange={setMode}
          data={[{ label: 'Value', value: 'value' }, { label: 'Gain / loss', value: 'gain' },
            ...(names.size ? [{ label: 'Weight', value: 'weight' }] : [])]} />
        {names.size > 0 && <Select size="xs" style={{ flex: '1 1 152px', minWidth: 0 }} aria-label="History instrument"
          placeholder="All investments" searchable clearable value={isin ?? null}
          data={[...names].map(([value, name]) => ({ value, label: `${name} · ${value}` }))}
          onChange={setChosen} />}
      </Group>
      {weight && !isin && <Text size="xs" c="dimmed">
        Weights of the largest holdings at the last detailed date. Select a fund to track it individually.
      </Text>}
      <SnapshotPlot title="Investment history" rows={rows} lines={lines} compare="investments" isin={isin} percentage={weight} height={158} />
      {points.some(p => p && p.invested === undefined) && !weight && (
        <Text size="xs" c="orange">Missing cost basis. Invested capital and gain are unavailable on affected dates.</Text>
      )}
      {isin && points.some(p => !p || (weight && p.weight === undefined)) && (
        <Text size="xs" c="dimmed">Gaps indicate missing position details or an unavailable weight.</Text>
      )}
      {rows.some(r => r.aggregate_only) && <Text size="xs" c="dimmed">Some dates have totals only.</Text>}
    </Stack>
  );
}
