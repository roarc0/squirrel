import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Anchor, Badge, Button, Card, Group, Loader, Paper, SimpleGrid, Stack, Text } from '@mantine/core';
import { IconActivity, IconArrowDownRight, IconArrowUpRight, IconExternalLink, IconRefresh } from '@tabler/icons-react';
import { notifications } from '@mantine/notifications';

import { refreshReferenceRates, type ReferenceRate } from '../../api';
import { getMarketContext, type MarketContext, type MarketMetric, type MarketObservation } from './api';
import { SectionHeader } from '../../components/SectionHeader';
import { errorMessage } from '../../utils/errorMessage';
import { LoadError } from '../../components/LoadError';
import { ViewShell } from '../../components/ViewShell';

import { MarketChart } from './MarketChart';
import { RiskSentimentDashboard, RecessionGaugeCard } from './MarketSignals';

const policySource = 'https://data.ecb.europa.eu/main-figures/ecb-interest-rates-and-exchange-rates/key-ecb-interest-rates';

const sections = [
  { category: 'policy_rates', title: 'ECB Policy Rates', subtitle: 'The three rates used to steer euro-area monetary policy.' },
  { category: 'money_market', title: 'Money Market', subtitle: '€STR overnight and compounded wholesale euro borrowing benchmarks.' },
  { category: 'cash_benchmarks', title: 'Cash Benchmarks', subtitle: 'Average rates paid to Italian households on bank deposits.' },
  { category: 'yield_curves', title: 'Yield Curves & Term Spreads', subtitle: 'Euro AAA and US Treasury yield curves across 2Y, 5Y, 10Y, and 30Y maturities with 10Y–2Y spreads.' },
  { category: 'sovereign_bonds', title: 'Sovereign Bonds', subtitle: '10-year Italian & German sovereign yields and the BTP–Bund spread.' },
  { category: 'inflation', title: 'Consumer Inflation (HICP)', subtitle: 'Annual harmonised consumer-price index changes for Italy and the euro area.' },
  { category: 'inflation_expectations', title: 'Inflation Expectations', subtitle: 'US forward inflation expectations and five- and ten-year breakeven rates.' },
  { category: 'real_rates', title: 'Real Interest Rates', subtitle: 'US ten-year Treasury inflation-protected securities.' },
  { category: 'credit_spreads', title: 'Credit Spreads', subtitle: 'Option-adjusted credit spreads for EUR & US Investment-Grade and High-Yield corporate bonds.' },
  { category: 'equity_market', title: 'Equity Markets & Valuations', subtitle: 'Major global indices, 1Y returns, 52-week high distances, 200-day moving averages, and valuation ratios.' },
  { category: 'volatility', title: 'Market Volatility', subtitle: 'Cboe Volatility Index (VIX).' },
  { category: 'economic_cycle', title: 'Economic Cycle & Recession Indicators', subtitle: 'Recession risk scores, Sahm Rule, unemployment rates, GDP growth, and industrial production.' },
  { category: 'financial_conditions', title: 'Financial Conditions & Stress', subtitle: 'Chicago Fed Financial Conditions Index and St. Louis Fed Financial Stress Index.' },
  { category: 'commodities_fx', title: 'Commodities & Foreign Exchange', subtitle: 'Gold, Brent crude oil, global commodity index, EUR/USD rate, and Euro Effective Exchange Rate.' },
];

