import { useCallback } from 'react';
import { Alert, Badge, Group, SimpleGrid, Skeleton, Stack, Text } from '@mantine/core';
import { instrumentClient } from '../api';
import { MetricCard } from './MetricCard';
import { riskMetrics } from '../utils/riskMetrics';
import { LoadError } from './LoadError';
import { useRead } from '../hooks/useRead';

// The parent keys this panel by instrument, actual chart bounds and refresh time,
// so a previous window's values are never displayed beneath a new selection.
export function InstrumentRiskMetrics({ isin, startDate, endDate }: {
  isin: string;
  startDate: string;
  endDate: string;
}) {
  const read = useCallback((signal: AbortSignal) =>
    instrumentClient.getInstrumentRiskMetrics({ isin, startDate, endDate }, { signal }), [isin, startDate, endDate]);
  const { data: result, error, retry } = useRead(read);

  const m = result?.metrics;
  const cards = Object.values(riskMetrics(m));

  return (
    <Stack gap="sm" mt="sm" pt="md" style={{ borderTop: '1px solid var(--mantine-color-default-border)' }}>
      <Group justify="space-between" gap="xs">
        <Text fw={600}>Risk &amp; return</Text>
        <Badge variant="light" color="gray">Selected chart period</Badge>
      </Group>
      {error ? (
        <LoadError title="Could not calculate risk metrics" message={error} retry={retry} />
      ) : !result ? (
        <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="sm" aria-label="Loading risk metrics" aria-busy="true">
          {cards.map(card => <Skeleton key={card.label} height={112} radius="sm" />)}
        </SimpleGrid>
      ) : (
        <>
          <Text size="xs" c="dimmed">
            {result.startDate && `${result.startDate} – ${result.endDate} · `}
            {result.pointCount.toLocaleString()} observations · {result.currency} total return, dividends included
          </Text>
          {result.note && <Alert color="gray" variant="light">{result.note}</Alert>}
          {m && (
            <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="sm">
              {cards.map(({ label, value, detail }) => (
                <MetricCard key={label} label={label} value={value} detail={detail} />
              ))}
            </SimpleGrid>
          )}
          <Text size="xs" c="dimmed">
            Risk-free rate {(result.riskFreeRate * 100).toFixed(1)}% · Target return {(result.targetReturn * 100).toFixed(1)}% per year (assumptions)
            {' · '}Calendar-day sampling, {result.periodsPerYear} periods/year
          </Text>
          <details>
            <summary style={{ cursor: 'pointer', fontSize: 12 }}>How these are calculated</summary>
            <Text size="xs" c="dimmed" mt="xs">
              Simple daily returns from the saved justETF series, including unchanged weekends.
              Volatility uses sample standard deviation. Sharpe uses the arithmetic mean excess return;
              Sortino uses the mean return above target and squared shortfalls averaged over all returns.
              Both use square-root annualization, an estimate rather than a forecast.
              CAGR uses actual elapsed time. Calmar uses this selected window (traditionally three years).
              Drawdowns start at the first observation in this window; losses are shown as positive percentages.
              Ulcer index is not annualized. Missing dates or fewer than 30 daily returns make metrics unavailable.
              Ratios with a zero denominator are shown as a dash. These describe the instrument, before your personal taxes or trading costs.
            </Text>
          </details>
        </>
      )}
    </Stack>
  );
}
