import { useState } from 'react';
import { Anchor, Button, Group, Modal, SimpleGrid, Stack, Text } from '@mantine/core';
import { ResourceLink } from '../../../components/resources/Resources';
import { money } from '../../../utils/format';
import { breakdown, labels, type Entry, type Result } from './performance';

export function Statement({ period: p, currency, names, reviewed }: {
  period: Result; currency: string; names: Map<string, string>; reviewed: boolean;
}) {
  const [detail, setDetail] = useState<{ label: string; entries: Entry[] }>();
  const [expanded, setExpanded] = useState(false);
  const steps = breakdown(p);
  const valuations = [...p.opening, ...p.closing];
  const transfers = p.movements.filter(e => e.kind === 'contribution' || e.kind === 'withdrawal');
  const all = [...valuations, ...p.movements];
  const amount = (label: string, value: number, entries: Entry[]) => (
    <Anchor component="button" type="button" inherit underline="always" aria-label={label + ' · Show entries'}
      onClick={() => setDetail({ label, entries })}>{money(value, currency)}</Anchor>
  );
  return <Stack gap="xs">
    {reviewed && <Group gap="xs">
      <Text fw={700} size="xl">Net investment {p.gain < 0 ? 'loss' : 'gain'} {amount('Net investment result', p.gain, all)}</Text>
      <ResourceLink topic="gain-and-cash-flows" label="Explain net gain" />
    </Group>}
    <Text size="sm">
      Investments went from {amount('Opening value', p.initial, p.opening)} to {amount('Closing value', p.final, p.closing)}.
      {' '}Value change {amount('Value change', p.change, valuations)}.
      {' '}Net {p.net < 0 ? 'withdrawals' : 'contributions'} {amount('Net invested flow', Math.abs(p.net), transfers)}.
      {reviewed && <> After removing those flows, the change was {amount('Change after flows', p.afterFlows, [...valuations, ...transfers])}.</>}
    </Text>
    <SimpleGrid cols={{base:2,sm:4}} spacing="xs">
      {steps.slice(2).map(s => <div key={s.label}>
        <Text size="xs" c="dimmed">{s.label}</Text>
        <Text fw={600} size="sm">{amount(s.label, Math.abs(s.amount), s.entries)}</Text>
      </div>)}
    </SimpleGrid>
    {reviewed && <>
      <Button size="xs" variant="light" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? 'Hide calculation' : 'Show calculation'}
      </Button>
      {expanded && <Stack gap={6}>
        <SimpleGrid cols={3} spacing={4}>
          <Text size="xs" c="dimmed">Calculation</Text>
          <Text size="xs" ta="right" c="dimmed">Adjustment</Text>
          <Text size="xs" ta="right" c="dimmed">Running total</Text>
        </SimpleGrid>
        {steps.map((s, i) => <SimpleGrid key={s.label} cols={3} spacing={4}>
          <Text size="sm">{s.label}</Text>
          <Text size="sm" ta="right">{amount(s.label + ' adjustment', s.amount, s.entries)}</Text>
          <Text size="sm" ta="right" fw={600}>{amount('Total after ' + s.label, s.total, steps.slice(0, i+1).flatMap(step => step.entries))}</Text>
        </SimpleGrid>)}
        <Text size="xs" c="dimmed">Subtract purchases and add back sales to remove cash flows. Add dividends paid out and subtract fees paid separately.</Text>
      </Stack>}
    </>}
    <Modal opened={!!detail} onClose={() => setDetail(undefined)} title={detail?.label}>
      <Stack gap="xs">
        {detail?.entries.length === 0 && <Text size="sm">No entries recorded in this period.</Text>}
        {detail?.entries.slice().sort((a,b) => a.observedOn.localeCompare(b.observedOn)).map(e =>
          <Group key={[e.isin,e.observedOn,e.kind].join('/')} justify="space-between">
            <div>
              <Text size="sm" fw={600}>{names.get(e.isin)}</Text>
              <Text size="xs" c="dimmed">{e.observedOn} · {labels[e.kind]}</Text>
            </div>
            <Text size="sm">{money(Number(e.amountMinor), currency)}</Text>
          </Group>)}
      </Stack>
    </Modal>
  </Stack>;
}
