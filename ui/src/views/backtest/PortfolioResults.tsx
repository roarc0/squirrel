import { useState } from 'react';
import {
  Alert,
  Badge,
  Card,
  Divider,
  Group,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import type { BacktestMonth, RunBacktestResponse } from '../../pb/v1/backtest_pb';
import { AllocationSummary } from './PortfolioAllocation';
import { MetricsGrid } from './MetricsGrid';
import { AnalysisChart } from './AnalysisChart';
import { inspectMonth } from './month';
import { ReturnHeatmap } from './ReturnHeatmap';
import { RollingReturns } from './RollingReturns';
import { Drawdowns } from './Drawdowns';
import { HoldingPeriods } from './HoldingPeriods';
import { CorrelationMatrix } from './CorrelationMatrix';
import { colors, eur, pct } from './format';
import { StrategyResults } from './StrategyResults';

function AnalysisSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card withBorder radius="md" p="lg">
      <Title order={3} size="lg" mb="md">
        {title}
      </Title>
      {children}
    </Card>
  );
}

export function PortfolioResults({ result, compare, stale, chartMode, setChartMode }: {
  result: RunBacktestResponse;
  compare: boolean;
  stale: boolean;
  chartMode: string;
  setChartMode: (mode: string) => void;
}) {
  const [portfolioId, setPortfolioId] = useState(compare ? result.portfolios[0]?.id : 'combined');
  const [month, setMonth] = useState<BacktestMonth>();
  const [compareId, setCompareId] = useState<string | null>(null);
  const portfolios = result.combined
    ? [result.combined, ...(result.portfolios.length > 1 ? result.portfolios : [])]
    : result.portfolios;
  const portfolio = portfolios.find((p) => p.id === portfolioId) ?? portfolios[0];
  const comparison = portfolios.find((p) => p.id === compareId && p.id !== portfolio?.id);
  const last = portfolio?.series.at(-1);
  const detail = portfolio && month && inspectMonth(portfolio.series, month);
  const selectedPlans = result.plans.filter((p) => portfolioId === 'combined' || p.id === portfolioId);
  const totalBudget = selectedPlans.reduce((sum, p) => sum + p.initial + p.monthly, 0);
  const weightMap = new Map<string, number>();
  for (const plan of selectedPlans)
    for (const a of plan.allocations)
      weightMap.set(
        a.isin,
        (weightMap.get(a.isin) ?? 0) + ((a.weightBps / 100) * (plan.initial + plan.monthly)) / totalBudget,
      );
  const names = new Map(result.coverage.map(c => [c.isin, c.name]));
  const composition = [...weightMap].map(([isin, weight]) => ({
    isin,
    weight,
    name: names.get(isin) ?? isin,
  }));

  if (!portfolio || !last) return null;
  return (
    <>
      {stale && (
        <Alert color="yellow">
          Results below show the last completed run. Run the backtest again to use the latest inputs and
          instrument history.
        </Alert>
      )}
      {compare && <StrategyResults result={result} />}
      <Group justify="space-between">
        <Title order={2}>{compare ? 'Explore a strategy' : 'Your portfolio and strategy'}</Title>
        {portfolios.length > 1 && (
          <Select
            aria-label="Portfolio analysis"
            w={240}
            value={portfolio.id}
            allowDeselect={false}
            onChange={(v) => {
              if (!v || v === portfolio.id) return;
              setMonth(undefined);
              setPortfolioId(v);
              setCompareId(null);
            }}
            data={portfolios.map((p) => ({
              value: p.id,
              label: compare ? p.id + ' · ' + p.name : p.name,
            }))}
          />
        )}
      </Group>
      <Card withBorder radius="md" p="lg">
        <Stack gap="md">
          <Group justify="space-between">
            <Text fw={700}>{portfolio.name}</Text>
            <Badge color="gray" variant="light">
              {result.startDate} → {result.endDate}
            </Badge>
          </Group>
          <AllocationSummary rows={composition} />
          <Text size="xs" c="dimmed">
            Initial allocation and contribution weights. Market weights drift between rebalancing dates.
          </Text>
          <SimpleGrid cols={{ base: 2, sm: 3, lg: 6 }}>
            {[
              ['Contributed', eur(last.contributed)],
              ['Ending value', eur(last.value)],
              ['Profit / loss', eur(last.value - last.contributed)],
              ['Total time-weighted return', pct(last.index - 1)],
              ['Annualized return (CAGR)', pct(portfolio.metrics?.cagr)],
              ['Duration', `${portfolio.durationYears.toFixed(2)} years`],
            ].map(([label, value]) => (
              <div key={label}>
                <Text size="xs" c="dimmed">
                  {label}
                </Text>
                <Text size="xl" fw={700}>
                  {value}
                </Text>
              </div>
            ))}
          </SimpleGrid>
          <Text size="xs" c="dimmed">
            Annualized return is the compounded yearly equivalent of the time-weighted return; it needs at
            least one year of history. Duration uses elapsed calendar days ÷ 365.25.
          </Text>
          <Divider />
          <Group gap="xl">
            <Text size="xs">
              Currency <b>EUR</b>
            </Text>
            <Text size="xs">
              Rebalancing <b>{result.rebalance}</b>
            </Text>
            <Text size="xs">
              Monthly deposits <b>{eur(selectedPlans.reduce((sum, p) => sum + p.monthly, 0))}</b>
            </Text>
            <Text size="xs">
              Risk-free <b>{pct(result.riskFreeRate)}</b> · Target <b>{pct(result.targetReturn)}</b>
            </Text>
          </Group>
          {result.notes.length > 0 && (
            <Alert color="blue" variant="light">
              {result.notes.map((note, i) => (
                <Text key={i} size="xs">
                  {note}
                </Text>
              ))}
            </Alert>
          )}
          <details>
            <summary style={{ cursor: 'pointer', fontSize: 12 }}>Instrument history and coverage</summary>
            <Table.ScrollContainer minWidth={580}>
              <Table mt="sm">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Instrument</Table.Th>
                    <Table.Th>Available from</Table.Th>
                    <Table.Th>Through</Table.Th>
                    <Table.Th>Fetched</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {result.coverage.map((c) => (
                    <Table.Tr key={c.isin}>
                      <Table.Td>
                        <Text size="xs">{c.name}</Text>
                        <Text size="10px" c="dimmed">
                          {c.isin}
                        </Text>
                      </Table.Td>
                      <Table.Td>{c.startDate}</Table.Td>
                      <Table.Td>{c.endDate}</Table.Td>
                      <Table.Td>{c.fetchedAt.slice(0, 10)}</Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          </details>
        </Stack>
      </Card>

      <Title order={2}>Detailed analysis</Title>
      <AnalysisSection title="Metrics at a glance">
        <MetricsGrid portfolio={portfolio} />
        {portfolio.notes.map((note) => (
          <Text key={note} size="xs" c="dimmed" mt="sm">
            {note}
          </Text>
        ))}
      </AnalysisSection>
      <AnalysisSection title="Performance over time">
        <Group justify="space-between" mb="sm">
          <SegmentedControl
            size="xs"
            value={chartMode}
            onChange={setChartMode}
            data={[
              { value: 'return', label: 'Return %' },
              { value: 'value', label: 'Value & contributions' },
            ]}
          />
          {portfolios.length > 1 && chartMode === 'return' && (
            <Select
              aria-label="Compare PAC"
              placeholder="Compare another PAC"
              clearable
              value={compareId}
              onChange={setCompareId}
              data={portfolios
                .filter((p) => p.id !== portfolio.id)
                .map((p) => ({ value: p.id, label: compare ? p.id + ' · ' + p.name : p.name }))}
            />
          )}
        </Group>
        <AnalysisChart
          title="Portfolio performance"
          id="backtest-performance"
          interval={detail}
          money={chartMode === 'value'}
          dates={portfolio.series.map((d) => d.date)}
          lines={
            chartMode === 'value'
              ? [
                  {
                    name: 'Portfolio value',
                    color: colors[0],
                    values: portfolio.series.map((d) => d.value),
                  },
                  {
                    name: 'Contributions',
                    color: colors[1],
                    dashed: true,
                    values: portfolio.series.map((d) => d.contributed),
                  },
                ]
              : [
                  {
                    name: portfolio.name,
                    color: colors[0],
                    values: portfolio.series.map((d) => d.index - 1),
                  },
                  ...(comparison
                    ? [
                        {
                          name: compare ? comparison.id + ' · ' + comparison.name : comparison.name,
                          color: colors[1],
                          values: comparison.series.map((d) => d.index - 1),
                        },
                      ]
                    : []),
                ]
          }
        />
        <Text size="xs" c="dimmed">
          Return % removes the effect of deposits. Value &amp; contributions shows the simulated investor
          experience.
        </Text>
      </AnalysisSection>
      <AnalysisSection title="Return heatmap">
        <ReturnHeatmap portfolio={portfolio} selected={month} detail={detail} onSelect={setMonth} />
      </AnalysisSection>
      <AnalysisSection title="Rolling returns">
        <RollingReturns portfolio={portfolio} />
      </AnalysisSection>
      <AnalysisSection title="Value drawdowns">
        <Drawdowns portfolio={portfolio} interval={detail} />
      </AnalysisSection>
      <AnalysisSection title="Losses by holding period">
        <HoldingPeriods portfolio={portfolio} />
      </AnalysisSection>
      <AnalysisSection title="Correlation matrix">
        <CorrelationMatrix result={result} assetIds={composition.map((a) => a.isin)} />
      </AnalysisSection>
      <AnalysisSection title="Methodology & data">
        <Stack gap="sm">
          <Text size="sm">
            This is a historical simulation of the selected allocations. The initial amount and first
            monthly contribution are invested at the first available close; later contributions are
            invested at the first calendar-day close of each month. Rebalancing takes place after
            deposits, independently within each account.
          </Text>
          <Text size="sm">
            Fractional total-return index units represent reinvested dividends. Fund-currency labels do
            not change the EUR measurement currency. Provider histories include weekends and are rounded
            to basis points. Shared calendar days are checked; no earlier history or proxy prices are
            synthesized.
          </Text>
          <Text size="sm">
            Risk metrics use daily time-weighted returns and 365.25 periods/year. CAGR measures strategy
            growth; XIRR measures investor cash-flow performance. Calmar uses the selected window.
            Historical monthly VaR excludes partial months and needs at least 12 complete months. Cash
            balances earn no interest.
          </Text>
          <Alert color="gray" title="Factor exposure">
            Factor regression requires aligned market, size, value, profitability, investment and momentum
            return datasets. These are not available from the current price-history source, so factor
            loadings are not estimated here.
          </Alert>
        </Stack>
      </AnalysisSection>
    </>
  );
}
