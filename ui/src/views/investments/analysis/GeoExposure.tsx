import { useCallback, useState } from 'react';
import { Alert, Anchor, Box, Button, Card, Checkbox, Group, Loader, NativeSelect, Progress, Slider, Stack, Text, UnstyledButton } from '@mantine/core';
import { summaryClient, type Account, type Holding } from '../../../api';
import { IconChevronRight } from '@tabler/icons-react';
import type { ExposureContribution } from '../../../pb/v1/summary_pb.js';
import { Contributions } from './Contributions';
import { LoadError } from '../../../components/LoadError';
import { useRead } from '../../../hooks/useRead';
import { getHideBalancesState, money, signedMoney } from '../../../utils/format';
import { breakdownRows, shareLabel, sourceURL } from './geoRadar';

function ExposureRows({ rows, currency, basis, accounts, holdings, projected, onOpenDetail }: {
  accounts: Account[]; holdings: Holding[]; projected: boolean; basis: string; onOpenDetail: (isin: string) => void;
  rows: { name: string; detail?: string; valueMinor: bigint; percentage: number; contributions: ExposureContribution[] }[];
  currency: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const [key, select] = useState<string>();
  const row = rows.find(r => r.name + '/' + r.detail === key);
  if (!rows.length) return <Text size="xs" c="dimmed">No breakdown available.</Text>;
  return <>
    {(expanded ? rows : rows.slice(0, 5)).map(({ name, detail, valueMinor, percentage, contributions }) => (
      <UnstyledButton key={name + '/' + detail} className="exposure-line" disabled={!contributions.length}
        aria-label={'Show ' + name + ' contributions'} aria-haspopup="dialog" onClick={() => select(name + '/' + detail)}>
        <Group gap={5} align="baseline">
          <Text size="xs" fw={600} style={{ flex: '1 1 60px' }}>{name}</Text>
          <Text size="xs" c="dimmed">{money(Number(valueMinor), currency)}</Text>
          <Text size="xs" fw={650} ta="right" miw={44}>{shareLabel(percentage)}</Text>
          <IconChevronRight size={13} />
        </Group>
        <Progress size={4} mt={4} color={name.startsWith('Unknown') || name === 'Other' ? 'gray' : 'teal'}
          value={percentage} aria-label={name} />
        {detail && <Text size="xs" c="dimmed" mt={3}>{detail}</Text>}
      </UnstyledButton>
    ))}
    {row && <Contributions name={row.name} currency={currency} basis={basis} projected={projected}
      parts={row.contributions.map(part => {
        const account = accounts.find(a => a.id === Number(part.accountId))?.name ?? 'Account unavailable';
        const amount = Number(part.valueMinor);
        if (!part.holdingId) return { account, amount, name: 'Cash' };
        const h = holdings.find(h => h.id === Number(part.holdingId) && h.account_id === Number(part.accountId));
        return { account, amount, name: h?.instrument_name || h?.instrument_isin || 'Position unavailable',
          isin: h?.instrument_isin, assetClass: h?.asset_class || (h?.instrument_type === 'stock' ? 'equity' : 'other') };
      })} onClose={() => select(undefined)} onOpenDetail={onOpenDetail} />}
    {rows.length > 5 && <Button variant="subtle" size="compact-xs" onClick={() => setExpanded(!expanded)}>
      {expanded ? 'Show fewer' : 'Show all ' + rows.length}
    </Button>}
  </>;
}

export function GeoExposure({ accounts, holdings, currency, projected, revision, onOpenDetail }: {
  accounts: Account[]; currency: string; projected: boolean; revision: string; holdings: Holding[]; onOpenDetail: (isin: string) => void;
}) {
  const [includeCash, setIncludeCash] = useState(false);
  const [combined, setCombined] = useState(false);
  const [shift, setShift] = useState(0);
  const [view, setView] = useState('Regions');
  const valuation = combined ? 'EUR' : currency;
  const details = { accounts, holdings, projected, onOpenDetail, currency: valuation };
  const read = useCallback((signal: AbortSignal) =>
    summaryClient.getGeoRadar({
      includeCash, afterPac: projected, valuationCurrency: valuation,
      accountIds: accounts.filter(a => combined || a.currency === currency).map(a => BigInt(a.id)),
    }, { signal }), [accounts, combined, currency, includeCash, projected, valuation, revision]);
  const { data, error, retry } = useRead(read);
  const rate = data?.currentEurUsdRate;
  const rateUrl = sourceURL(data?.currentEurUsdSourceUrl ?? '', 'ecb.europa.eu');
  const usd = data?.currencies.find(c => c.currency === 'USD' && !c.isHedged && c.valueMinor > 0n);
  const currencyRows = data?.currencies.map(c => ({
    ...c,
    name: (c.currency === 'UNKNOWN' ? 'Unknown' : c.currency) + (c.isHedged ? ' · Hedged' : ''),
    detail: c.currency === 'UNKNOWN' && c.isHedged ? 'Hedge currency unspecified' : undefined,
  })) ?? [];
  const methodology = data?.diagnostics.find(d => d.id === 'geo-coverage');
  const countries = data?.countries.filter(c => c.countryCode !== 'OTHER' && c.countryCode !== 'UNKNOWN');
  const currencies = new Set(data?.currencies.filter(c => c.currency !== 'UNKNOWN').map(c => c.currency));
  const hasOtherCurrency = accounts.some(a => a.currency !== 'EUR');
  return <Card component="section" aria-label="Geography and currencies" className="section-card">
    <Group justify="space-between" gap="xs">
      <Text component="h3" className="section-card-title">Geography &amp; FX</Text>
      <Group gap="sm">
        {hasOtherCurrency && <Checkbox size="xs" label={accounts.some(a => a.currency !== currency) ? 'Combine currencies in EUR' : 'Show in EUR'} checked={combined}
          onChange={event => setCombined(event.currentTarget.checked)} />}
        <Checkbox size="xs" label="Include cash" checked={includeCash} onChange={event => setIncludeCash(event.currentTarget.checked)} />
      </Group>
    </Group>
    <Text size="xs" c="dimmed" mt={3}>
      {data && <><Text span inherit fw={650}>{money(Number(data.currencies.reduce((sum,c) => sum + c.valueMinor, 0n)), valuation)}</Text> · </>}
      {combined && 'Filtered accounts in EUR · '}{projected ? 'After PAC' : 'Current investments'}
      {includeCash && ' plus positive cash balances'} · Includes index estimates
    </Text>
    {error ? <LoadError title="Could not load exposure" message={error} retry={retry} />
      : !data ? <Group role="status" gap="xs" my="md"><Loader size="xs" /><Text size="sm">Loading exposure…</Text></Group>
      : <>
        {data.diagnostics.filter(d => d.severity !== 'info').map(d =>
          <Alert key={d.id} title={d.title} color="orange" p="xs">{d.message}</Alert>)}
        <div className="exposure-columns">
          <Stack gap="xs" miw={0}>
            <NativeSelect size="xs" aria-label="Geographic breakdown" value={view} onChange={e => setView(e.currentTarget.value)}
              data={[{value:'Regions', label:'Regions'}, {value:'Countries', label:'Country estimates'}, {value:'Sectors', label:'Published sectors'}]} />
            {view === 'Sectors' && <Text size="xs" c="dimmed">Reported for {shareLabel(data.sectorCoveragePct)} of investments, excluding cash.</Text>}
            <ExposureRows key={view} rows={breakdownRows(data,view)} {...details}
              basis={view === 'Sectors' ? 'Published sectors' : 'Geographic estimate'} />
          </Stack>
          <Stack gap="xs" miw={0}>
            <Text size="sm" fw={650} lh="30px">Currency estimates</Text>
            <ExposureRows rows={currencyRows} {...details} basis="Currency estimate" />
          </Stack>
        </div>
        <Stack gap={6} className="geo-footer">
          {valuation === 'EUR' && usd && <Box component="details">
            <summary>Simulate a USD change</summary>
            <Group justify="space-between" gap={4} mt="xs">
              <Text size="sm">USD change · {shift > 0 ? '+' : ''}{shift}%</Text>
              <Text size="sm" fw={650} aria-live="polite">{signedMoney(Math.round(Number(usd.valueMinor) * shift / 100), 'EUR')}</Text>
            </Group>
            <Slider thumbLabel="USD change against EUR (%)" value={shift} onChange={setShift}
              thumbValueText={shift + '%'} min={-15} max={15} step={1} startPointValue={0} mx={8}
              marks={[-10, 0, 10].map(value => ({ value, label: value + '%' }))} mb="lg" />
            <Text size="xs" c="dimmed">Unhedged USD exposure only, with other prices fixed.</Text>
          </Box>}
          <Box component="details">
            <summary>Method &amp; sources · {countries?.length} countries · {currencies.size} currencies</summary>
            <Text size="xs" c="dimmed" mt="xs">{methodology?.message}</Text>
            {data.diagnostics.filter(d => d.severity === 'info' && d !== methodology).map(d =>
              <Text key={d.id} size="xs" c="dimmed" mt={4}>{d.message}</Text>)}
            {currencyRows.map(c => c.fxImpact5pctMinor > 0n && <Text key={c.name} size="xs" mt={4}>
              {c.name} ±5% · {!getHideBalancesState() && '±'}{money(Number(c.fxImpact5pctMinor), valuation)}
            </Text>)}
            {data.sources.map(s => {
              const url = sourceURL(s.sourceUrl, 'justetf.com');
              const name = s.name || s.isin;
              return <Text key={s.isin} size="xs" mt="xs">
                {url ? <Anchor size="xs" href={url} target="_blank" rel="noreferrer">{name}</Anchor> : name}
                {s.isin && s.name && ' · ' + s.isin} · {s.asOf || 'Reporting date unknown'}
              </Text>;
            })}
          </Box>
          {!!rate && rate > 0 && <Text size="xs" c="dimmed">
            EUR/USD {rate.toFixed(4)} · {data.currentEurUsdObservedOn || 'Observation date unknown'}
            {rateUrl && <> · <Anchor size="xs" href={rateUrl} target="_blank" rel="noreferrer">ECB source</Anchor></>}
          </Text>}
        </Stack>
      </>}
  </Card>;
}
