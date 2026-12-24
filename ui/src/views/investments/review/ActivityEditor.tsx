import { ActionIcon, Box, Button, Group, NativeSelect, Stack, Text, TextInput, NumberInput } from '@mantine/core';
import { IconX } from '@tabler/icons-react';
import { localDateISO, money } from '../../../utils/format';
import { labels } from '../performance/performance';
import { movementLabel, type ActivityDraft } from './activity';
import type { previewPosition } from './review';

const kinds = Object.entries(labels).filter(([kind]) => kind !== 'valuation').map(([value,label]) => ({value,label}));

export function ActivityEditor({ position, currency, label, date, onChange, onLoad }: {
  position: ReturnType<typeof previewPosition>; currency: string; label: string; date: string;
  onChange: (rows?: ActivityDraft[]) => void; onLoad: () => void;
}) {
  const { draft, activity, value } = position;
  const rows = draft.activity;
  const fmt = (n: number) => money(n, currency);
  if (!rows) return <Button size="compact-xs" variant="subtle" style={{alignSelf:'start'}}
    aria-label={'Activity for ' + label} onClick={() => { onChange([]); onLoad(); }}>+ Activity or closing value</Button>;
  const patch = (i: number, change: Partial<ActivityDraft>) => onChange(rows.map((r,j) => i === j ? {...r,...change} : r));
  const add = (kind: string) => onChange([...rows, {kind, observedOn: date, amount:''}]);
  const previous = activity?.previous;
  return <Stack gap="xs" p="xs" style={{background:'var(--mantine-color-default-hover)', borderRadius:'var(--mantine-radius-sm)'}}>
    <Group justify="space-between" gap={4}>
      <Text size="xs" fw={650}>Performance activity · {currency}</Text>
      {!rows.length && <Button size="compact-xs" color="gray" variant="subtle" onClick={() => onChange()}>Hide</Button>}
    </Group>
    {activity && <>
      {previous && <Text size="xs">Prior close · {previous.observedOn} · {fmt(Number(previous.amountMinor))}</Text>}
      <Text size="xs" c="dimmed">Use daily statement totals. Edit cash and invested capital separately. Skip reinvested dividends and costs already included.</Text>
      {rows.map((row,i) => {
        const id = (i + 1) + ' for ' + label;
        const closing = row.kind === 'valuation';
        const discard = <ActionIcon size="sm" variant="subtle" color="red" aria-label={'Discard activity ' + id}
          onClick={() => onChange(rows.filter((_,j) => j !== i))}><IconX size={15} /></ActionIcon>;
        if (row.correction) return <Group key={i} justify="space-between" gap={4}>
          <Box>
            <Text size="xs">{row.observedOn} · {labels[row.kind]}</Text>
            <Text size="sm" fw={600}>{movementLabel(activity.rows[i].cents, currency, row.correction)}</Text>
            {activity.rows[i].error && <Text size="xs" c="red">{activity.rows[i].error}</Text>}
          </Box>
          {discard}
        </Group>;
        return <Box key={i}>
          <div className="review-activity">
            {closing ? <Text size="xs" fw={600}>Closing value</Text> :
              <NativeSelect size="xs" aria-label={'Activity type ' + id} value={row.kind} data={kinds}
                onChange={e => patch(i, {kind:e.currentTarget.value})} />}
            <TextInput type="date" size="xs" aria-label={'Activity date ' + id} max={localDateISO()} value={row.observedOn}
              onChange={e => patch(i, {observedOn:e.currentTarget.value})} />
            {closing ? <Text size="sm" fw={600}>{draft.value === '' && !draft.action ? '—' : fmt(value)}</Text> :
              <NumberInput size="xs" aria-label={'Activity amount ' + id} placeholder="Amount" hideControls
                min={0} decimalScale={2} allowNegative={false} value={row.amount} onChange={amount => patch(i, {amount})} />}
            {discard}
          </div>
          {activity.rows[i].error && <Text size="xs" c="red">{activity.rows[i].error}</Text>}
        </Box>;
      })}
      <Group gap="xs">
        <Button size="compact-xs" variant="light" onClick={() => add(draft.action === 'close' ? 'withdrawal' : 'contribution')}>Add movement</Button>
        {!rows.some(r => r.kind === 'valuation') && <Button size="compact-xs" variant="default" onClick={() => add('valuation')}>Record closing value</Button>}
      </Group>
      {activity.period && <Text size="xs">From {activity.period.start} through {activity.period.end} · Net purchases {fmt(activity.period.net)} · Dividends {fmt(activity.period.dividends)} · Fees {fmt(activity.period.fees)}</Text>}
      {activity.period && rows.some(r => r.kind !== 'valuation' &&
        (r.observedOn <= activity.period!.start || r.observedOn > activity.period!.end)) &&
        <Text size="xs" c="orange">Movements outside this period will be saved separately from the result shown here.</Text>}
    </>}
    {!activity && <Text size="xs">Waiting for the account’s activity…</Text>}
  </Stack>;
}
