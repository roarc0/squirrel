import { Badge, Checkbox, Group, Paper, Text, TextInput } from '@mantine/core';
import { money } from '../../../utils/format';
import { labels } from '../performance/performance';
import { MovementConflict } from './MovementConflict';
import type { PositionDraft } from './review';
import type { PreviewRow, Resolution } from './statement';

export function StatementPreview({rows, missing, currency, additions, onAdd, onChoose}: {
  rows: PreviewRow[]; missing: PositionDraft[]; currency: string; additions: Map<string,string>;
  onAdd: (key:string, amount?:string) => void; onChoose: (key:string, choice:Resolution) => void;
}) {
  const fmt = (n:number) => money(n, currency);
  return <>
    {missing.length > 0 && <Paper withBorder p="xs" component="details">
      <Text component="summary" size="sm" c="orange" style={{cursor:'pointer'}}>
        {missing.length} missing from statement · Kept in total
      </Text>
      {missing.map(p => <Group key={p.instrumentId} justify="space-between" gap={4} mt={6}>
        <Text size="xs">{p.name} · {p.isin}</Text>
        <Text size="xs">{fmt(p.original!.value_minor)}</Text>
      </Group>)}
      <Text size="xs" c="dimmed" mt={4}>This paste leaves these values and check dates unchanged.</Text>
    </Paper>}
    {rows.map((r,i) => {
      const large = Math.abs(r.change ?? 0) >= 50;
      const status = r.error ?? r.skip ?? (r.conflict ? 'Revised daily total' : r.kind ? 'New movement' :
        r.candidate ? 'Add position' : r.previous === r.cents ? 'Confirm' : large ? 'Check change' : 'Update');
      return <Paper key={i} p="xs" withBorder>
        <Group justify="space-between" gap={4}>
          <Text size="sm" fw={600}>{i+1} · {r.name}</Text>
          <Text size="xs" fw={600} c={r.candidate || (large && !r.error) ? 'orange' : r.error ? 'red' : r.skip ? 'dimmed' : 'teal'}>{status}</Text>
        </Group>
        <Text size="xs" c="dimmed">{[r.key,r.date,r.kind && labels[r.kind],r.error && !r.conflict && r.value,r.gain && 'Gain / loss ' + r.gain].filter(Boolean).join(' · ')}</Text>
        {r.candidate && <>
          <Checkbox mt={6} size="xs" checked={additions.has(r.key)} label={'Add ' + r.name + ' to this account'}
            onChange={e => onAdd(r.key, e.currentTarget.checked ? '' : undefined)} />
          {additions.has(r.key) && !r.gain && <TextInput size="xs" inputMode="decimal" label={'Invested capital for ' + r.name}
            value={additions.get(r.key)} onChange={e => onAdd(r.key, e.currentTarget.value)} />}
        </>}
        {r.conflict ? <MovementConflict conflict={r.conflict} incoming={r.cents!} currency={currency} row={i+1}
          onChoose={choice => onChoose(r.conflict!.key,choice)} />
          : !r.error && <Group gap={6} mt={4}>
            <Text size="sm">{r.previous !== undefined && fmt(r.previous) + ' → '}{fmt(r.cents!)}
              {r.basis !== undefined && ' · Invested ' + fmt(r.basis)}</Text>
            {r.change !== undefined && r.change !== 0 && <Badge variant="light" color={large ? 'orange' : 'gray'} size="sm">
              {r.change > 0 ? '+' : ''}{r.change.toFixed(1)}%
            </Badge>}
          </Group>}
      </Paper>;
    })}
  </>;
}
