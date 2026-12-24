import { ActionIcon, Box, Group, Stack, Text } from '@mantine/core';
import { IconX } from '@tabler/icons-react';
import { percent } from '../../../utils/format';
import type { Dimension, Fund } from './analysis';
import { researchChanges, type BeforeRefresh } from './changes';

export function RefreshChanges({ before, funds, dimension, projected, format, onDismiss }: {
  before: BeforeRefresh | 'changed'; funds: Fund[]; dimension: Dimension; projected: boolean;
  format: (amount: number) => string; onDismiss: () => void;
}) {
  const change = before === 'changed' ? undefined : researchChanges(funds, before.profiles, before.refreshed, dimension, projected);
  if (change && !change.reports.length) return null;
  const delta = Math.round(change?.delta ?? 0);
  const heading = { holdings: 'Securities', countries: 'Countries', sectors: 'Sectors' }[dimension];
  const summary = delta ? format(Math.abs(delta)) + (delta > 0 ? ' more identified' : ' less identified')
    : change?.reports.some(r => r.rows.length) ? 'Weights changed · Same identified total' : 'Weights unchanged';
  return <Group mt="sm" p="xs" align="start" gap="xs" role="region" aria-label="Profile comparison"
    bg="var(--mantine-color-default-hover)" style={{ borderRadius: 'var(--mantine-radius-md)' }}>
    {change ? <Box component="details" flex={1} fz="sm">
      <summary style={{ cursor: 'pointer', fontWeight: 600 }}>After refresh · {summary}</summary>
      <Text size="xs" c="dimmed" mt={4}>{heading} · Both reports use the same {projected ? 'projected' : 'current'} values. A dash means no identified weight.</Text>
      {change.reports.map(r => <Stack key={r.fund.id} gap={4} mt="xs" pt="xs" style={{ borderTop: '1px solid var(--mantine-color-default-border)' }}>
        <Text fw={600} size="sm">{r.fund.name} · {r.fund.isin}</Text>
        <Text size="xs" c="dimmed">Report dates · {r.beforeDate || 'Unknown'} → {r.afterDate || 'Unknown'}</Text>
        <Text size="sm">Identified · {format(r.before)} → {format(r.after)}</Text>
        {r.rows.length ? r.rows.map(row => <Group key={row.key} justify="space-between" gap={4}>
          <Text size="xs">{row.name}{dimension === 'holdings' && ' · ' + row.key}</Text>
          <Box ta="right">
            <Text size="xs">{percent(row.before)} → {percent(row.after)}</Text>
            <Text size="xs" c="dimmed">{row.before === undefined ? '—' : format(r.value * row.before / 10000)} → {row.after === undefined ? '—' : format(r.value * row.after / 10000)}</Text>
          </Box>
        </Group>) : <Text size="xs" c="dimmed">No change in identified weights.</Text>}
      </Stack>)}
    </Box> : <Text flex={1} size="sm" role="status">Portfolio changed during refresh. Comparison discarded.</Text>}
    <ActionIcon size="sm" variant="subtle" color="gray" aria-label="Dismiss profile comparison" onClick={onDismiss}><IconX size={15} /></ActionIcon>
  </Group>;
}
