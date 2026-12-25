import { SimpleGrid, Text } from '@mantine/core';
import type { BacktestPortfolio } from '../../pb/v1/backtest_pb';
import type { MonthDetail } from './month';
import { MetricCard } from '../../components/MetricCard';
import { AnalysisChart } from './AnalysisChart';
import { colors, pct } from './format';

export function Drawdowns({ portfolio: p, interval }: { portfolio: BacktestPortfolio; interval?: MonthDetail }) {
  return (
    <>
      <Text size="sm" c="dimmed">
        Loss from the previous peak of the time-weighted index. Deposits do not conceal losses.
      </Text>
      <AnalysisChart
        title="Portfolio drawdowns"
        id="backtest-drawdown"
        interval={interval}
        dates={p.series.map((d) => d.date)}
        lines={[{ name: p.name, color: colors[0], values: p.series.map((d) => -d.drawdown) }]}
      />
      <SimpleGrid cols={{ base: 1, sm: 3 }}>
        <MetricCard label="Maximum drawdown" value={pct(p.maxDrawdown)} />
        <MetricCard label="Average drawdown · all observations" value={pct(p.averageDrawdown)} />
        <MetricCard label="Longest drawdown"
          value={`${p.longestDrawdownDays} days${p.longestDrawdownUnrecovered ? ' · unrecovered' : ''}`}
          detail={p.longestDrawdownStart && `${p.longestDrawdownStart} → ${p.longestDrawdownEnd}`} />
      </SimpleGrid>
    </>
  );
}
