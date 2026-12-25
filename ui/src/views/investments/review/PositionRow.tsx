import { useState } from 'react';
import { ActionIcon, Badge, Box, Button, Checkbox, Group, Menu, NumberInput, SimpleGrid, Stack, Text, Tooltip } from '@mantine/core';
import { IconDots, IconPlayerPause, IconTrash, IconX } from '@tabler/icons-react';
import type { Account } from '../../../api';
import { LastCheck } from '../../../components/LastCheck';
import { money, percent, relativeDate } from '../../../utils/format';
import { ActivityEditor } from './ActivityEditor';
import { expectedPAC } from './activity';
import { actionLabels, editReturn, existingPosition, validAmount, type PositionDraft, type previewPosition } from './review';

type Props = {
  monthly?: number;
  date: string;
  onLoad: () => void;
  account: Account;
  position: ReturnType<typeof previewPosition>;
  onChange: (draft: PositionDraft | null) => void;
};

export function PositionRow({compact, amount, ...props}: Props & {compact: boolean; amount?:'value'|'invested'}) {
  const [editing, setEditing] = useState(false);
  const {account, position, onChange} = props;
  const {draft, value, invested, changed, checking, invalid, activity} = position;
  const {original, name} = draft;
  if (amount && original && !draft.action && !draft.activity?.length && !draft.confirmed &&
    (amount === 'value' ? !draft.confirmInvested && draft.invested === original.invested_minor / 100
      : !draft.confirmValue && draft.value === original.value_minor / 100)) {
    const basis = amount === 'invested';
    const label = basis ? 'Cost basis' : 'Market value';
    const check = basis ? 'confirmInvested' : 'confirmValue';
    const at = basis ? original.invested_confirmed_at : original.value_confirmed_at;
    const saved = basis ? original.invested_minor : original.value_minor;
    return <Group justify="space-between" gap="xs">
      <Box style={{minWidth:0, flex:'1 1 155px'}}>
        <Text fw={600} size="sm">{name}</Text>
        <Text size="xs" c="dimmed">{draft.isin} · {at ? 'Checked ' + relativeDate(at) : 'Unchecked'}</Text>
        {!changed && !invalid && <Checkbox size="xs" mt={4} label={'Confirm unchanged ' + label.toLowerCase()}
          aria-label={`Confirm ${label.toLowerCase()} for ${name} in ${account.name}`}
          checked={!!draft[check]} onChange={e => onChange({...draft,[check]:e.currentTarget.checked})} />}
      </Box>
      <NumberInput label={label} aria-label={`${label} for ${name} in ${account.name}`} size="xs" w={136} hideControls
        description={'Was ' + money(saved,account.currency)} min={0} decimalScale={2} fixedDecimalScale
        disabled={draft[check]} value={draft[amount]} error={invalid && 'Enter an amount or zero'}
        onChange={value => onChange({...draft,[amount]:value,returnEdit:undefined})} />
    </Group>;
  }
  if (!compact || !original || draft.action) return <Editor {...props} />;

  const open = editing || invalid || !!activity?.invalid;
  const fmt = (n: number) => money(n, account.currency);
  const changeText = (prev:number, next:number) => prev === next ? fmt(prev) + ' unchanged' : fmt(prev) + ' → ' + fmt(next);
  return <Stack gap="xs">
    <Group justify="space-between" gap="xs" wrap="nowrap">
      <Box style={{minWidth:0,overflowWrap:'anywhere'}}>
        <Text fw={600} size="sm">{name}</Text>
        <Text size="xs" c="dimmed">{draft.isin}{!!activity?.entries.length && ' · ' + activity.entries.length + ' activity ' + (activity.entries.length === 1 ? 'entry' : 'entries')}</Text>
        {!invalid && (changed || checking) && <>
          {(original.value_minor !== value || draft.confirmed || draft.confirmValue) &&
            <Text size="sm">Value {changeText(original.value_minor, value)}</Text>}
          {(original.invested_minor !== invested || draft.confirmed || draft.confirmInvested) &&
            <Text size="sm">Invested {changeText(original.invested_minor, invested)}</Text>}
        </>}
      </Box>
      <Button variant="light" size="compact-xs" aria-expanded={open} aria-label={(open ? 'Done editing ' : 'Edit pending ') + name + ' in ' + account.name}
        disabled={invalid || !!activity?.invalid} onClick={() => setEditing(!open)}>{open ? 'Done' : 'Edit'}</Button>
    </Group>
    {open && <Editor {...props} />}
  </Stack>;
}

