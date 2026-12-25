import { useState } from 'react';
import { Contributions } from './Contributions';
import { Box, Card, Group, RingProgress, Stack, Text, UnstyledButton } from '@mantine/core';
import { IconChevronRight } from '@tabler/icons-react';
import { label, money } from '../../../utils/format';
import { chipColor } from '../../../utils/visual';
import { accountContributions, type Portfolio } from './analysis';
import { shareLabel } from './geoRadar';

export function AssetMix({ portfolio, currency, projected, onFocusAccount, onOpenDetail }: {
  portfolio: Portfolio; currency: string; projected: boolean; onFocusAccount: (id: number) => void; onOpenDetail: (isin: string) => void;
}) {
  const [selected, select] = useState<string>();
  const { funds, monthly, remaining, now, pac } = portfolio;
  const total = now + (projected ? pac : 0);
  const classes = new Map<string, number>();
  const accounts = new Map<number, { name: string; amount: number }>();
  let largest = 0;
  for (const fund of funds) {
    const value = fund.now + (projected ? fund.pac : 0);
    classes.set(fund.assetClass, (classes.get(fund.assetClass) ?? 0) + value);
    largest = Math.max(largest, value);
    for (const source of fund.accounts) {
      const amount = (accounts.get(source.id)?.amount ?? 0) + source.now + (projected ? source.pac : 0);
      accounts.set(source.id, { name: source.name, amount });
    }
  }
  const segments = [...classes].sort((a, b) => b[1] - a[1]).map(([key, amount]) => ({
    key, name: label(key), amount, color: chipColor(label(key)) + '.5', value: total ? 100 * amount / total : 0,
  }));
  const format = (amount: number) => money(amount, currency);
  return <Card component="section" aria-label="Asset allocation" className="section-card mix-card">
    <Group justify="space-between" gap={4}>
      <Text size="xs" fw={600} c="dimmed">{projected ? 'Projected value' : 'Market value'}</Text>
      <Text size="xs" c="dimmed">{currency} · Investments only</Text>
    </Group>
    <Text fw={750} className="mix-value">{format(total)}</Text>
    <Text size="sm" fw={650} mt="md">Asset allocation</Text>
    <div className="mix-body">
      <RingProgress className="asset-ring" size={156} thickness={17} aria-hidden sections={segments.filter(s => s.value > 0).map(({key, color, value}) => ({
        color, value, onClick: () => select(key), style: { cursor: 'pointer', pointerEvents: 'stroke' },
      }))}
        label={<Box ta="center">
          <Text fw={700} size="xl" lh={1.2}>{funds.length}</Text>
          <Text c="dimmed" size="xs" className="mix-count">{funds.length === 1 ? 'Position' : 'Positions'}</Text>
        </Box>} />
      <Stack gap={3} flex={1} miw={0}>
        {segments.map(s => <UnstyledButton key={s.key} className="mix-line" aria-label={'Show ' + s.name + ' contributions'}
          aria-haspopup="dialog" onClick={() => select(s.key)}>
          <Box bg={s.color} w={9} h={9} style={{ borderRadius: 3, flexShrink: 0 }} />
          <Text size="sm" flex={1}>{s.name}</Text>
          <Text size="xs" c="dimmed">{format(s.amount)}</Text>
          <Text size="sm" ta="right" fw={650} miw={49}>{total ? shareLabel(s.value) : '—'}</Text>
          <IconChevronRight size={13} />
        </UnstyledButton>)}
      </Stack>
    </div>
    {selected && <Contributions name={label(selected)} basis="Asset allocation" projected={projected} currency={currency}
      parts={accountContributions(funds.filter(f => f.assetClass === selected).map(fund => ({ fund, bps: 10000 })), projected)}
      onClose={() => select(undefined)} onOpenDetail={onOpenDetail} />}
    {accounts.size > 1 && <Stack gap={2} mb="xs">
      <Text size="xs" c="dimmed" fw={600}>By account</Text>
      {[...accounts].sort((a,b) => b[1].amount - a[1].amount).map(([id, account]) =>
        <UnstyledButton key={id} className="mix-account" aria-label={'Focus ' + account.name} onClick={() => onFocusAccount(id)}>
          <Text size="xs" fw={600} flex={1}>{account.name}</Text>
          <Text size="xs">{format(account.amount)}</Text>
          <Text size="xs" c="dimmed" ta="right" miw={48}>{total ? shareLabel(100 * account.amount / total) : '—'}</Text>
          <IconChevronRight size={13} />
        </UnstyledButton>)}
    </Stack>}
    <Group className="mix-footer" justify="space-between" gap={6}>
      <Text size="xs" c="dimmed">Largest position <Text span inherit c="var(--ink)" fw={650}>{total ? shareLabel(100 * largest / total) : '—'}</Text></Text>
      <Text size="xs" c="dimmed">Assigned PAC <Text span inherit c="var(--ink)" fw={650}>{monthly ? format(pac) : '—'}</Text></Text>
    </Group>
    {(!monthly || remaining > 0 || projected) && <Text size="xs" c="dimmed" mt={4}>
      {monthly ? <>{projected && 'Assigned contributions at unchanged prices. '}{remaining > 0 && format(remaining) + ' unassigned.'}</>
        : 'Preview unavailable. Check for non-monthly schedules or allocations over 100%.'}
    </Text>}
  </Card>;
}
