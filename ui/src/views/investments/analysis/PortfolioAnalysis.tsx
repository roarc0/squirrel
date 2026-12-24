import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Anchor, Box, Button, Card, Group, NativeSelect, Progress, SegmentedControl, SimpleGrid, Stack, Text, Title } from '@mantine/core';
import { IconChevronDown, IconChevronRight, IconRefresh } from '@tabler/icons-react';
import { summaryClient, type Account, type Holding, type Instrument } from '../../../api';
import { SectionHeader } from '../../../components/SectionHeader';
import { useQueryParam } from '../../../hooks/useQueryParam';
import type { FundComposition } from '../../../pb/v1/summary_pb.js';
import { money, relativeDate } from '../../../utils/format';
import { shareLabel, sourceURL } from './geoRadar';
import { RadarView } from './RadarView';
import { useRefreshInstrument } from '../useRefreshInstrument';
import { coverageReason, exposure, positions, reportDate, type Dimension } from './analysis';
import { ExposureBar, fundColor } from './ExposureBar';
import { CoverageNote, ExposureCoverage } from './ExposureCoverage';
import { Overlap } from './Overlap';
import { ProfileRefresh } from './ProfileRefresh';
import { profileQueue } from './refresh';
import { SecurityBreakdown } from './SecurityBreakdown';

