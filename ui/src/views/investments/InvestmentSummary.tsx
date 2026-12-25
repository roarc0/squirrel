import { Badge, Box, Button, Card, Group, Text } from '@mantine/core';
import type { Holding } from '../../api';
import { AllocationBar } from '../../components/AllocationBar';
import { PerformanceResult } from '../../components/PerformanceResult';
import { checkAge, label, missingCostBasis, money, percent } from '../../utils/format';
import { holdingClass } from './filters';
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
    const key = holdingClass(h);
    classes.set(key, (classes.get(key) ?? 0) + h.value_minor);
    value += h.value_minor;
    invested += h.invested_minor;
    weightedTER += h.value_minor * (h.ter_bps ?? 0);
  }
  const monthly = groups.every(g => g.plan.remaining !== undefined);
  const budget = groups.reduce((sum, g) => sum + g.plan.budget, 0);
  const allocated = groups.reduce((sum, g) => sum + g.plan.allocated, 0);
  const overAssigned = groups.some(({ plan }) => plan.share > 10000);
  const fullyAssigned = monthly && budget > 0 && !overAssigned && groups.every(({ plan }) => !plan.budget || plan.share === 10000);
  const planTER = groups.reduce((sum, g) => sum + g.plan.allocated * g.plan.weightedTER, 0);

  return (
    <Card component="section" aria-label={'Investment summary in ' + currency} withBorder className="section-card investment-summary" radius="md">
      <Group justify="space-between" gap={4}>
        <Group gap={6}>
          <Badge variant="light" color="gray" radius="sm">{currency}</Badge>
          <Text size="xs" c="dimmed">{selected ? 'Selected accounts' : 'All active accounts'}</Text>
        </Group>
        {overdue.length ? (
          <Button size="compact-xs" color="orange" variant="light" onClick={() => review(overdue, `Overdue checks · ${currency}`)}>
            {overdue.length} of {positions.length} to check
          </Button>
        ) : positions.length > 0 && <Badge color="teal" variant="light">Checked within 7 days</Badge>}
      </Group>
      <div className="investment-metrics">
        <Box>
          <Text size="xs" c="dimmed">Market value · {positions.length} {positions.length === 1 ? 'position' : 'positions'}</Text>
          <Text className="investment-value" fw={750} lh={1.2}>{format(value)}</Text>
        </Box>
        <Box>
          <Text size="xs" c="dimmed">Unrealized gain / loss</Text>
          {missing.length ? <Button size="compact-xs" color="orange" variant="subtle" px={0}
            aria-label={`Review missing cost basis in ${currency}`} onClick={() => review(missing, `Missing cost basis · ${currency}`)}>
            Missing cost basis ({missing.length})
          </Button> : <PerformanceResult value={value} invested={invested} currency={currency} />}
        </Box>
        <Box>
          <Text size="xs" c="dimmed">{missing.length ? 'Known invested' : 'Invested'}</Text>
          <Text size="sm" fw={650}>{format(invested)}</Text>
        </Box>
        <Box>
          <Text size="xs" c={overAssigned ? 'orange' : 'dimmed'}>
            Monthly PAC{overAssigned ? ' · Account over 100%' : fullyAssigned && ' · Fully assigned'}
          </Text>
          <Text size="sm" fw={650}>{!monthly ? 'Mixed schedules' : fullyAssigned || !budget
            ? format(budget) : `${format(allocated)} of ${format(budget)} assigned`}</Text>
        </Box>
      </div>
      {details && <Text size="xs" c="dimmed" mt="xs">
        Est. annual fund fees {format(Math.round(weightedTER / 10000))}
        {value > 0 && ` · Weighted TER ${percent(weightedTER / value)}`}
        {monthly && allocated > 0 && ` · PAC weighted TER ${percent(planTER / allocated)}`}
      </Text>}
      {classes.size > 0 && <div className="current-allocation">
        <Text fw={650} size="sm">Current allocation</Text>
        <AllocationBar currency={currency} total={value}
          segments={[...classes].sort((a,b) => b[1] - a[1]).map(([key, amount]) => ({ label: label(key), value: amount, key }))}
          selectedKey={assetClass} onSelectKey={onSelectClass} />
      </div>}
    </Card>
  );
}
