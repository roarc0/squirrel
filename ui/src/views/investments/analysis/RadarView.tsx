import { useEffect, useState } from 'react';
import { Alert, Anchor, Box, Button, Group, Loader, Progress, SegmentedControl, SimpleGrid, Slider, Stack, Text } from '@mantine/core';
import { summaryClient, type Account } from '../../../api';
import type { GetGeoRadarResponse } from '../../../pb/v1/summary_pb.js';
import { money } from '../../../utils/format';
import { chipColor } from '../../../utils/visual';
import { breakdownRows, shareLabel, sourceURL } from './geoRadar';

const euros = (amount: bigint) => money(Number(amount), 'EUR');

function ExposureRows({ rows }: {
  rows: { name: string; detail?: string; valueMinor: bigint; percentage: number }[];
}) {
  return (
    <Stack gap="xs">
      {rows.map(({ name, detail, valueMinor, percentage }) => (
        <Box key={name + '/' + detail}>
          <Group gap={6} align="baseline">
            <Text size="sm" fw={600} style={{ flex: '1 1 80px' }}>{name}</Text>
            <Text size="sm">{euros(valueMinor)}</Text>
            <Text size="sm" fw={650} ta="right" miw={55}>{shareLabel(percentage)}</Text>
          </Group>
          {detail && <Text size="xs" c="dimmed">{detail}</Text>}
          {percentage > 0 && percentage <= 100 && (
            <Progress size={4} mt={4} color={chipColor(name)} value={percentage} aria-label={name} />
          )}
        </Box>
      ))}
    </Stack>
  );
}

