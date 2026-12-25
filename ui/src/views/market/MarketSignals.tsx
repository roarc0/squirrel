import { MetricCard } from '../../components/MetricCard';
import type { MarketMetric } from './api';
import { Anchor, Badge, Group, Paper, Progress, SimpleGrid, Stack, Text } from '@mantine/core';
import { IconExternalLink, IconShieldCheck } from '@tabler/icons-react';

export function RiskSentimentDashboard({ metrics }: { metrics: MarketMetric[] }) {
  const riskScoreMetric = metrics.find(m => m.code === 'RISK_SENTIMENT_SCORE');
  const vixMetric = metrics.find(m => m.code === 'VOLATILITY_VIX');
  const hySpreadMetric = metrics.find(m => m.code === 'CREDIT_SPREAD_US_HY');
  const sp500Metric = metrics.find(m => m.code === 'EQUITY_SP500');

  if (!riskScoreMetric) return <Paper p="lg" withBorder>Risk sentiment unavailable</Paper>;

  const score = riskScoreMetric.value;
  const sentimentColor = score >= 70 ? 'teal' : score >= 40 ? 'blue' : 'orange';
  const sentimentLabel = score >= 70 ? 'Risk-On (Low Stress)' : score >= 40 ? 'Neutral / Balanced' : 'Risk-Off (Elevated Stress)';

  return (
    <Paper withBorder className="section-card" p="md">
      <Stack gap="md">
        <Group justify="space-between" align="flex-start">
          <Stack gap={2}>
            <Group gap="xs">
              <IconShieldCheck color={`var(--mantine-color-${sentimentColor}-6)`} size={22} />
              <Text fw={700} fz="lg">Risk Sentiment & Allocation</Text>
            </Group>
            <Text size="xs" c="dimmed">Volatility, high-yield spreads and drawdowns · Observed {riskScoreMetric.observed_on}</Text>
          </Stack>
          <Badge size="md" color={sentimentColor} variant="light">{sentimentLabel}</Badge>
        </Group>

        <SimpleGrid cols={{ base: 2, sm: 4 }}>
          <MetricCard label="Risk Index" value={score.toFixed(0) + ' / 100'} color={sentimentColor}
            detail={<Progress aria-label="Risk index" value={score} color={sentimentColor} size="xs" mt="xs" radius="xl" />} />
          <MetricCard label="VIX" value={vixMetric?.value.toFixed(1) ?? '—'}
            detail={vixMetric && (vixMetric.value > 20 ? 'Elevated' : 'Calm')} />
          <MetricCard label="US HY Spread" value={hySpreadMetric ? `${hySpreadMetric.value.toFixed(2)}%` : '—'}
            detail="OAS spread" />
          <MetricCard label="S&P 500 52W" detail="Drawdown"
            color={(sp500Metric?.distance_52w_high ?? 0) < -10 ? 'red' : 'dimmed'}
            value={sp500Metric?.distance_52w_high !== undefined ? `${sp500Metric.distance_52w_high.toFixed(1)}%` : '—'} />
        </SimpleGrid>

        <Stack gap={4}>
          <Text size="xs" fw={700} c="dimmed">Asset Allocation Context:</Text>
          <Group gap="xs">
            <Badge variant="dot" color="blue" size="xs">Cash: Benchmarked vs €STR & DFR</Badge>
            <Badge variant="dot" color="teal" size="xs">Bonds: Monitor 10Y–2Y spread</Badge>
            <Badge variant="dot" color="violet" size="xs">Equities: SMA200 trend</Badge>
            <Badge variant="dot" color="yellow" size="xs">Gold: Real rate hedge</Badge>
          </Group>
        </Stack>
      </Stack>
    </Paper>
  );
}