export default function PortfolioAnalysis({ accounts, holdings, allAccounts, allHoldings, instruments, canRefresh, reload, onOpenDetail }: {
  accounts: Account[];
  holdings: Holding[];
  allAccounts: Account[];
  allHoldings: Holding[];
  instruments: Instrument[];
  canRefresh: boolean;
  reload: (opts?: { refreshInstruments?: boolean }) => Promise<void>;
  onOpenDetail: (isin: string) => void;
}) {
  const [profiles, setProfiles] = useState<FundComposition[]>();
  const [error, setError] = useState('');
  const [selected, setSelected] = useState('');
  const [selectedDimension, setDimension] = useState<Dimension>();
  const [mode, setMode] = useState('Total');
  const [highlight, setHighlight] = useState<number>();
  const [scenario, setScenario] = useState('Now');
  const [radar, setRadar] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useQueryParam('isin');
  const isin = /^[A-Z]{2}[A-Z0-9]{9}\d$/i.test(query) ? query.toUpperCase() : '';
  const linked = useRef(!!isin);
  const target = useRef<HTMLDivElement>(null);
  const { refreshingISIN, refreshInstrument } = useRefreshInstrument(reload);
  const [batchBusy, setBatchBusy] = useState(false);
  // Background refresh replaces the catalog after each ETF. Only reload for owned profiles.
  const owned = useMemo(() => {
    const ids = new Set(allHoldings.map(h => h.instrument_id));
    return instruments.filter(i => ids.has(i.id));
  }, [allHoldings, instruments]);
  const queue = profileQueue(allHoldings, owned, profiles ?? []);
  const catalog = new Map(owned.map(i => [i.id, i]));
  const revision = owned.map(i => i.id + '/' + i.refreshed_at).sort().join(',');
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setError('');
    setProfiles(undefined);
    summaryClient.listFundCompositions({}, { signal }).then(res => {
      if (!signal.aborted) setProfiles(res.funds);
    }).catch(cause => {
      if (!signal.aborted) setError(cause instanceof Error ? cause.message : String(cause));
    });
    return () => controller.abort();
  }, [allHoldings, revision]);

  const held = new Set(holdings.map(h => h.account_id));
  const currencies = [...new Set(accounts.filter(a => !a.archived && (held.has(a.id) || a.pac_amount_minor)).map(a => a.currency))].sort();
  const currency = currencies.includes(selected) ? selected : currencies[0] ?? '';
  const format = (amount: number) => money(Math.round(amount), currency);
  const portfolio = positions(accounts, holdings, currency, profiles ?? []);
  const { funds, monthly, remaining, now, pac } = portfolio;
  const projected = !!pac && scenario === 'After next PAC';
  const securities = exposure(funds, 'holdings', projected, true);
  const dimension = selectedDimension ?? (isin || securities.rows.length || !funds.some(f => f.countries.size) ? 'holdings' : 'countries');
  const { rows, unknown, unknownSources, total } = dimension === 'holdings' ? securities : exposure(funds, dimension, projected, true);
  const gaps = new Map(unknownSources.map(source => [source.fund.id, source]));
  const split = mode === 'By fund';
  const highlighted = split ? funds.find(f => f.id === highlight) : undefined;
  const bar = { total, dimension, format, funds, highlighted, onHighlight: split ? setHighlight : undefined };
  const share = (amount: number) => shareLabel(100 * amount / total);
  const largest = Math.max(0, ...funds.map(f => f.now + (projected ? f.pac : 0)));
  const traced = dimension === 'holdings' ? isin : '';
  const preview = rows.filter((r, i) => i < 8 || r.key === traced);
  const breakdown = traced && <SecurityBreakdown portfolio={portfolio} currency={currency} isin={traced} />;
  useEffect(() => {
    if (linked.current && target.current) {
      target.current.scrollIntoView({ block: 'start' });
      linked.current = false;
    }
  }, [profiles, error, traced]);

  return (
    <Stack gap="md" style={{ fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}>
      <SectionHeader title="Portfolio Analysis" subtitle="Selected accounts, grouped by ISIN and shown one currency at a time."
        actions={<>
          {currencies.length > 1 && <SegmentedControl aria-label="Account currency" size="xs" data={currencies}
            value={currency} onChange={value => { setSelected(value); setScenario('Now'); }} />}
          <Button size="xs" variant="light" aria-expanded={radar} onClick={() => setRadar(!radar)}>Geo &amp; FX Radar</Button>
        </>} />
      {canRefresh && queue.length > 0 && <ProfileRefresh queue={queue}
        disabled={batchBusy || !!refreshingISIN || (!profiles && !error)} onBusyChange={setBatchBusy} reload={reload} />}
      {radar && <Card withBorder radius="md" className="section-card">
        <Title order={3} mb="sm">Geo &amp; FX Radar · All accounts in EUR</Title>
        <Text size="xs" c="dimmed" mb="sm">Current values only. The currency and PAC controls below do not affect this report.</Text>
        <RadarView key={revision} accounts={allAccounts} />
      </Card>}
      {!funds.length ? <Text c="dimmed">No positions in {currency || 'active accounts'}. Add a position in Holdings &amp; PAC to see its exposure.</Text> : <>
        <Card withBorder radius="md" className="section-card">
          <Group justify="space-between">
            <Text size="sm" fw={600}>{currency} · Cash excluded</Text>
            {pac > 0 && <SegmentedControl size="xs" aria-label="PAC scenario" data={['Now', 'After next PAC']} value={scenario} onChange={setScenario} />}
          </Group>
          <SimpleGrid cols={{base: 2, sm: 4}} my="sm">
            {[
              [projected ? 'Projected value' : 'Market value', format(total)],
              ['Largest position', share(largest)],
              ['Assigned PAC', monthly ? format(pac) : '—'],
              ['Positions', String(funds.length)],
            ].map(([label, value]) => <Box key={label}>
              <Text c="dimmed" size="xs">{label}</Text>
              <Text size="xl" fw={700}>{value}</Text>
            </Box>)}
          </SimpleGrid>
          <Text size="xs" c="dimmed">
            {monthly ? <>{pac > 0 && 'The preview adds assigned monthly contributions at unchanged prices. '} {remaining > 0 && `${format(remaining)} unassigned.`}</>
              : 'Preview unavailable. Check for non-monthly schedules or allocations over 100%.'}
          </Text>
          <ExposureCoverage dimension={dimension} total={total} unknown={profiles ? unknown : undefined} format={format}
            onChange={value => { setDimension(value); setExpanded(false); setQuery(''); }} />
        </Card>
        {error && <Alert color="orange" title="Could not load fund breakdowns">{error}
          <Button ml="xs" size="compact-xs" onClick={() => void reload()}>Retry</Button>
        </Alert>}
        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md" style={{ alignItems: 'start' }}>
          <Card withBorder radius="md" className="section-card">
            <Title order={3}>Allocation</Title>
            <Text size="xs" c="dimmed" mt={4}>Refresh can retrieve a missing ETF profile. If the fund reports only its largest holdings, the rest stays unknown.</Text>
            <Stack gap="md" mt="md">
              {funds.map((f, index) => {
                const value = f.now + (projected ? f.pac : 0);
                const date = reportDate(f.profile, dimension);
                const item = catalog.get(f.id);
                const refreshed = item?.data_status === 'enriched' && Number.isFinite(Date.parse(item.refreshed_at ?? '')) ? item.refreshed_at : undefined;
                const gap = gaps.get(f.id);
                const url = sourceURL(f.profile?.sourceUrl ?? '', 'justetf.com');
                const status = f.stock && dimension === 'holdings' ? 'Direct holding'
                  : !profiles ? (error ? 'Unavailable' : 'Loading…')
                  : !f.profile?.[dimension].length ? ''
                  : date ? `Reported ${date} · ${relativeDate(date)}` : 'Report date unknown';
                const details = [status, refreshed ? 'Fetched ' + refreshed.slice(0, 10) : !f.stock && f.profile && 'Fetch date unknown',
                  monthly && f.pac > 0 && '+' + format(f.pac) + ' PAC'].filter(Boolean).join(' · ');
                return <Box key={f.id}>
                  <Group gap={6} align="start" wrap="nowrap">
                    <Text size="xs" c="dimmed" mt={2}>#{index + 1}</Text>
                    <Box flex={1}>
                      <Anchor component="button" ta="left" size="sm" fw={600} onClick={() => onOpenDetail(f.isin)}>{f.name}</Anchor>
                      <Text size="xs" c="dimmed">{f.isin} · {f.accounts.map(a => a.name).join(', ')}</Text>
                    </Box>
                    <Box ta="right">
                      <Text size="sm" fw={650}>{format(value)}</Text>
                      <Text size="xs">{projected && now > 0 && `${shareLabel(100 * f.now / now)} → `}{share(value)}</Text>
                    </Box>
                  </Group>
                  <Progress color={split ? fundColor(index) : undefined} value={total ? value * 100 / total : 0} size={5} my={6} aria-label={f.name} />
                  <Group justify="space-between" gap="xs" wrap="nowrap">
                    <Box flex={1}>
                      {profiles && gap && <CoverageNote bps={gap.bps} amount={format(gap.value)}
                        reason={coverageReason(f.profile, dimension, gap.bps, item)} />}
                      <Text size="xs" c="dimmed">
                        {url && <Anchor href={url} size="xs" target="_blank" rel="noreferrer">justETF</Anchor>}
                        {url && details && ' · '}{details}
                      </Text>
                    </Box>
                    {canRefresh && !f.stock && f.isin && <Button size="compact-xs" variant="subtle"
                      leftSection={<IconRefresh size={13} />} aria-label={`Refresh justETF for ${f.isin}`}
                      loading={refreshingISIN === f.isin} disabled={batchBusy || !!refreshingISIN}
                      onClick={() => void refreshInstrument(f.isin)}>Refresh</Button>}
                  </Group>
                </Box>;
              })}
            </Stack>
          </Card>
          <Card withBorder radius="md" className="section-card">
            <Group justify="space-between" gap="xs">
              <Title order={3}>Exposure</Title>
              <SegmentedControl size="xs" aria-label="Exposure display" data={['Total', 'By fund']} value={mode}
                onChange={value => { setMode(value); setHighlight(undefined); }} />
            </Group>
            <Text size="xs" c="dimmed" mt="sm">
              {dimension === 'holdings' ? 'Select a security to see direct holdings and fund contributions matched by ISIN. Unreported holdings stay unknown.'
                : 'Published weights only. Unspecified and “Other” weights stay unknown.'} Row totals use all selected {currency} investments.
            </Text>
            {split && <>
              <NativeSelect mt="sm" size="xs" aria-label="Highlight a position" value={highlighted?.id ?? ''}
                onChange={event => setHighlight(event.currentTarget.value ? Number(event.currentTarget.value) : undefined)}
                data={[{ value: '', label: 'All positions' }, ...funds.map((f, i) => ({
                  value: String(f.id), label: `#${i + 1} · ${f.name} · ${f.isin}`,
                }))]} />
              <Text size="xs" c="dimmed" mt={4}>{highlighted ? 'Highlighting one position. Select All positions to reset.' : 'Each row names its largest source. Select a position or segment to follow it across rows.'}</Text>
            </>}
            {!profiles && !error ? <Text mt="md" size="sm">Loading breakdowns…</Text> : <>
              {error && <Text size="xs" c="orange">Fund weights unavailable. Only direct holdings can be identified.</Text>}
              {profiles && split && <Box mt="sm">
                <Group justify="space-between" gap={4}>
                  <Text fw={600} size="sm">Unknown</Text>
                  <Text size="sm">{format(unknown)} · {share(unknown)}</Text>
                </Group>
                <ExposureBar {...bar} name="Unknown" value={unknown} sources={unknownSources} />
              </Box>}
              {!error && !rows.length && !traced && total > 0 && <Text mt="sm" c="dimmed" size="sm">No identified weights. See Allocation for each position’s coverage.</Text>}
              <Stack gap="sm" mt="sm">
                {traced && !preview.some(r => r.key === traced) && <Box ref={target} style={{ scrollMarginTop: 80 }}>
                  <Group justify="space-between" mb={4}>
                    <Text size="sm" fw={600}>{traced}</Text>
                    <Button size="compact-xs" variant="subtle" onClick={() => setQuery('')}>Clear selection</Button>
                  </Group>
                  {breakdown}
                </Box>}
                {(expanded ? rows : preview).map(r => <Box key={r.key} ref={r.key === traced ? target : undefined} style={{ scrollMarginTop: 80 }}>
                  <Group justify="space-between" gap={6}>
                    {dimension === 'holdings' ? <Anchor component="button" size="sm" fw={600} ta="left"
                      aria-label={`Trace ${r.key}`} aria-expanded={r.key === traced} onClick={() => setQuery(r.key === traced ? '' : r.key)}>
                      {r.key === traced ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}{r.name}
                    </Anchor> : <Text size="sm" fw={600}>{r.name}</Text>}
                    <Text size="sm">{format(r.value)} · {share(r.value)}</Text>
                  </Group>
                  <ExposureBar {...bar} name={r.name} value={r.value} sources={r.sources} />
                  {dimension === 'holdings' && <Text size="xs" c="dimmed">{r.key} · {r.sources.length} {r.sources.length === 1 ? 'position' : 'positions'}</Text>}
                  {r.key === traced && breakdown}
                </Box>)}
                {rows.length > preview.length && <Button size="compact-xs" variant="subtle" onClick={() => setExpanded(!expanded)}>
                  {expanded ? 'Show fewer' : `Show all ${rows.length}`}
                </Button>}
              </Stack>
            </>}
          </Card>
        </SimpleGrid>
        {profiles && <Overlap funds={funds} />}
      </>}
    </Stack>
  );
}
