import { useState } from 'react';
import { Box, Card, Group, SegmentedControl, Text, UnstyledButton } from '@mantine/core';
import { IconChevronRight } from '@tabler/icons-react';
import type { Account, Holding } from '../../api';
import { getHideBalancesState, money } from '../../utils/format';
import type { ReviewScope } from '../investments/review/review';
import { freshness, scopes, type Scope } from './freshness';

export function FreshnessCard({accounts, holdings, currency, onReview}: {
  accounts:Account[]; holdings:Holding[]; currency:string; onReview:(scope:ReviewScope) => void;
}) {
  const [scope,setScope] = useState<Scope>('portfolio');
  const groups = freshness(accounts, holdings, currency, scope);
  const hidden = getHideBalancesState();
  const review = ({accountIds,holdingIds,label}:typeof groups[number]) => onReview({
    accountIds, holdingIds, amount:scope === 'invested' ? 'invested' : 'value',
    label:[currency,scopes[scope],label].join(' · '),
  });
  return <Card withBorder radius="md" className="section-card">
    <Group justify="space-between" gap="xs">
      <h2 className="section-card-title">Portfolio freshness · {currency}</h2>
      <SegmentedControl aria-label="Freshness measure" size="xs" value={scope} onChange={v => setScope(v as Scope)}
        data={Object.entries(scopes).map(([value,label]) => ({value,label}))} />
    </Group>
    <Text size="xs" c="dimmed" mt={4}>{scope === 'portfolio' ? 'Cash and market values by last confirmation.' :
      scope === 'invested' ? 'Share of market value by last cost basis confirmation.' : scopes[scope] + ' by last confirmation.'}
      {hidden ? ' Reveal balances to review.' : ' Select a group to review its entries.'}</Text>
    <Group gap={0} wrap="nowrap" mt="sm" style={{borderRadius:8,overflow:'hidden'}} aria-hidden>
      {groups.map(g => g.share ? <UnstyledButton key={g.label} bg={g.color+'.6'} h={10} w={g.share+'%'}
        tabIndex={-1} disabled={hidden} onClick={() => review(g)} /> : null)}
    </Group>
    <Box className="freshness-groups">
      {groups.map(g => <UnstyledButton key={g.label} className="freshness-group" disabled={hidden || !g.count}
        onClick={() => review(g)} aria-label={`Review ${scopes[scope]} · ${g.label} · ${g.count} entries`}>
        <Group gap={6} wrap="nowrap">
          <Box w={8} h={8} bg={g.color+'.6'} style={{borderRadius:'50%'}} />
          <Text size="sm" fw={550}>{g.label}</Text>
          <Text size="xs" c="dimmed">{g.count}</Text>
        </Group>
        <Group gap={6} wrap="nowrap">
          <Text size="xs" c="dimmed">{money(g.amount,currency)}</Text>
          <Text fw={700} size="sm">{g.share === undefined ? '—' : g.share.toFixed(1)+'%'}</Text>
          <IconChevronRight size={14} style={{opacity:g.count && !hidden ? 0.6 : 0}} />
        </Group>
      </UnstyledButton>)}
    </Box>
  </Card>;
}
