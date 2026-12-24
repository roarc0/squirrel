import { useState } from 'react';
import { Box, Button, Group, NativeSelect, SegmentedControl, Select, SimpleGrid, Stack, Text } from '@mantine/core';
import { IconChevronDown, IconChevronUp } from '@tabler/icons-react';
import type { Snapshot } from '../../api';
import { SnapshotChart, SnapshotPlot } from '../../components/SnapshotChart';
import { getHideBalancesState, money } from '../../utils/format';
import { allocationHistory, historyPoint, positionChanges } from './history';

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
      <SnapshotPlot title="Investment history" rows={rows} lines={lines} percentage={weight} height={158} />
      {points.some(p => p && p.invested === undefined) && !weight && (
        <Text size="xs" c="orange">Missing cost basis. Invested capital and gain are unavailable on affected dates.</Text>
      )}
      {isin && points.some(p => !p || (weight && p.weight === undefined)) && (
        <Text size="xs" c="dimmed">Gaps indicate missing position details or an unavailable weight.</Text>
      )}
      {rows.some(r => r.aggregate_only) && <Text size="xs" c="dimmed">Some dates have totals only.</Text>}
      {rows.length > 1 && <Comparison key={rows[0].observed_on} rows={rows} isin={isin} />}
    </Stack>
  );
}

const measures = { value: 'Market value', invested: 'Invested', gain: 'Unrealized gain / loss' } as const;

function Comparison({ rows, isin }: { rows: Snapshot[]; isin?: string }) {
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const dates = rows.map(r => r.observed_on);
  const after = rows.find((r, i) => i > 0 && r.observed_on === end) ?? rows.at(-1)!;
  const before = rows.find(r => r.observed_on === start && start < after.observed_on) ?? rows[rows.indexOf(after) - 1];
  const a = historyPoint(before, isin);
  const b = historyPoint(after, isin);
  const fmt = (n?: number) => n === undefined ? '—' : money(n, after.currency);
  const delta = (n?: number) => n !== undefined && n > 0 && !getHideBalancesState() ? '+' + fmt(n) : fmt(n);
  const changes = open && !isin ? positionChanges(before, after) : undefined;
  return (
    <Stack gap="xs" style={{ fontVariantNumeric: 'tabular-nums' }}>
      <Button variant="light" color="gray" size="xs" fullWidth aria-expanded={open}
        rightSection={open ? <IconChevronUp size={14} /> : <IconChevronDown size={14} />}
        onClick={() => setOpen(v => !v)}>
        Compare snapshots{a && b ? ` · ${delta(b.value - a.value)}` : ''}
      </Button>
      {!open && <Text size="xs" ta="center" c="dimmed">Value change · {before.observed_on} → {after.observed_on}</Text>}
      {open && <>
        <SimpleGrid cols={2} spacing="xs">
          <NativeSelect size="xs" label="From" value={before.observed_on} data={dates.filter(d => d < after.observed_on)}
            onChange={e => setStart(e.currentTarget.value)} />
          <NativeSelect size="xs" label="To" value={after.observed_on} data={dates.slice(1)}
            onChange={e => setEnd(e.currentTarget.value)} />
        </SimpleGrid>
        {(Object.keys(measures) as (keyof typeof measures)[]).map(key => {
          const from = a?.[key], to = b?.[key];
          return <Box key={key}>
            <Group justify="space-between" gap={4}>
              <Text size="xs" fw={600}>{measures[key]}</Text>
              <Text size="sm" fw={650}>{delta(from !== undefined && to !== undefined ? to - from : undefined)}</Text>
            </Group>
            <Text size="xs" c="dimmed">{fmt(from)} → {fmt(to)}</Text>
          </Box>;
        })}
        {!isin && (!changes ? <Text size="xs" c="dimmed">Only totals are available for this comparison.</Text> :
          changes.length ? <Stack gap={4}>
            <Text size="xs" fw={700}>Largest changes in value</Text>
            {changes.slice(0, 5).map(change => (
              <Group key={change.isin} justify="space-between" gap="xs" wrap="nowrap">
                <Box style={{ minWidth: 0 }}>
                  <Text size="xs" lineClamp={2}>{change.name}</Text>
                  <Text size="xs" c="dimmed">{change.isin}{change.status && ` · ${change.status}`}</Text>
                </Box>
                <Text size="xs" fw={600}>{delta(change.delta)}</Text>
              </Group>
            ))}
          </Stack> : <Text size="xs" c="dimmed">No changes in position values.</Text>)}
        <Text size="xs" c="dimmed">Changes can include purchases, sales and corrections. They don’t measure investment returns.</Text>
      </>}
    </Stack>
  );
}