export function RadarView({ accounts }: { accounts: Account[] }) {
  const [scope, setScope] = useState('Investments only');
  return (
    <Stack gap="sm" style={{ fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}>
      <SegmentedControl size="xs" aria-label="Valuation scope" value={scope} onChange={setScope}
        data={['Investments only', 'Include cash']} />
      <RadarReport key={scope} accounts={accounts} includeCash={scope === 'Include cash'} />
    </Stack>
  );
}

function RadarReport({ includeCash, accounts }: { includeCash: boolean; accounts: Account[] }) {
  const [data, setData] = useState<GetGeoRadarResponse>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [shift, setShift] = useState(0);
  const [view, setView] = useState('Regions');

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setData(undefined);
    setError('');
    summaryClient.getGeoRadar({ includeCash }, { signal }).then(result => {
      if (!signal.aborted) setData(result);
    }).catch(cause => {
      if (!signal.aborted) setError(cause instanceof Error ? cause.message : String(cause));
    });
    return () => controller.abort();
  }, [includeCash, retry, accounts]);

  if (error) return (
    <Alert color="red" title="Could not load exposure">
      <Text size="sm">{error}</Text>
      <Button size="compact-sm" mt="xs" onClick={() => { setError(''); setRetry(n => n + 1); }}>Retry</Button>
    </Alert>
  );
  if (!data) return <Group role="status" gap="xs"><Loader size="xs" /><Text size="sm">Loading exposure…</Text></Group>;

  const rate = data.currentEurUsdRate;
  const rateUrl = sourceURL(data.currentEurUsdSourceUrl, 'ecb.europa.eu');
  const usd = data.currencies.find(c => c.currency === 'USD' && !c.isHedged && c.valueMinor > 0n);
  const currencyRows = data.currencies.map(c => ({
    ...c,
    name: (c.currency === 'UNKNOWN' ? 'Unknown' : c.currency) + (c.isHedged ? ' · Hedged' : ''),
    detail: c.currency === 'UNKNOWN'
      ? (c.isHedged ? 'Hedge currency unspecified' : 'Currency weights unavailable')
      : c.fxImpact5pctMinor > 0n ? `±5% change · ±${euros(c.fxImpact5pctMinor)}` : undefined,
  }));
  const breakdown = breakdownRows(data, view);
  const currencies = new Set(data.currencies.filter(c => c.currency !== 'UNKNOWN').map(c => c.currency));
  const countries = data.countries.filter(c => c.countryCode !== 'OTHER' && c.countryCode !== 'UNKNOWN');
  const methodology = data.diagnostics.find(d => d.id === 'geo-coverage');

  return (
    <>
      {data.diagnostics.filter(d => d.id !== 'geo-coverage').map(d => (
        <Alert key={d.id} title={d.title} color={d.severity === 'info' ? 'blue' : 'orange'} p="xs">{d.message}</Alert>
      ))}
      {Number.isFinite(rate) && rate > 0 && (
        <Text size="xs" c="dimmed">
          EUR/USD {rate.toFixed(4)} · {data.currentEurUsdObservedOn || 'Observation date unknown'}
          {rateUrl && <> · <Anchor size="xs" href={rateUrl} target="_blank" rel="noreferrer">ECB source</Anchor></>}
        </Text>
      )}
      {!currencyRows.length ? <Text size="sm" c="dimmed">No value available for this selection.</Text> : (
        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="xl" verticalSpacing="lg">
          <Stack gap="xs">
            <Text fw={650} size="sm">Currency estimates</Text>
            <Text size="xs" c="dimmed">
              Equity currencies approximate country weights. Shares cover assets with a euro valuation.
            </Text>
            <ExposureRows rows={currencyRows} />
            {usd && (
              <Stack mt="xs" gap="xs">
                <Group justify="space-between" gap={4}>
                  <Text size="sm" fw={600}>USD change · {shift > 0 ? '+' : ''}{shift}%</Text>
                  <Text size="sm" fw={650} aria-live="polite">
                    {money(Number(usd.valueMinor) * shift / 100, 'EUR')}
                  </Text>
                </Group>
                <Slider thumbLabel="USD change against EUR (%)" value={shift} onChange={setShift}
                  thumbValueText={`${shift}%`} min={-15} max={15} step={1} startPointValue={0} mx={8}
                  marks={[-10, 0, 10].map(value => ({ value, label: `${value}%` }))} mb="md" />
                <Text size="xs" c="dimmed">Estimated impact on unhedged USD exposure{includeCash && ', including USD cash'}. Other prices stay fixed.</Text>
              </Stack>
            )}
          </Stack>
          <Stack gap="xs">
            <SegmentedControl size="xs" aria-label="Exposure breakdown" value={view} onChange={setView}
              data={['Regions', 'Countries', 'Sectors']} />
            {breakdown.length > 0 && <Text size="xs" c="dimmed">
              {view === 'Sectors'
                ? `Published weights cover ${shareLabel(data.sectorCoveragePct)} of included investments, excluding cash. Missing weights stay unassigned.`
                : `Published country weights and static index estimates.${includeCash ? ' Cash geography is unknown.' : ''}`}
            </Text>}
            {breakdown.length ? <ExposureRows rows={breakdown} /> : <Text size="sm">No breakdown available.</Text>}
          </Stack>
        </SimpleGrid>
      )}
      {(methodology || data.sources.length > 0) && (
        <Box component="details" fz="sm">
          <summary style={{ cursor: 'pointer' }}>Method &amp; sources</summary>
          <Text size="xs" mt="xs">Named countries · {countries.length} · Identified currencies · {currencies.size}</Text>
          {methodology && <Text size="xs" c="dimmed" mt="xs">{methodology.message}</Text>}
          {data.sources.map(s => {
            const url = sourceURL(s.sourceUrl, 'justetf.com');
            const name = s.name || s.isin;
            return (
              <Text key={s.isin} size="xs" mt="xs">
                {url ? <Anchor size="xs" href={url} target="_blank" rel="noreferrer">{name}</Anchor> : name}
                {s.isin && s.name && ` · ${s.isin}`} · {s.asOf || 'Reporting date unknown'}
              </Text>
            );
          })}
        </Box>
      )}
    </>
  );
}