export function MarketContextView({ rates, reload }: { rates: ReferenceRate[]; reload: () => Promise<void> }) {
  const [market, setMarket] = useState<MarketContext>();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (refreshPolicyRates = false) => {
    if (refreshPolicyRates) setRefreshing(true);
    else setLoading(true);
    setError('');
    let failure = 'Could not refresh market data';
    try {
      const next = await getMarketContext('max', refreshPolicyRates);
      setMarket(next);
      if (refreshPolicyRates) {
        failure = 'Could not refresh reference rates';
        await refreshReferenceRates();
        await reload();
        if (!next.warnings.length) notifications.show({ color: 'teal', message: 'Market context updated' });
      }
    } catch (cause) {
      setError(refreshPolicyRates ? failure + '. ' + errorMessage(cause) : errorMessage(cause));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [reload]);

  useEffect(() => { void load(); }, [load]);

  const allMetrics = useMemo(() => [
    ...rates.map(rate => ({
      code: rate.code,
      label: rate.label,
      category: 'policy_rates',
      value: rate.rate_bps / 100,
      unit: '%',
      observed_on: rate.observed_on,
      source_url: policySource,
    })),
    ...(market?.metrics ?? []),
  ], [market, rates]);

  return (
    <ViewShell error={market && error} onCloseError={() => setError('')}>
      <SectionHeader
        title="Market Context"
        subtitle="Official public benchmarks that put cash, yield curves, real rates, equities, and diversifiers in context."
        badge={<Badge color="blue" variant="light" leftSection={<IconActivity size={12} />}>ECB & FRED Data</Badge>}
        actions={<Button leftSection={<IconRefresh size={16} />} loading={refreshing} disabled={loading} onClick={() => void load(true)}>Refresh all</Button>}
      />
      {error && !market && <LoadError title="Could not load market context" message={error} retry={() => void load()} />}
      {market && market.warnings.length > 0 && <Alert color="yellow" title="Some sources were unavailable">{market.warnings.join(' · ')}</Alert>}
      {loading && <Paper withBorder radius="lg" p="xl"><Group justify="center" role="status"><Loader size="sm" /><Text c="dimmed">Collecting market context…</Text></Group></Paper>}
      {(market || rates.length > 0) && (
        <Stack gap="xl">
          {market && <SimpleGrid cols={{ base: 1, lg: 2 }}>
            <RiskSentimentDashboard metrics={allMetrics} />
            <RecessionGaugeCard metrics={allMetrics} />
          </SimpleGrid>}

          {sections.map(section => (
            <MetricSection key={section.category} {...section} metrics={allMetrics.filter(metric => metric.category === section.category)} observations={market?.observations ?? []} />
          ))}
        </Stack>
      )}
    </ViewShell>
  );
}

function MetricSection({ category, title, subtitle, metrics, observations }: { category: string; title: string; subtitle: string; metrics: MarketMetric[]; observations: MarketObservation[] }) {
  if (metrics.length === 0) return null;
  const source = metrics[0].source_url;

  return (
    <Stack gap="sm">
      <SectionHeader
        title={title}
        subtitle={subtitle}
        order={3}
        actions={<Anchor href={source} target="_blank" rel="noreferrer" size="sm">Source <IconExternalLink size={13} style={{ verticalAlign: 'middle' }} /></Anchor>}
      />

      {category === 'equity_market' ? (
        <EquityMarketCards metrics={metrics} />
      ) : (
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }}>
          {metrics.map(metric => (
            <Card key={metric.code} withBorder className="metric" p="md">
              <Stack gap={4}>
                <Text size="sm" fw={650}>{metric.label}</Text>
                <Text fz="1.6rem" fw={750} lh={1.2}>{formatMetric(metric)}</Text>
                <Text size="xs" c="dimmed">Observed {metric.observed_on}</Text>
              </Stack>
            </Card>
          ))}
        </SimpleGrid>
      )}

      {/* Specific Section Charts */}
      {category === 'policy_rates' && (
        <MarketChart
          title="Policy rates history"
          definitions={[
            { code: 'DFR', label: 'Deposit Facility', color: 'blue' },
            { code: 'MRR_FR', label: 'Main Refinancing', color: 'teal' },
            { code: 'MLFR', label: 'Marginal Lending', color: 'violet' },
          ]}
          observations={observations}
        />
      )}
      {category === 'money_market' && (
        <MarketChart
          title="Money market history"
          definitions={[
            { code: 'EU000A2X2A25.WT', label: '€STR overnight', color: 'blue' },
            { code: 'EU000A2QQF24.CR', label: '1M compounded', color: 'teal' },
            { code: 'EU000A2QQF32.CR', label: '3M compounded', color: 'violet' },
          ]}
          observations={observations}
        />
      )}
      {category === 'yield_curves' && (
        <SimpleGrid cols={{ base: 1, lg: 2 }}>
          <MarketChart
            title="Euro AAA Yield Curve"
            definitions={[
              { code: 'YIELD_EUR_2Y', label: 'Euro 2Y', color: 'cyan' },
              { code: 'YIELD_EUR_5Y', label: 'Euro 5Y', color: 'blue' },
              { code: 'YIELD_EUR_10Y', label: 'Euro 10Y', color: 'teal' },
              { code: 'YIELD_EUR_30Y', label: 'Euro 30Y', color: 'violet' },
            ]}
            observations={observations}
          />
          <MarketChart
            title="US Treasury Yield Curve"
            definitions={[
              { code: 'YIELD_US_2Y', label: 'US 2Y', color: 'cyan' },
              { code: 'YIELD_US_5Y', label: 'US 5Y', color: 'blue' },
              { code: 'YIELD_US_10Y', label: 'US 10Y', color: 'teal' },
              { code: 'YIELD_US_30Y', label: 'US 30Y', color: 'violet' },
            ]}
            observations={observations}
          />
        </SimpleGrid>
      )}
      {category === 'sovereign_bonds' && (
        <SimpleGrid cols={{ base: 1, lg: 2 }}>
          <MarketChart
            title="10-year government yields"
            definitions={[
              { code: 'YIELD_10Y_IT', label: 'Italy 10Y', color: 'blue' },
              { code: 'YIELD_10Y_DE', label: 'Germany 10Y', color: 'teal' },
            ]}
            observations={observations}
          />
          <MarketChart
            title="Italy–Germany 10-year spread"
            definitions={[
              { code: 'SPREAD_IT_DE_10Y', label: 'BTP–Bund spread', color: 'orange', unit: 'bps' },
            ]}
            observations={observations}
            valueUnit="bps"
          />
        </SimpleGrid>
      )}
      {category === 'inflation' && (
        <MarketChart
          title="Inflation history"
          definitions={[
            { code: 'HICP_IT', label: 'Italy', color: 'blue' },
            { code: 'HICP_U2', label: 'Euro area', color: 'teal' },
          ]}
          observations={observations}
          showZeroBaseline
        />
      )}
      {category === 'inflation_expectations' && (
        <MarketChart
          title="Inflation expectations history"
          definitions={[
            { code: 'INFL_EXP_US_5Y5Y', label: 'US 5Y5Y', color: 'blue' },
            { code: 'INFL_EXP_US_5Y', label: 'US 5Y Breakeven', color: 'cyan' },
            { code: 'INFL_EXP_US_10Y', label: 'US 10Y Breakeven', color: 'teal' },
          ]}
          observations={observations}
        />
      )}
      {category === 'real_rates' && (
        <MarketChart
          title="Real rates history"
          definitions={[
            { code: 'REAL_RATE_US_10Y', label: 'US 10Y TIPS Real Rate', color: 'blue' },
          ]}
          observations={observations}
          showZeroBaseline
        />
      )}
      {category === 'credit_spreads' && (
        <MarketChart
          title="Corporate credit spreads history"
          definitions={[
            { code: 'CREDIT_SPREAD_US_HY', label: 'US High Yield', color: 'orange' },
            { code: 'CREDIT_SPREAD_EUR_HY', label: 'Euro High Yield', color: 'red' },
            { code: 'CREDIT_SPREAD_US_IG', label: 'US Investment Grade', color: 'blue' },
          ]}
          observations={observations}
        />
      )}
      {category === 'equity_market' && (
        <MarketChart
          title="Global major equity indices history"
          definitions={[
            { code: 'EQUITY_SP500', label: 'S&P 500', color: 'blue' },
            { code: 'EQUITY_STOXX50', label: 'Euro Stoxx 50', color: 'teal' },
            { code: 'EQUITY_DAX', label: 'DAX', color: 'cyan' },
            { code: 'EQUITY_FTSEMIB', label: 'FTSE MIB', color: 'violet' },
          ]}
          observations={observations}
          valueUnit="pt"
        />
      )}
      {category === 'volatility' && (
        <MarketChart
          title="VIX history"
          definitions={[
            { code: 'VOLATILITY_VIX', label: 'CBOE VIX', color: 'red' },
          ]}
          observations={observations}
          valueUnit="pts"
        />
      )}
      {category === 'economic_cycle' && (
        <MarketChart
          title="Sahm Rule & Recession Probabilities"
          definitions={[
            { code: 'SAHM_RULE', label: 'Sahm Rule Indicator', color: 'orange' },
            { code: 'RECESSION_PROBABILITY', label: 'Smoothed Recession Prob %', color: 'red' },
          ]}
          observations={observations}
        />
      )}
      {category === 'commodities_fx' && (
        <SimpleGrid cols={{ base: 1, lg: 2 }}>
          <MarketChart
            title="Gold & Crude Oil history"
            definitions={[
              { code: 'COMMODITY_GOLD', label: 'Gold futures (USD/oz)', color: 'yellow' },
              { code: 'COMMODITY_BRENT', label: 'Brent Oil (USD/bbl)', color: 'orange' },
            ]}
            observations={observations}
          />
          <MarketChart
            title="EUR/USD exchange rate history"
            definitions={[
              { code: 'FX_EURUSD', label: 'EUR / USD', color: 'blue' },
            ]}
            observations={observations}
          />
        </SimpleGrid>
      )}
    </Stack>
  );
}