function Editor({account, position, monthly, date, onChange, onLoad}: Props) {
  const { draft, value, invested, pct, changed, invalid, invalidReturn } = position;
  const { original, action, name, confirmed } = draft;
  const label = `${name} in ${account.name}`;
  const fmt = (n: number) => money(n, account.currency);
  const patch = (fields: Partial<PositionDraft>) => onChange({ ...draft, ...fields });
  const estimate = monthly ? expectedPAC(monthly, original?.invested_confirmed_at) : undefined;
  const pnl = value - invested;
  const changes = [
    original && value !== original.value_minor && `Δ value ${fmt(value - original.value_minor)}`,
    original && invested !== original.invested_minor && `Δ invested ${fmt(invested - original.invested_minor)}`,
  ].filter(Boolean);
  const canConfirm = original && !changed && !invalid && !action;
  return (
    <Stack gap={6}>
      <Group justify="space-between" align="start" wrap="nowrap" gap="xs">
        <Box style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
          <Text size="sm" fw={650}>{name}</Text>
          <Group gap={6}>
            <Text size="xs" c="dimmed">{draft.isin}</Text>
            {original ? <LastCheck holding={original} /> : <Badge size="xs" color="teal">New · no PAC</Badge>}
            {original?.pac_bps ? <Badge size="xs">PAC {percent(original.pac_bps)}</Badge> : null}
          </Group>
        </Box>
        {!original || action || changed || position.checking || invalid ? (
          <Button size="compact-xs" variant="subtle" color="gray" aria-label={`Undo ${label}`}
            onClick={() => onChange(original ? { ...existingPosition(original), activity: draft.activity } : null)}>
            {original ? 'Undo' : 'Discard'}
          </Button>
        ) : (
          <Menu withinPortal={false} position="bottom-end" shadow="md">
            <Menu.Target>
              <ActionIcon size="md" variant="default" aria-label={`Manage ${label}`}><IconDots size={16} /></ActionIcon>
            </Menu.Target>
            <Menu.Dropdown>
              {original.pac_bps ? <Menu.Item leftSection={<IconPlayerPause size={15} />} onClick={() => patch({ action: 'stop_pac' })}>Stop PAC</Menu.Item> : null}
              <Menu.Item leftSection={<IconX size={15} />} onClick={() => patch({ action: 'close' })}>Close position</Menu.Item>
              <Menu.Item disabled={!!draft.activity?.length} leftSection={<IconTrash size={15} />} color="red" onClick={() => patch({ action: 'remove' })}>Remove entry</Menu.Item>
            </Menu.Dropdown>
          </Menu>
        )}
      </Group>
      {original && action ? (
        <Box>
          <Text size="sm" fw={600} c={action === 'remove' ? 'red' : 'orange'}>{actionLabels[action]}</Text>
          <Text size="xs">
            {action === 'remove' ? 'Delete this row, its notes, target and PAC share. Earlier snapshots and activity stay intact.'
              : action === 'close' ? 'Stop the PAC and keep the row with zero value and zero invested.'
              : 'Set the PAC share to zero. Keep the current position and its amounts.'}
          </Text>
          <Text size="xs" c="dimmed" mt={4}>Value {fmt(original.value_minor)} · Invested {fmt(original.invested_minor)}</Text>
        </Box>
      ) : (
        <>
          <SimpleGrid cols={{ base: 2, sm: original ? 3 : 4 }} spacing="xs">
            <NumberInput size="xs" min={0} decimalScale={2} fixedDecimalScale hideControls
              description={original && 'Was ' + fmt(original.value_minor)}
              disabled={confirmed} label="Value" aria-label={`Value for ${label}`}
              value={draft.value} error={!validAmount(draft.value) && 'Enter a value or zero'}
              onChange={v => patch({ value: v, returnEdit: undefined })} />
            <NumberInput size="xs" min={0} decimalScale={2} fixedDecimalScale hideControls
              description={original && 'Was ' + fmt(original.invested_minor)}
              disabled={confirmed} label="Invested" aria-label={`Invested for ${label}`}
              value={draft.invested} error={!validAmount(draft.invested) && 'Enter a cost basis or zero'}
              onChange={v => patch({ invested: v, returnEdit: undefined })} />
            <NumberInput size="xs" decimalScale={2} placeholder="—" suffix="%" hideControls
              description={original && 'From value and basis'}
              disabled={confirmed} label="Return" aria-label={`Return for ${label}`} value={pct}
              error={invalidReturn && 'Use a positive value and a return above −100%, or enter invested capital directly.'}
              onChange={v => onChange(editReturn(draft, v))}
              rightSection={<Tooltip label="Toggle gain or loss">
                <ActionIcon size={20} variant="subtle" aria-label={`Toggle gain or loss for ${label}`}
                  disabled={!pct || confirmed} onClick={() => onChange(editReturn(draft, -Number(pct)))}>±</ActionIcon>
              </Tooltip>} />
            {!original && <NumberInput label="Tax" aria-label={`Tax for ${label}`} value={draft.tax} size="xs"
              min={0} max={100} decimalScale={2} suffix="%" hideControls
              error={!validAmount(draft.tax, 10000) && 'Use 0–100%'} onChange={tax => patch({ tax })} />}
          </SimpleGrid>
          {!invalid && <Group gap="xs" justify="space-between">
            {(draft.confirmValue || draft.confirmInvested) && !confirmed && <Text size="xs" c="teal">
              Confirm unchanged {draft.confirmValue && draft.confirmInvested ? 'value and invested capital' : draft.confirmValue ? 'value' : 'invested capital'}
            </Text>}
            {canConfirm && !(draft.confirmValue && draft.confirmInvested) && <Checkbox size="xs" label={draft.confirmValue || draft.confirmInvested ? 'Confirm both amounts' : 'Confirm unchanged'} aria-label={`Confirm unchanged ${label}`}
              checked={!!confirmed} onChange={e => patch({ confirmed: e.currentTarget.checked })} />}
            {!!changes.length && <Text size="xs" c="dimmed">{changes.join(' · ')}</Text>}
            <Text size="xs" fw={600} c={!invested ? 'dimmed' : pnl >= 0 ? 'teal' : 'red'}>
              {invested ? `Unrealized gain / loss ${fmt(pnl)}` : 'No cost basis'}
            </Text>
          </Group>}
        </>
      )}
      {action !== 'remove' && <>
        {!!monthly && <Text size="xs" c="dimmed">
          Current PAC {fmt(monthly)}/mo{estimate ? ' · ' + fmt(estimate.amount) + ' estimated over ' + estimate.months +
            (estimate.months === 1 ? ' calendar month' : ' calendar months') + ' since basis check ' + estimate.since : ' · Basis check date unknown'}
        </Text>}
        {draft.isin && <ActivityEditor position={position} currency={account.currency} label={label}
          date={date} onChange={activity => patch({ activity })} onLoad={onLoad} />}
      </>}
    </Stack>
  );
}
