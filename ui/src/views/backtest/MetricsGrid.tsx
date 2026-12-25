import { SimpleGrid } from '@mantine/core';
import { MetricCard } from '../../components/MetricCard';
import type { BacktestPortfolio } from '../../pb/v1/backtest_pb';
import { riskMetrics } from '../../utils/riskMetrics';
import { pct } from './format';

export function MetricsGrid({ portfolio: p }: { portfolio: BacktestPortfolio }) {
  const risk = riskMetrics(p.metrics, p.maxDrawdown);
  const cards = [
    risk.cagr, risk.volatility, risk.sharpe, risk.sortino, risk.calmar, risk.ulcer, risk.drawdown,
    {
      label: 'VaR 95% · monthly', value: pct(p.monthlyVar95),
      help: `Historical 5th-percentile loss across ${p.completeMonths} full months. Needs 12 months. Small samples make tail estimates imprecise.`,
    },
    {
      label: 'VaR 99% · monthly', value: pct(p.monthlyVar99),
      help: 'Historical 1st-percentile loss, using the same complete-month sample and linear interpolation.',
    },
    {
      label: 'Positive months', value: pct(p.positiveMonths),
      help: `Fraction of ${p.completeMonths} complete months with a strictly positive return.`,
    },
    risk.downside,
    {
      label: 'Investor XIRR', value: pct(p.xirr),
      help: 'Annualized money-weighted return including the timing of your deposits. Needs one year.',
    },
  ];
  return (
    <SimpleGrid cols={{ base: 2, sm: 3, lg: 6 }} spacing="xs">
      {cards.map(({ label, value, help }) => (
        <MetricCard key={label} label={label} value={value} help={help} />
      ))}
    </SimpleGrid>
  );
}
