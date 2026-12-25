import { useEffect, useMemo, useRef, useState } from 'react';
import { LoadingStatus } from '../../../components/LoadingStatus';
import { LoadError } from '../../../components/LoadError';
import { Anchor, Box, Button, Card, Group, NativeSelect, Progress, SegmentedControl, SimpleGrid, Stack, Text, Title } from '@mantine/core';
import { IconChevronDown, IconChevronRight, IconRefresh } from '@tabler/icons-react';
import type { Account, Holding, Instrument } from '../../../api';
import { SectionHeader } from '../../../components/SectionHeader';
import { useQueryParam } from '../../../hooks/useQueryParam';
import { money, relativeDate, label, signedMoney } from '../../../utils/format';
import { shareLabel, sourceURL } from './geoRadar';
import { Contributions } from './Contributions';
import { AssetMix } from './AssetMix';
import { GeoExposure } from './GeoExposure';
import { Chip, chipColor } from '../../../components/Chip';
import './analysis.css';
import { accountContributions, coverageReason, exposure, positions, reportDate, type Dimension } from './analysis';
import { ExposureBar, fundColor } from './ExposureBar';
import { CoverageNote, ExposureCoverage } from './ExposureCoverage';
import { Overlap } from './Overlap';
import { useFundProfiles, type ReloadPortfolio } from './useFundProfiles';
import { RefreshChanges } from './RefreshChanges';
import { ProfileRefresh } from './ProfileRefresh';
import { profileQueue } from './refresh';
import { SecurityBreakdown } from './SecurityBreakdown';