function EquityMarketCards({ metrics }: { metrics: MarketMetric[] }) {
  return (
    <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }}>
      {metrics.map(metric => {
        const isUp = (metric.change_1y ?? 0) >= 0;
        return (
          <Card key={metric.code} withBorder className="metric" p="md">
            <Stack gap="xs">
              <Group justify="space-between" align="flex-start">
                <Text size="sm" fw={650}>{metric.label}</Text>
                {metric.change_1y !== undefined && (
                  <Badge color={isUp ? 'teal' : 'red'} variant="light" leftSection={isUp ? <IconArrowUpRight size={12} /> : <IconArrowDownRight size={12} />}>
                    {metric.change_1y > 0 ? `+${metric.change_1y.toFixed(1)}%` : `${metric.change_1y.toFixed(1)}%`} 1Y
                  </Badge>
                )}
              </Group>

              <Text fz="1.6rem" fw={750} lh={1.2}>{metric.value.toLocaleString(undefined, { maximumFractionDigits: 1 })}</Text>

              {metric.distance_52w_high !== undefined && (
                <Group justify="space-between" mt={4}>
                  <Text size="xs" c="dimmed">From 52W High:</Text>
                  <Text size="xs" fw={700} c={metric.distance_52w_high < -10 ? 'red' : 'dimmed'}>
                    {metric.distance_52w_high.toFixed(1)}%
                  </Text>
                </Group>
              )}

              {metric.sma_200 !== undefined && (
                <Group justify="space-between">
                  <Text size="xs" c="dimmed">200-Day SMA:</Text>
                  <Text size="xs" fw={700}>
                    {metric.sma_200.toLocaleString(undefined, { maximumFractionDigits: 1 })}
                  </Text>
                </Group>
              )}

              <Text size="xs" c="dimmed">Observed {metric.observed_on}</Text>
            </Stack>
          </Card>
        );
      })}
    </SimpleGrid>
  );
}

function formatMetric(metric: MarketMetric): string {
  if (metric.unit === 'bps') return `${metric.value.toFixed(1)} bps`;
  if (metric.unit === 'pt') return metric.value.toLocaleString(undefined, { maximumFractionDigits: 1 });
  if (metric.unit === '/100') return `${metric.value.toFixed(0)}/100`;
  return `${metric.value.toFixed(2)}${metric.unit}`;
}
