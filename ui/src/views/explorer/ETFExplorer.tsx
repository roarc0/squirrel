import { useMemo, type ReactNode } from 'react';
import { Accordion, Badge, Button, Card, Group, SimpleGrid, Stack, Text, Title } from '@mantine/core';
import { IconArrowUpRight } from '@tabler/icons-react';
import type { Instrument } from '../../api';
import { Empty } from '../../components/Empty';
import { useQueryParam } from '../../hooks/useQueryParam';
import { label, percent } from '../../utils/format';
import { discover, type ExplorerRow } from './discover';

type Props = {
  rows: ExplorerRow[];
  actions: (instrument: Instrument) => ReactNode;
  onOpenDetail: (isin: string) => void;
};

export function ETFExplorer({ rows, actions, onOpenDetail }: Props) {
  const groups = useMemo(() => discover(rows), [rows]);
  const [category, setCategory] = useQueryParam('etfCategory');
  if (!groups.length) return (
    <Empty title="No ETFs to explore yet" text="Use Catalog Tools & Search to sync and enrich ETF profiles. Discover needs UCITS ETFs with a known asset class, an index or investment focus, and a positive TER." />
  );
  const active = groups.find(group => group.title === category) ?? groups[0];

  return (
    <Stack gap="sm">
      <Group justify="space-between">
        <Title order={3}>ETF Explorer</Title>
        <Badge variant="light" color="teal">{groups.length} {groups.length === 1 ? 'category' : 'categories'}</Badge>
      </Group>
      <Text size="sm" c="dimmed">
        Up to three ETFs per category from the full catalog, ranked by Finder score. Each index appears once.
      </Text>
      <details>
        <Text component="summary" size="sm" fw={600} style={{ cursor: 'pointer' }}>How are ETFs selected?</Text>
        <Text size="sm" c="dimmed" mt="xs">
          Discover groups refreshed UCITS ETFs by asset class, strategy and exposure.
          When the index is missing, we use the investment focus.
          Zero and missing fees look the same in the catalog, so both are excluded.
          The score weights TER (35%), tracking difference (30%), tracking error (15%), size (15%) and age (5%).
          Missing data earns no points for that factor. Scores do not predict returns.
        </Text>
      </details>
      <Accordion variant="separated" radius="md" value={category === 'none' ? null : active.title}
        onChange={value => setCategory(value ?? 'none')} keepMounted={false}>
        {groups.map(({ title, count, picks }) => (
          <Accordion.Item key={title} value={title}>
            <Accordion.Control>
              <Group gap="xs">
                <Text fw={650}>{title}</Text>
                <Text size="xs" c="dimmed">{count} eligible {count === 1 ? 'ETF' : 'ETFs'}</Text>
              </Group>
            </Accordion.Control>
            <Accordion.Panel>
              <SimpleGrid type="container" cols={{ base: 1, '34em': 2, '52em': 3 }} spacing="sm">
                {picks.map(({ instrument: fund, score, exposure, peers }) => (
                  <Card key={fund.isin} className="metric" radius="md" p="md" style={{ overflowWrap: 'anywhere' }}>
                    <Stack gap="xs" h="100%">
                      <Group justify="space-between" gap="xs">
                        <Badge color="teal" variant="light">Score {score.toFixed(1)}</Badge>
                        {actions(fund)}
                      </Group>
                      <Text fw={700} size="sm">{fund.name}</Text>
                      <Text size="xs">{exposure} · {label(fund.distribution)}{fund.currency_hedged && ' · Hedged'}</Text>
                      <Text size="xs" c="dimmed">
                        {peers === 1 ? 'Only eligible ETF for this exposure' : `Top score among ${peers} ETFs for this exposure`}
                      </Text>
                      <Stack gap={3} mt="auto" pt="xs">
                        <Group justify="space-between">
                          <Text size="sm" fw={600}>TER {percent(fund.ter_bps)}</Text>
                          <Text size="xs">Size {fund.fund_size_million > 0 ? '€' + fund.fund_size_million.toLocaleString() + 'm' : '—'}</Text>
                        </Group>
                        <Text size="xs" c="dimmed">
                          Tracking difference {percent(fund.tracking_difference_bps ?? undefined)} · Error {percent(fund.tracking_error_bps ?? undefined)}
                        </Text>
                        <Text size="xs" c="dimmed">Inception {fund.inception_date || '—'}</Text>
                      </Stack>
                      <Group justify="space-between" gap="xs">
                        <Text size="xs" ff="monospace">{fund.isin}</Text>
                        <Button variant="light" size="xs" aria-label={'Details for ' + fund.name}
                          rightSection={<IconArrowUpRight size={14} />} onClick={() => onOpenDetail(fund.isin)}>Details</Button>
                      </Group>
                    </Stack>
                  </Card>
                ))}
              </SimpleGrid>
            </Accordion.Panel>
          </Accordion.Item>
        ))}
      </Accordion>
    </Stack>
  );
}