export default function PortfolioAnalysis({ accounts, holdings, allAccounts, allHoldings, instruments, canRefresh, reload, onOpenDetail, onClearScope, onFocusAccount, onFocusCurrency }: {
  accounts: Account[];
  holdings: Holding[];
  allAccounts: Account[];
  allHoldings: Holding[];
  instruments: Instrument[];
  canRefresh: boolean;
  onClearScope?: () => void;
  onFocusAccount: (id: number) => void;
  onFocusCurrency: (code: string) => void;
  reload: ReloadPortfolio;
  onOpenDetail: (isin: string) => void;
}) {
  const [selectedDimension, setDimension] = useState<Dimension>();
  const [mode, setMode] = useState('Total');
  const [selectedRow, selectRow] = useState<string>();
  const [highlight, setHighlight] = useState<number>();
  const [scenario, setScenario] = useState('Now');
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useQueryParam('isin');
  const isin = /^[A-Z]{2}[A-Z0-9]{9}\d$/i.test(query) ? query.toUpperCase() : '';
  const linked = useRef(!!isin);
  const target = useRef<HTMLDivElement>(null);
  // Background refresh replaces the catalog after each ETF. Only reload for owned profiles.
  const owned = useMemo(() => {
    const ids = new Set(allHoldings.map(h => h.instrument_id));
    return instruments.filter(i => ids.has(i.id));
  }, [allHoldings, instruments]);
  const catalog = new Map(owned.map(i => [i.id, i]));
  const revision = owned.map(i => i.id + '/' + i.refreshed_at).sort().join(',');
  const { profiles, error, retry, comparison, dismiss, refreshingISIN, refreshInstrument, batchBusy, setBatchBusy, onRefreshed } =
    useFundProfiles(allAccounts, allHoldings, revision, reload);
  const queue = profileQueue(allHoldings, owned, profiles ?? []);
  const refreshDisabled = batchBusy || !!refreshingISIN || (!profiles && !error);

  const currencies = [...new Set(accounts.map(a => a.currency))].sort();
  const byAccount = new Map(accounts.map(a => [a.id, a.currency]));
  const balances = new Map<string, number>();
  for (const h of holdings) {
    const code = byAccount.get(h.account_id);
    if (code) balances.set(code, (balances.get(code) ?? 0) + h.value_minor);
  }
  const firstInvested = currencies.find(code => balances.has(code));
  const currency = firstInvested ?? currencies[0] ?? '';
  const format = (amount: number) => money(Math.round(amount), currency);
  const portfolio = positions(accounts, holdings, currency, profiles ?? []);
  const { funds, monthly, now, pac } = portfolio;
  const projected = !!pac && scenario === 'After next PAC';
  const securities = exposure(funds, 'holdings', projected, true);
  const dimension = selectedDimension ?? (isin || securities.rows.length || !funds.some(f => f.countries.size) ? 'holdings' : 'countries');
  const { rows, unknown, unknownSources, total } = dimension === 'holdings' ? securities : exposure(funds, dimension, projected, true);
  const selected = rows.find(r => r.key === selectedRow);
  const gaps = new Map(unknownSources.map(source => [source.fund.id, source]));
  const split = mode === 'By fund';
  const highlighted = split ? funds.find(f => f.id === highlight) : undefined;
  const bar = { total, dimension, format, funds, highlighted, onHighlight: split ? setHighlight : undefined };
  const share = (amount: number) => shareLabel(100 * amount / total);
  const scopeName = accounts.length === 1 ? accounts[0].name : onClearScope
    ? accounts.length + ' selected accounts' : 'All active accounts';
  const scopeKey = accounts.map(a => a.id).join(',') + '/' + currency;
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
    <Stack gap="md" className="portfolio-analysis">
      <SectionHeader title="Portfolio Analysis" subtitle={scopeName + (currency ? ' · ' + currency : '')}
        actions={<>
          {onClearScope && <Button variant="subtle" size="xs" onClick={onClearScope}>Full portfolio</Button>}
          {pac > 0 && <SegmentedControl size="xs" aria-label="PAC scenario" data={['Now', 'After next PAC']} value={scenario} onChange={setScenario} />}
        </>} />
      {currencies.length > 1 && <Group className="analysis-currencies" gap="xs" role="group" aria-label="Account currency">
        <Text size="xs" c="dimmed">Current value by currency</Text>
        {currencies.map(code => <Button key={code} size="compact-sm"
          variant={currency === code ? 'light' : 'default'} onClick={() => onFocusCurrency(code)}>
          {code} · {money(balances.get(code) ?? 0, code)}
        </Button>)}
      </Group>}
      {!accounts.length ? <Text c="dimmed">No active accounts match these filters.</Text> : (
        <div className="analysis-overview">
          <AssetMix onOpenDetail={onOpenDetail} portfolio={portfolio} projected={projected} currency={currency} onFocusAccount={onFocusAccount} />
          <GeoExposure key={scopeKey} holdings={holdings} onOpenDetail={onOpenDetail} revision={revision} accounts={accounts} currency={currency} projected={projected} />
        </div>
      )}
      {!!accounts.length && !funds.length && <Text c="dimmed">No positions in {currency}. Add a position in Holdings &amp; PAC to see its exposure.</Text>}
      {!!funds.length && <>
        {error && <LoadError warning title="Could not load fund breakdowns" message={error} retry={retry} />}
        <SimpleGrid className="analysis-detail" cols={{ base: 1, md: 2 }} spacing="md" style={{ alignItems: 'start' }}>
          <Card withBorder radius="md" className="section-card">
            <Group justify="space-between" gap="xs">
              <Title className="section-card-title" order={3}>Positions</Title>
              {canRefresh && queue.length > 0 && <ProfileRefresh queue={queue}
                disabled={refreshDisabled} onBusyChange={setBatchBusy} onRefreshed={onRefreshed} />}
            </Group>
            <Text size="xs" c="dimmed" mt={4}>Grouped by ISIN · {currency} investments only</Text>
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
                  monthly && f.pac > 0 && signedMoney(f.pac, currency) + ' PAC'].filter(Boolean).join(' · ');
                return <Box className="position-row" key={f.id}>
                  <Group gap={6} align="start" wrap="nowrap">
                    <Text size="xs" c="dimmed" mt={2}>#{index + 1}</Text>
                    <Box flex={1}>
                      <Anchor component="button" ta="left" size="sm" fw={600} onClick={() => onOpenDetail(f.isin)}>{f.name}</Anchor>
                      <Group gap={5} mt={3}>
                        <Chip size="xs">{label(f.assetClass)}</Chip>
                        <Text size="xs" c="dimmed">{f.isin} · {f.accounts.map(a => a.name).join(', ')}</Text>
                      </Group>
                    </Box>
                    <Box ta="right">
                      <Text size="sm" fw={650}>{format(value)}</Text>
                      <Text size="xs">{projected && now > 0 && `${shareLabel(100 * f.now / now)} → `}{share(value)}</Text>
                    </Box>
                  </Group>
                  <Progress color={split ? fundColor(index) : chipColor(label(f.assetClass)) + '.5'} value={total ? value * 100 / total : 0} size={5} my={6} aria-label={f.name} />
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
                      loading={refreshingISIN === f.isin} disabled={refreshDisabled}
                      onClick={() => void refreshInstrument(f.isin)}>Refresh</Button>}
                  </Group>
                </Box>;
              })}
            </Stack>
          </Card>
          <Card withBorder radius="md" className="section-card">
            <Group justify="space-between" gap="xs">
              <Title className="section-card-title" order={3}>Published exposure</Title>
              <SegmentedControl size="xs" aria-label="Exposure display" data={['Total', 'By fund']} value={mode}
                onChange={value => { setMode(value); setHighlight(undefined); }} />
            </Group>
            <ExposureCoverage dimension={dimension} total={total} unknown={profiles ? unknown : undefined} format={format}
              onChange={value => { setDimension(value); setExpanded(false); setQuery(''); }} />
            {comparison && <RefreshChanges before={comparison} funds={funds} dimension={dimension} projected={projected}
              format={format} onDismiss={dismiss} />}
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
            {!profiles && !error ? <LoadingStatus>Loading breakdowns…</LoadingStatus> : <>
              {error && <Text size="xs" c="orange">Fund weights unavailable. Only direct holdings can be identified.</Text>}
              {profiles && split && <Box mt="sm">
                <Group justify="space-between" gap={4}>
                  <Text fw={600} size="sm">Unknown</Text>
                  <Text size="sm">{format(unknown)} · {share(unknown)}</Text>
                </Group>
                <ExposureBar {...bar} name="Unknown" value={unknown} sources={unknownSources} />
              </Box>}
              {!error && !rows.length && !traced && total > 0 && <Text mt="sm" c="dimmed" size="sm">No identified weights. See Positions for coverage by fund.</Text>}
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
                    </Anchor> : <Anchor component="button" size="sm" fw={600} ta="left"
                      aria-label={'Show ' + r.name + ' contributions'} aria-haspopup="dialog" onClick={() => selectRow(r.key)}>
                      <IconChevronRight size={14} />{r.name}
                    </Anchor>}
                    <Text size="sm">{format(r.value)} · {share(r.value)}</Text>
                  </Group>
                  <ExposureBar {...bar} name={r.name} value={r.value} sources={r.sources} />
                  {dimension === 'holdings' && <Text size="xs" c="dimmed">{r.key} · {r.sources.length} {r.sources.length === 1 ? 'position' : 'positions'}</Text>}
                  {r.key === traced && breakdown}
                </Box>)}
                {selected && <Contributions name={selected.name} basis={'Published ' + dimension} currency={currency}
                  projected={projected} parts={accountContributions(selected.sources, projected)}
                  onClose={() => selectRow(undefined)} onOpenDetail={onOpenDetail} />}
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
