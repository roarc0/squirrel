import { useState } from 'react';
import { Badge, Card, Group, SegmentedControl, Stack, Text, Title } from '@mantine/core';
import type { RunBacktestResponse } from '../../pb/v1/backtest_pb';
import { AnalysisChart, type ChartLine } from './AnalysisChart';
import { getHideBalancesState } from '../../utils/format';
import { recovery } from './comparison';
import { budgetEUR, colors, eur, pct } from './format';
import { StartSensitivity } from './StartSensitivity';
import './comparison.css';

export function StrategyResults({ result }: { result: RunBacktestResponse }) {
  const { portfolios, plans, startDate, endDate, rebalance } = result;
  const [mode, setMode] = useState('value');
  const [window, setWindow] = useState<{ start: string; end: string }>();
  const first = portfolios[0];
  const dates = first.series.map((d) => d.date);
  const deposits = first.series.at(-1)!.contributed;
  const limiters = result.coverage.filter((c) => c.startDate === startDate);
  const lines: ChartLine[] = portfolios.flatMap((p, i) => {
    if (mode === 'lead' && !i) return [];
    return [
      {
        name: mode === 'lead' ? p.id + ' vs ' + first.id : p.id,
        color: colors[i],
        values: p.series.map((d, j) =>
          mode === 'value'
            ? d.value
            : mode === 'return'
              ? d.index - 1
              : mode === 'drawdown'
                ? -d.drawdown
                : d.index / first.series[j].index - 1,
        ),
      },
    ];
  });
  if (mode === 'value')
    lines.push({
      name: 'Deposits',
      color: 'var(--mantine-color-dimmed)',
      dashed: true,
      values: first.series.map((d) => d.contributed),
    });
  const metrics = [
    ['Ending value', ...portfolios.map((p) => eur(p.series.at(-1)!.value))],
    [
      'Gap vs A',
      ...portfolios.map((p, i) => {
        const gap = p.series.at(-1)!.value - first.series.at(-1)!.value;
        return i ? (Math.round(gap) > 0 && !getHideBalancesState() ? '+' : '') + eur(gap) : '—';
      }),
    ],
    ['Annual return', ...portfolios.map((p) => pct(p.metrics?.cagr))],
    ['Volatility', ...portfolios.map((p) => pct(p.metrics?.volatility))],
    ['Worst drop', ...portfolios.map((p) => pct(-p.maxDrawdown))],
    ['Recovery', ...portfolios.map((p) => recovery(p.series))],
    [
      'Longest dip',
      ...portfolios.map((p) => p.longestDrawdownDays + 'd' + (p.longestDrawdownUnrecovered ? ' open' : '')),
    ],
  ];
  return (
    <Stack gap="md" className="bt-compare">
      <Card p={{ base: 'xs', sm: 'lg' }} withBorder radius="md">
        <Stack gap="sm">
          <Group justify="space-between" gap={6}>
            <Title order={3} size="lg">
              Strategy comparison
            </Title>
            <Badge color="gray" variant="light">
              {startDate} → {endDate}
            </Badge>
          </Group>
          <Text size="sm">
            Each strategy · {budgetEUR(plans[0].initial)} upfront + {budgetEUR(plans[0].monthly)}/mo ·{' '}
            {budgetEUR(deposits)} deposited · Rebalancing {rebalance}
            {(result.riskFreeRate !== 0 || result.targetReturn !== 0) && (
              <>
                {' '}
                · Risk-free {pct(result.riskFreeRate)} · Sortino target {pct(result.targetReturn)}
              </>
            )}
          </Text>
          {!!limiters.length && (
            <Text size="xs" c="dimmed">
              Shared start set by {limiters.map((c) => c.name).join(', ')}
            </Text>
          )}
          {result.notes
            .filter((n) => !n.includes('limits the available start date'))
            .map((n) => (
              <Text key={n} size="xs" c="orange">
                {n}
              </Text>
            ))}
          <Group gap="sm" className="bt-key">
            {portfolios.map((p, i) => (
              <Group key={p.id} wrap="nowrap" gap={6}>
                <span className="bt-letter" style={{ background: colors[i] }}>
                  {p.id}
                </span>
                <Text size="sm" fw={600}>
                  {p.name}
                </Text>
              </Group>
            ))}
          </Group>
          <div className="bt-overview">
            <Stack gap={6} className="bt-summary">
              <table className="bt-metrics" aria-label="Strategy outcomes">
                <thead>
                  <tr>
                    <th>Full period</th>
                    {portfolios.map((p, i) => (
                      <th key={p.id} scope="col">
                        <span className="bt-letter" style={{ background: colors[i] }}>
                          {p.id}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {metrics.map(([label, ...cells]) => (
                    <tr key={label}>
                      <th scope="row">{label}</th>
                      {cells.map((cell, i) => (
                        <td key={i}>{cell}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              <Text size="xs" c="dimmed">
                Annual return and drawdowns use the time-weighted index. Recovery counts days from the worst
                drop back to the prior peak. Longest dip includes the fall. Open means unrecovered.
              </Text>
            </Stack>
            <Stack id="strategy-chart" gap="xs" style={{ scrollMarginTop: 80 }}>
              <SegmentedControl
                fullWidth
                size="xs"
                value={mode}
                onChange={setMode}
                aria-label="Comparison chart"
                data={[
                  { value: 'value', label: 'Value' },
                  { value: 'return', label: 'Return' },
                  { value: 'drawdown', label: 'Drawdown' },
                  { value: 'lead', label: 'Lead vs A' },
                ]}
              />
              <AnalysisChart
                title="Strategy comparison"
                lines={lines}
                dates={dates}
                money={mode === 'value'}
                startWindow
                interval={
                  window ? { start: dates.indexOf(window.start), end: dates.indexOf(window.end) } : undefined
                }
              />
              {mode === 'lead' && (
                <Text size="xs" c="dimmed">
                  Relative growth since {startDate}. Above zero means ahead of A · {first.name}. Uses the
                  ratio of time-weighted indices.
                </Text>
              )}
              {window && (
                <Text size="xs" c="dimmed">
                  Shading locates the dates on the original paths. The selected month below starts a new
                  investment.
                </Text>
              )}
            </Stack>
          </div>
        </Stack>
      </Card>
      <StartSensitivity
        portfolios={portfolios}
        budget={plans[0]}
        selected={window?.start}
        onSelect={(start, end) => setWindow(start && end ? { start, end } : undefined)}
      />
    </Stack>
  );
}
