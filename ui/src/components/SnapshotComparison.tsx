import { useState, type ReactNode } from 'react';
import { Anchor, Box, Button, Group, NativeSelect, SimpleGrid, Stack, Text } from '@mantine/core';
import { IconChevronDown, IconChevronUp } from '@tabler/icons-react';
import type { Snapshot } from '../api';
import { getHideBalancesState, money } from '../utils/format';
import { historyPoint, positionChanges } from '../utils/snapshot';
import type { ChartZoom } from './LineChart';

const measures = { total:'Net worth', cash:'Cash', value:'Market value', invested:'Invested', gain:'Unrealized gain / loss' } as const;

export function SnapshotComparison({ rows, isin, wealth, children }: {
  rows: Snapshot[]; isin?: string; wealth:boolean; children:(control?:ChartZoom)=>ReactNode;
}) {
  const [selection, setSelection] = useState<'default' | [string, string]>();
  if (rows.length < 2) return children();
  const dates = rows.map(r => r.observed_on);
  const last = dates.length - 1;
  const first = Array.isArray(selection) ? dates.indexOf(selection[0]) : -1;
  const final = Array.isArray(selection) ? dates.indexOf(selection[1]) : -1;
  const range: ChartZoom['range'] = first >= 0 && final > first ? [first, final] : undefined;
  const open = selection === 'default' || !!range;
  const change: ChartZoom['change'] = next => setSelection(next && [dates[next[0]], dates[next[1]]]);
  const [start, end] = range ?? [wealth ? 0 : last - 1, last];
  const before = rows[start], after = rows[end];
  const amounts = (row:Snapshot) => ({...historyPoint(row,isin), total:row.total_minor, cash:row.cash_minor});
  const a = amounts(before), b = amounts(after);
  const key = wealth ? 'total' : 'value';
  const difference = a[key] !== undefined && b[key] !== undefined ? b[key] - a[key] : undefined;
  const fmt = (n?: number) => n === undefined ? '—' : money(n, after.currency);
  const delta = (n?: number) => n !== undefined && n > 0 && !getHideBalancesState() ? '+' + fmt(n) : fmt(n);
  const changes = open && !isin ? positionChanges(before, after) : undefined;
  return (
    <>
    {children({range,change})}
    <Stack gap="xs" style={{ fontVariantNumeric: 'tabular-nums' }}>
      <Button variant="light" color="gray" size="xs" fullWidth aria-expanded={open}
        rightSection={open ? <IconChevronUp size={14} /> : <IconChevronDown size={14} />}
        onClick={() => setSelection(open ? undefined : 'default')}>
        Compare snapshots{difference !== undefined ? ` · ${delta(difference)}` : ''}
      </Button>
      {!open && <Text size="xs" ta="center" c="dimmed">{wealth ? 'Net worth' : 'Value'} change · {before.observed_on} → {after.observed_on}</Text>}
      {open && <>
        <SimpleGrid cols={2} spacing="xs">
          <NativeSelect size="xs" label="From" value={before.observed_on} data={dates.slice(0, end)}
            onChange={e => setSelection([e.currentTarget.value, after.observed_on])} />
          <NativeSelect size="xs" label="To" value={after.observed_on} data={dates.slice(1)}
            onChange={e => {
              const next = e.currentTarget.value;
              setSelection([before.observed_on < next ? before.observed_on : dates[dates.indexOf(next) - 1], next]);
            }} />
        </SimpleGrid>
        {(Object.keys(measures) as (keyof typeof measures)[]).filter(key => wealth || (key !== 'cash' && key !== 'total')).map(key => {
          const from = a[key], to = b[key];
          return <Group key={key} gap="xs" wrap="nowrap" align="baseline">
            <Group gap={4} justify="space-between" flex={1}>
              <Text size="xs" fw={600}>{measures[key]}</Text>
              <Text size="xs" c="dimmed">{fmt(from)} → {fmt(to)}</Text>
            </Group>
            <Text size="sm" fw={650} ta="right" miw="22%">{delta(from !== undefined && to !== undefined ? to - from : undefined)}</Text>
          </Group>;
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
        <Text size="xs" c="dimmed">Changes include any deposits, withdrawals, trades and corrections. See <Anchor size="xs" href="/investments/performance">Performance</Anchor> for returns based on reviewed account activity.</Text>
      </>}
    </Stack>
    </>
  );
}
