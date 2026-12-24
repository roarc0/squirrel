import { Badge, Box, Button, Card, Group, SimpleGrid, Text } from '@mantine/core';
import type { Holding } from '../../api';
import { AllocationBar } from '../../components/AllocationBar';
import { PerformanceResult } from '../../components/PerformanceResult';
import { checkAge, label, missingCostBasis, money, percent } from '../../utils/format';
import type { accountPlan } from './pac';
import type { ReviewScope } from './review/review';

export function InvestmentSummary({ currency, groups, selected, details, assetClass, onSelectClass, onReview }: {
  currency: string;
  groups: { positions: Holding[]; plan: ReturnType<typeof accountPlan> }[];
  selected: boolean;
  details: boolean;
  assetClass: string | null;
  onSelectClass: (key: string | null) => void;
  onReview: (scope: ReviewScope) => void;
}) {
  const format = (n: number) => money(n, currency);
  const positions = groups.flatMap(group => group.positions);
  const missing = positions.filter(h => missingCostBasis(h.value_minor, h.invested_minor));
  const overdue = positions.filter(h => checkAge(h).review);
  const review = (items: Holding[], label: string) => onReview({
    label, accountIds: [...new Set(items.map(h => h.account_id))], holdingIds: items.map(h => h.id),
  });
  const classes = new Map<string, number>();
  let value = 0, invested = 0, weightedTER = 0;
  for (const h of positions) {
    const key = h.asset_class || 'other';
    classes.set(key, (classes.get(key) ?? 0) + h.value_minor);
    value += h.value_minor;
    invested += h.invested_minor;
    weightedTER += h.value_minor * (h.ter_bps ?? 0);
  }
  const monthly = groups.every(g => g.plan.remaining !== undefined);
  const budget = groups.reduce((sum, g) => sum + g.plan.budget, 0);
  const allocated = groups.reduce((sum, g) => sum + g.plan.allocated, 0);
  const planTER = groups.reduce((sum, g) => sum + g.plan.allocated * g.plan.weightedTER, 0);

  return (
    <Card withBorder className="section-card" radius="md" style={{ fontVariantNumeric: 'tabular-nums' }}>
      <Group justify="space-between" gap={4}>
        <Text size="xs" c="dimmed">{selected ? 'Selected accounts' : 'All active accounts'} · {currency}</Text>
        {overdue.length ? (
          <Button size="compact-xs" color="orange" variant="light" onClick={() => review(overdue, `Overdue checks · ${currency}`)}>
            {overdue.length} of {positions.length} to check
          </Button>
        ) : positions.length > 0 && <Badge color="teal" variant="light">Checked within 7 days</Badge>}
      </Group>
      <Text size="1.85rem" fw={750} mt="xs" lh={1.2}>{format(value)}</Text>
      <Text size="xs" c="dimmed">Market value · {positions.length} {positions.length === 1 ? 'position' : 'positions'}</Text>
      <SimpleGrid cols={2} spacing="xs" mt="md">
        <Box>
          <Text size="xs" c="dimmed">{missing.length ? 'Known invested' : 'Invested'}</Text>
          <Text size="sm" fw={650}>{format(invested)}</Text>
        </Box>
        <Box>
          <Text size="xs" c="dimmed">Unrealized gain / loss</Text>
          {missing.length ? <Button size="compact-xs" color="orange" variant="subtle" px={0}
            aria-label={`Review missing cost basis in ${currency}`} onClick={() => review(missing, `Missing cost basis · ${currency}`)}>
            Missing cost basis ({missing.length})
          </Button> : <PerformanceResult value={value} invested={invested} currency={currency} />}
        </Box>
        <Box>
          <Text size="xs" c="dimmed">Monthly PAC</Text>
          <Text size="sm" fw={650}>{monthly ? `${format(allocated)} of ${format(budget)} assigned` : 'Mixed schedules'}</Text>
          {details && monthly && allocated > 0 && <Text size="xs" c="dimmed">PAC weighted TER {percent(planTER / allocated)}</Text>}
        </Box>
        <Box>
          <Text size="xs" c="dimmed">Est. annual fund fees</Text>
          <Text size="sm" fw={650}>{format(Math.round(weightedTER / 10000))}</Text>
          {value > 0 && <Text size="xs" c="dimmed">Weighted TER {percent(weightedTER / value)}</Text>}
        </Box>
      </SimpleGrid>
      {value > 0 && <AllocationBar currency={currency} total={value}
        segments={[...classes].map(([key, amount]) => ({ label: label(key), value: amount, key }))}
        selectedKey={assetClass} onSelectKey={onSelectClass} />}
    </Card>
  );
}
