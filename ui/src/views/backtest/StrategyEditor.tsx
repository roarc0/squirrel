import {
  ActionIcon,
  Box,
  Button,
  Group,
  NumberInput,
  Paper,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { IconPlus, IconX } from '@tabler/icons-react';
import type { Instrument } from '../../api';
import type { DraftPortfolio } from '../../utils/modelPortfolios';
import type { DraftPlan } from './draft';
import { modelStrategy, strategy, validateStrategy, type Strategy } from './comparison';
import { sharedHistory } from './historyCoverage';
import { useHistoryCoverage } from './useHistoryCoverage';
import { colors, budgetEUR } from './format';

export function StrategyEditor({
  plans,
  pacs,
  models,
  instruments,
  catalog,
  monthly,
  onChange,
}: {
  plans: Strategy[];
  pacs: DraftPlan[];
  models: DraftPortfolio[];
  instruments: Instrument[];
  catalog: Set<string>;
  monthly: number;
  onChange: (plans: Strategy[]) => void;
}) {
  const sources = [
    { group: 'My PACs', items: pacs.map((p) => ({ value: 'pac/' + p.id, label: p.name })) },
    { group: 'Sandbox', items: models.map((m) => ({ value: 'model/' + m.id, label: m.name })) },
    { group: 'Build', items: [{ value: 'custom', label: 'Custom allocation' }] },
  ].filter((g) => g.items.length);
  const options = instruments.map((i) => ({
    value: i.isin,
    label: [i.name, i.ticker, i.isin].filter(Boolean).join(' · '),
  }));
  const active = [
    ...new Set(
      plans.flatMap((p) =>
        p.allocations.filter((a) => a.weight > 0 && catalog.has(a.isin)).map((a) => a.isin),
      ),
    ),
  ];
  const { coverage, retry } = useHistoryCoverage(active);
  const range = sharedHistory(active, coverage);
  const failed = active.filter((isin) => coverage[isin]?.error);
  const name = (isin: string) => instruments.find((i) => i.isin === isin)?.name ?? isin;

  return (
    <Stack gap="sm">
      <Group justify="space-between">
        <Text size="sm" c="dimmed">
          Each strategy gets the full budget. Edits stay in this run.
        </Text>
        {plans.length < 3 && (
          <Button
            variant="light"
            size="xs"
            leftSection={<IconPlus size={14} />}
            onClick={() => onChange([...plans, strategy('C')])}
          >
            Add strategy
          </Button>
        )}
      </Group>
      <SimpleGrid cols={{ base: 1, sm: 2, lg: plans.length }} spacing="sm">
        {plans.map((plan, index) => {
          const { id, allocations, source } = plan;
          const model = models.find((m) => source === 'model/' + m.id);
          const change = (next: Strategy) => onChange(plans.map((p) => (p.id === id ? next : p)));
          const rows = (items: Strategy['allocations']) => {
            const autoName =
              !source &&
              (plan.name === 'Strategy ' + id ||
                (allocations.length === 1 && plan.name === name(allocations[0].isin)));
            change({
              ...plan,
              name: autoName ? (items.length === 1 ? name(items[0].isin) : 'Strategy ' + id) : plan.name,
              allocations: items,
            });
          };
          const total = allocations.reduce((n, a) => n + Math.round(a.weight * 100), 0) / 100;
          const error = validateStrategy(plan, catalog);
          const color = colors[index];
          return (
            <Paper
              p="sm"
              withBorder
              radius="md"
              key={id}
              style={{ borderTop: '3px solid ' + color, minWidth: 0 }}
            >
              <Stack gap="xs">
                <Group gap={8} wrap="nowrap">
                  <Text fw={800} c={color}>
                    {id}
                  </Text>
                  <TextInput
                    variant="unstyled"
                    aria-label={'Strategy ' + id + ' name'}
                    maxLength={150}
                    style={{ flex: 1, minWidth: 0 }}
                    styles={{ input: { fontWeight: 700 } }}
                    value={plan.name}
                    onChange={(e) => change({ ...plan, name: e.currentTarget.value })}
                  />
                  {index > 0 && (
                    <Button
                      size="compact-xs"
                      color="gray"
                      variant="subtle"
                      aria-label={'Copy A into ' + id}
                      onClick={() =>
                        change({ ...plans[0], id, name: plans[0].name + ' copy', source: undefined })
                      }
                    >
                      Copy A
                    </Button>
                  )}
                  {index === 2 && (
                    <ActionIcon
                      size="sm"
                      variant="subtle"
                      color="gray"
                      aria-label="Remove strategy C"
                      onClick={() => onChange(plans.slice(0, 2))}
                    >
                      <IconX size={15} />
                    </ActionIcon>
                  )}
                </Group>
                <Select
                  searchable
                  size="sm"
                  placeholder="Load a PAC or Sandbox draft"
                  aria-label={'Source for ' + id}
                  data={sources}
                  value={source ?? null}
                  allowDeselect={false}
                  onChange={(value) => {
                    const m = models.find((m) => value === 'model/' + m.id);
                    change(
                      m
                        ? modelStrategy(id, m, 'target_pct')
                        : strategy(
                            id,
                            pacs.find((p) => value === 'pac/' + p.id),
                          ),
                    );
                  }}
                />
                {model && (
                  <SegmentedControl
                    fullWidth
                    size="xs"
                    value={plan.split}
                    aria-label={'Weights for ' + id}
                    data={[
                      { value: 'target_pct', label: 'Target weights' },
                      { value: 'pac_share_pct', label: 'PAC shares' },
                    ]}
                    onChange={(value) =>
                      change(
                        modelStrategy(id, model, value === 'target_pct' ? 'target_pct' : 'pac_share_pct'),
                      )
                    }
                  />
                )}
                {allocations.map((a, i) => {
                  const known = catalog.has(a.isin);
                  return (
                    <Box key={i}>
                      <Group gap={5} wrap="nowrap">
                        <Select
                          aria-label={id + ' instrument ' + (i + 1)}
                          size="xs"
                          searchable
                          limit={30}
                          allowDeselect={false}
                          style={{ flex: 1, minWidth: 0 }}
                          placeholder="Match instrument"
                          title={known ? name(a.isin) : a.label}
                          value={known ? a.isin : null}
                          data={options}
                          onChange={(isin) => {
                            if (isin)
                              rows(allocations.map((r, j) => (i === j ? { isin, weight: r.weight } : r)));
                          }}
                        />
                        <NumberInput
                          size="xs"
                          w={76}
                          aria-label={id + ' weight ' + (i + 1)}
                          value={a.weight}
                          min={0}
                          max={100}
                          suffix="%"
                          hideControls
                          decimalScale={2}
                          onChange={(v) =>
                            rows(allocations.map((r, j) => (i === j ? { ...r, weight: Number(v) } : r)))
                          }
                        />
                        <ActionIcon
                          size="sm"
                          variant="subtle"
                          color="gray"
                          aria-label={'Remove ' + id + ' instrument ' + (i + 1)}
                          onClick={() => rows(allocations.filter((_, j) => i !== j))}
                        >
                          <IconX size={14} />
                        </ActionIcon>
                      </Group>
                      <Text size="xs" mt={2} c={known || !a.weight ? 'dimmed' : 'orange'}>
                        {known ? a.isin : [a.label, a.isin].filter(Boolean).join(' · ')} ·{' '}
                        {budgetEUR((monthly * a.weight) / 100)}/mo
                      </Text>
                    </Box>
                  );
                })}
                <Select
                  size="sm"
                  placeholder={
                    allocations.length ? 'Add another instrument' : 'Search by ETF, ticker or ISIN'
                  }
                  aria-label={'Add instrument to ' + id}
                  searchable
                  limit={30}
                  value={null}
                  data={options.filter((o) => !allocations.some((a) => a.isin === o.value))}
                  onChange={(isin) => {
                    if (!isin) return;
                    rows([...allocations, { isin, weight: Math.max(0, 100 - total) }]);
                  }}
                />
                <Box
                  h={5}
                  bg="var(--mantine-color-default-border)"
                  style={{ borderRadius: 5, overflow: 'hidden' }}
                >
                  <Box h="100%" w={Math.min(100, total) + '%'} bg={total > 100 ? 'red' : color} />
                </Box>
                <Text size="xs" c={error && allocations.length ? 'orange' : 'dimmed'}>
                  {error ??
                    total.toFixed(2) +
                      '% invested · ' +
                      (100 - total).toFixed(2) +
                      '% cash' +
                      (total < 100
                        ? ' · ' + budgetEUR((monthly * (100 - total)) / 100) + '/mo uninvested'
                        : '')}
                </Text>
              </Stack>
            </Paper>
          );
        })}
      </SimpleGrid>
      {range && (
        <Text size="sm" c={range.years > 0 ? 'dimmed' : 'red'}>
          {range.years > 0
            ? 'Shared history · ' +
              range.start +
              ' → ' +
              range.end +
              ' · ' +
              range.years.toFixed(1) +
              ' years'
            : 'No overlapping dates'}
          {' · Start limited by ' + range.startLimiters.map(name).join(', ')}
          {range.differentEnds && ' · End limited by ' + range.endLimiters.map(name).join(', ')}
        </Text>
      )}
      {failed.length > 0 && (
        <Group gap="xs">
          <Text size="xs" c="orange">
            History unavailable for {failed.map(name).join(', ')}
          </Text>
          <Button size="compact-xs" variant="default" onClick={retry}>
            Retry
          </Button>
        </Group>
      )}
    </Stack>
  );
}
