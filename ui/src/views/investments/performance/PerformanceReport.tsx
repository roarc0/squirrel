import { useState } from 'react';
import { Alert, Box, Button, Card, Checkbox, Group, NativeSelect, SegmentedControl, Select, SimpleGrid, Stack, Text, TextInput, Title } from '@mantine/core';
import { instrumentClient, type Instrument } from '../../../api';
import type { InvestmentActivity } from '../../../pb/v1/holding_pb.js';
import { money, percent } from '../../../utils/format';
import { benchmark, periodEnding, result, type Result } from './performance';

const rate = (r?: number) => percent(r === undefined ? undefined : r * 10000);

export function PerformanceReport({ entries, names, currency, instruments }: {
  entries: InvestmentActivity[]; names: Map<string,string>; currency: string; instruments: Instrument[];
}) {
  const dates = [...new Set(entries.filter(e => e.kind === 'valuation').map(e => e.observedOn))].sort();
  const [mode, setMode] = useState('Custom');
  const [from, setFrom] = useState(dates[0] ?? '');
  const [to, setTo] = useState(dates.at(-1) ?? '');
  const [selected, setSelected] = useState('');
  const [reviewed, setReviewed] = useState(false);
  const format = (n: number) => money(n, currency);
  if (dates.length < 2) return <Card withBorder radius="md" className="section-card">
    <Title order={3}>{dates.length ? 'Add a second closing value' : 'Start with an opening valuation'}</Title>
    <Text mt="xs" size="sm">Record two dated closing values for the same position and any activity between them. Use zero for a position you had yet to buy or had already sold.</Text>
    <Text mt="xs" size="xs" c="dimmed">Snapshots group accounts together. Use account statements here to avoid guessing which account made a trade.</Text>
  </Card>;
  const [start,end] = mode === 'Custom' ? [from,to] : periodEnding(to, mode);
  const scope = [...names].filter(([key]) => !selected || selected === key);
  const data = entries.filter(e => !selected || selected === e.isin);
  const ranked = scope.map(([isin,name]) => ({isin,name, r:result(data.filter(e => e.isin === isin),start,end)}))
    .sort((a,b) => (b.r?.gain ?? -Infinity) - (a.r?.gain ?? -Infinity));
  const missing = ranked.filter(x => !x.r);
  const p = !missing.length ? result(data,start,end) : undefined;
  return <Card withBorder radius="md" className="section-card">
    <Stack gap="sm">
      <Group justify="space-between">
        <SegmentedControl aria-label="Reporting period" size="xs" data={['Custom','Monthly','Yearly']} value={mode}
          onChange={v => {setMode(v); setReviewed(false);}} />
        <NativeSelect aria-label="Performance position" value={selected} style={{ maxWidth:'100%' }}
          onChange={e => { setSelected(e.currentTarget.value); setReviewed(false); }}
          data={[{value:'', label:'All positions'}, ...[...names].map(([value,label]) => ({value,label}))]} />
      </Group>
      <Group gap="xs" align="end">
        {mode === 'Custom' && <TextInput type="date" size="xs" label="From close" value={from}
          onChange={e => { setFrom(e.currentTarget.value); setReviewed(false); }} />}
        <TextInput type="date" size="xs" label={mode === 'Custom' ? 'To close' : 'Date in period'} value={to}
          onChange={e => { if (e.currentTarget.value) setTo(e.currentTarget.value); setReviewed(false); }} />
        {mode !== 'Custom' && <Text size="sm">{start} → {end}</Text>}
      </Group>
      {!p ? <Alert color="yellow">{!start || start >= end ? 'Choose two different dates in order.' :
        'Both closing values are required for ' + missing.map(x => x.name).join(', ') + '. Record missing values or select a single position.'}</Alert> : <>
        <SimpleGrid cols={{base:2,sm:4}}>
          {[['Opening',p.initial],['Closing',p.final],['Contributions',p.contributions],['Withdrawals',p.withdrawals],
            ['Net invested flow',p.net],['Dividends paid out',p.dividends],['External fees',p.fees],['Value change',p.final-p.initial]].map(([label,n]) =>
            <Box key={label}><Text size="xs" c="dimmed">{label}</Text><Text fw={650}>{format(Number(n))}</Text></Box>)}
        </SimpleGrid>
        <Checkbox label="I checked the cash flows for these positions and dates" checked={reviewed}
          onChange={e => setReviewed(e.currentTarget.checked)} />
        {reviewed && <>
          <Group gap="xl">
            <Box><Text size="xs" c="dimmed">Net investment gain / loss</Text><Text fw={700} size="xl">{format(p.gain)}</Text></Box>
            <Box><Text size="xs" c="dimmed">Estimated period return</Text><Text fw={700} size="xl">{rate(p.rate)}</Text></Box>
          </Group>
          {ranked.length > 1 && <>
            <Text size="sm" fw={600}>Contributors · highest to lowest gain</Text>
            {ranked.map(({isin,name,r}) => r && <Group key={isin} justify="space-between">
              <Text size="sm">{name}</Text><Text size="sm">{format(r.gain)} · {rate(r.rate)}</Text>
            </Group>)}
          </>}
          <Text size="xs" c="dimmed">Modified Dietz estimate with end-of-day cash flows. Large flows during price swings reduce accuracy. A dash means no positive weighted capital.</Text>
          {currency === 'EUR' ? <Benchmark period={p} instruments={instruments} /> :
            <Text size="xs" c="dimmed">Benchmark history is available in EUR only.</Text>}
        </>}
      </>}
    </Stack>
  </Card>;
}

function Benchmark({ period, instruments }: { period: Result; instruments: Instrument[] }) {
  const [isin, setIsin] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const compare = async () => {
    if (!isin) return;
    setBusy(true);
    setMessage('');
    try {
      const data = await instrumentClient.getInstrumentPerformance({ isin });
      const b = benchmark(period, data.series);
      setMessage(b ? `Benchmark gain ${money(b.gain,'EUR')} · ${rate(b.rate)} · justETF history fetched ${data.fetchedAt.slice(0,10)}` :
        'Comparison unavailable. All dates need matching prices and the simulated balance must cover withdrawals.');
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : String(cause));
    } finally { setBusy(false); }
  };
  return <Box>
    <Group gap="xs" align="end">
      <Select label="ETF benchmark" searchable limit={30} style={{flex:'1 1 220px'}} disabled={busy} value={isin}
        data={instruments.filter(i=>i.instrument_type==='etf').map(i=>({value:i.isin,label:i.name+' · '+i.isin}))}
        onChange={v => { setIsin(v); setMessage(''); }} />
      <Button variant="light" disabled={!isin} loading={busy} onClick={() => void compare()}>Compare returns</Button>
    </Group>
    <Text size="xs" c="dimmed" mt={4}>Same dated flows and starting amount, using justETF EUR returns with dividends reinvested.</Text>
    {message && <Text size="sm" mt="sm" role="status">{message}</Text>}
  </Box>;
}
