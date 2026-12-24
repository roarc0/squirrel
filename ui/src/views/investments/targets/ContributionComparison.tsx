import { useMemo, useState } from 'react';
import { Box, Checkbox, Group, NativeSelect, NumberInput, SimpleGrid, Stack, Table, Text } from '@mantine/core';
import type { Holding } from '../../../api';
import { SeriesPlot } from '../../../components/SnapshotChart';
import type { AllocationTarget } from '../../../pb/v1/holding_pb.js';
import { bps, money, percent } from '../../../utils/format';
import type { accountPlan } from '../pac';
import { compareContributions, type Draft } from './targets';

const labels = Array.from({length:13}, (_,i) => i ? 'Month ' + i : 'Today');

export function ContributionComparison({ currency, holdings, targets, draft, pac }: {
  currency: string; holdings: Holding[]; targets: AllocationTarget[]; draft: Draft; pac: ReturnType<typeof accountPlan>;
}) {
  const [picked, setPicked] = useState('');
  const [month, setMonth] = useState(12);
  const [skip, setSkip] = useState(false);
  const [band, setBand] = useState<number | string>(1);
  const paths = useMemo(() => compareContributions(holdings, targets, draft, pac, skip), [holdings, targets, draft, pac, skip]);
  if (!paths) return <Text size="sm">Complete the targets and assign a monthly PAC to compare both paths.</Text>;

  const positions = [...holdings].sort((a,b) => a.id - b.id);
  const index = Math.max(0, positions.findIndex(h => String(h.id) === picked));
  const rows = paths.map(p => p[index]);
  const fmt = (n: number) => money(n, currency);
  const within = (path: 'saved' | 'gaps') => {
    const first = paths.findIndex(group => group.every(r => r[path] !== undefined && Math.abs(r[path] - r.weight) <= bps(band)));
    return first < 0 ? 'Outside through month 12' : labels[first];
  };
  return <Stack gap="sm" pt="xs">
    <Text size="sm">Both paths invest {fmt(pac.allocated)} per month from the saved plan. {pac.remaining ? fmt(pac.remaining) + ' stays unassigned. ' : ''}
      The second path recalculates the split each month using the targets above. Fixed prices, no sales or fees. This preview makes no changes.</Text>
    <Group align="end" gap="sm">
      <NativeSelect size="xs" label="Position weight" style={{minWidth:0, flex:'1 1 190px'}}
        value={String(positions[index].id)} onChange={e => setPicked(e.currentTarget.value)}
        data={positions.map(h => ({value:String(h.id),label:h.instrument_name || h.instrument_isin || String(h.id)}))} />
      <NumberInput size="xs" label="Tolerance (pp)" w={106} min={0} max={100} decimalScale={2} value={band} onChange={setBand} />
      <Checkbox mb={4} size="xs" label="Skip next month" checked={skip} onChange={e => setSkip(e.currentTarget.checked)} />
    </Group>
    <SeriesPlot title="Projected position weight" labels={labels} currency={currency} caption="Projection" percentage
      height={180} onInspect={setMonth} selected={month} lines={[
        {label:'Saved PAC',color:'blue',values:rows.map(r => r.saved === undefined ? undefined : r.saved / 100)},
        {label:'Target gaps',color:'teal',values:rows.map(r => r.gaps === undefined ? undefined : r.gaps / 100)},
        {label:'Target',color:'orange',values:rows.map(r => r.weight / 100),dashed:true},
      ]} />
    <Text size="sm" fw={600} aria-live="polite">{labels[month]} · {month && !(skip && month === 1)
      ? 'Saved PAC adds ' + fmt(rows[month].savedBuy) + ' · Target gaps add ' + fmt(rows[month].gapBuy)
      : 'No contribution'}</Text>
    {band !== '' && Number(band) >= 0 && Number(band) <= 100 && <Box>
      <Text size="xs" c="dimmed">First time all positions are within {band} percentage points of target</Text>
      <SimpleGrid cols={2} spacing="xs" mt={4}>
        <Text size="sm">Saved PAC · {within('saved')}</Text>
        <Text size="sm">Target gaps · {within('gaps')}</Text>
      </SimpleGrid>
    </Box>}
    <Box component="details" fz="sm">
      <summary style={{cursor:'pointer'}}>Monthly weights and contributions</summary>
      <Table fz="xs" mt={6} horizontalSpacing={4}>
        <Table.Thead><Table.Tr><Table.Th>Month</Table.Th><Table.Th>Saved PAC</Table.Th><Table.Th>Target gaps</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>{rows.map((r,i) => <Table.Tr key={i}>
          <Table.Td>{i || 'Today'}</Table.Td>
          <Table.Td>{percent(r.saved)} · {fmt(r.savedBuy)}</Table.Td>
          <Table.Td>{percent(r.gaps)} · {fmt(r.gapBuy)}</Table.Td>
        </Table.Tr>)}</Table.Tbody>
      </Table>
    </Box>
  </Stack>;
}