export function RecessionGaugeCard({ metrics }: { metrics: MarketMetric[] }) {
  const recessionScoreMetric = metrics.find(m => m.code === 'US_RECESSION_SCORE');
  const sahmMetric = metrics.find(m => m.code === 'SAHM_RULE');
  const probMetric = metrics.find(m => m.code === 'RECESSION_PROBABILITY');

  if (!recessionScoreMetric) return <Paper p="lg" withBorder>Recession score unavailable</Paper>;
  const score = recessionScoreMetric.value;
  const statusColor = score >= 60 ? 'orange' : score >= 40 ? 'yellow' : 'teal';
  const statusText = score >= 60 ? 'Recession Watch' : score >= 40 ? 'Neutral / Transition' : 'Expansion';
  const angle = (score / 100) * 180 - 90;

  return (
    <Paper withBorder className="section-card" p="md">
      <Stack gap="md">
        <Group justify="space-between" align="flex-start">
          <Stack gap={2}>
            <Text fw={700} fz="lg">Recession Score & Signals</Text>
            <Text size="xs" c="dimmed">Composite recession indicator tracking pre-recession signals.</Text>
          </Stack>
          <Anchor href="https://recessiondashboard.com/" target="_blank" rel="noreferrer" size="xs">
            recessiondashboard.com <IconExternalLink size={12} style={{ verticalAlign: 'middle' }} />
          </Anchor>
        </Group>

        <Group justify="center" align="center" gap="xl">
          <Stack align="center" gap={4} style={{ width: 190 }}>
            <svg viewBox="0 15 400 215" style={{ width: '100%', overflow: 'visible' }} role="img" aria-label={`Recession score ${score} out of 100`}>
              <defs>
                <linearGradient id="recessionDialGrad" x1="40" y1="0" x2="360" y2="0" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#22C55E" />
                  <stop offset="50%" stopColor="#F59E0B" />
                  <stop offset="100%" stopColor="#EF4444" />
                </linearGradient>
              </defs>
              <path d="M 40.00 200.00 A 160 160 0 0 1 360.00 200.00" fill="none" stroke="url(#recessionDialGrad)" strokeWidth="16" strokeLinecap="butt" />
              <line x1="30" y1="200" x2="14" y2="200" stroke="currentColor" strokeWidth="2" opacity="0.8" />
              <line x1="79.79" y1="79.79" x2="68.47" y2="68.47" stroke="currentColor" strokeWidth="2" opacity="0.8" />
              <line x1="200" y1="30" x2="200" y2="14" stroke="currentColor" strokeWidth="2" opacity="0.8" />
              <line x1="320.2" y1="79.79" x2="331.5" y2="68.47" stroke="currentColor" strokeWidth="2" opacity="0.8" />
              <line x1="370" y1="200" x2="386" y2="200" stroke="currentColor" strokeWidth="2" opacity="0.8" />
              <text x="40" y="228" textAnchor="middle" fill="currentColor" fontSize="11" fontWeight="600" opacity="0.6">EXPANSION</text>
              <text x="360" y="228" textAnchor="middle" fill="currentColor" fontSize="11" fontWeight="600" opacity="0.6">RECESSION</text>
              <g transform={`rotate(${angle} 200 200)`}>
                <line x1="200" y1="200" x2="200" y2="60" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
                <polygon points="200,50 193,66 207,66" fill="currentColor" />
              </g>
              <circle cx="200" cy="200" r="10" fill="currentColor" />
              <circle cx="200" cy="200" r="4" fill="var(--mantine-color-body)" />
            </svg>
          </Stack>

          <Stack gap={2} align="center">
            <Text fz="2.5rem" fw={900} lh={1} c={statusColor}>
              {score.toFixed(0)}
            </Text>
            <Badge color={statusColor} size="sm" variant="light">
              {statusText}
            </Badge>
            <Text size="xs" c="dimmed" mt={4}>Observed {recessionScoreMetric.observed_on}</Text>
          </Stack>
        </Group>

        <SimpleGrid cols={2}>
          <MetricCard label="Sahm Rule" value={sahmMetric ? `${sahmMetric.value.toFixed(2)}%` : '—'}
            detail={sahmMetric && <Badge color={sahmMetric.value >= 0.5 ? 'red' : 'teal'} size="xs" variant="dot">
              {sahmMetric.value >= 0.5 ? 'Triggered' : 'Normal'}
            </Badge>} />
          <MetricCard label="Recession Prob." value={probMetric ? `${probMetric.value.toFixed(2)}%` : '—'} />
        </SimpleGrid>
      </Stack>
    </Paper>
  );
}
