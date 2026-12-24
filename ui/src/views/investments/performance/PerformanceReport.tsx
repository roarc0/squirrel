import { useEffect, useRef, useState } from 'react';
import { Accordion, Alert, Box, Button, Card, Checkbox, Flex, Group, NativeSelect, SegmentedControl, Select, SimpleGrid, Stack, Text, TextInput, Title } from '@mantine/core';
import { instrumentClient, type Instrument, type Snapshot } from '../../../api';
import type { InvestmentActivity } from '../../../pb/v1/holding_pb.js';
import { getHideBalancesState, localDateISO, money, percent } from '../../../utils/format';
import { benchmark, contributors, defaultPeriod, periodEnding, positions, result, type Result } from './performance';
import { Statement } from './Statement';

const rate = (r?: number) => percent(r === undefined ? undefined : r * 10000);

export function PerformanceReport({ entries, names, currency, instruments, snapshots, selected, onSelect, onEnterClose }: {
  entries: InvestmentActivity[]; names: Map<string,string>; currency: string; instruments: Instrument[];
  snapshots: Snapshot[]; selected: string; onSelect: (isin: string) => void; onEnterClose: (isin: string, date: string) => void;
}) {
  const today = localDateISO();
  const data = selected ? entries.filter(e => selected === e.isin) : entries;
  const [mode, setMode] = useState('Custom');
  const [range, setRange] = useState<string[]>();
  const [from, to] = range ?? defaultPeriod(data, today);
  const [start, end] = mode === 'Custom' ? [from, to] : periodEnding(to, mode);
  // Follow the first two statement dates during setup, then keep the period fixed across ledger edits.
  useEffect(() => {
    const recorded = (day: string) => data.some(e => e.kind === 'valuation' && e.observedOn === day);
    if (!range && recorded(from) && recorded(to)) setRange([from, to]);
  }, [data, range, from, to]);

  const [checked, setChecked] = useState<InvestmentActivity[]>();
  const reviewed = checked === entries;
  const report = useRef<HTMLDivElement>(null);
  const filling = useRef(false);
  useEffect(() => {
    if (!filling.current) return;
    filling.current = false;
    report.current?.querySelector<HTMLElement>('[data-gap], input[type=checkbox]')?.focus();
  }, [entries]);

  const rows = positions(data, selected ? new Map([[selected, names.get(selected)!]]) : names, start, end);
  const valid = start && end && start < end && end <= today;
  const impact = valid ? contributors(rows) : undefined;
  const p = impact && result(data, start, end);
  const select = (value: string) => {
    onSelect(value);
    setChecked(undefined);
  };
  const cell = (value: number | undefined, date: string, isin: string, name: string) =>
    value !== undefined ? <Text size="sm" ta="right">{money(value, currency)}</Text> :
      <Button data-gap size="compact-sm" variant="light" style={{justifySelf:'end'}} aria-label={'Enter ' + date + ' close for ' + name}
        onClick={() => {
          filling.current = true;
          setRange([from, to]);
          onEnterClose(isin, date);
        }}>Missing</Button>;

  return <Card ref={report} withBorder radius="md" className="section-card">
    <Stack gap="sm">
      <Group justify="space-between">
        <SegmentedControl aria-label="Reporting period" size="xs" data={['Custom','Monthly','Yearly']} value={mode}
          onChange={v => {setMode(v); setRange([from,to]); setChecked(undefined);}} />
        <NativeSelect aria-label="Performance position" value={selected} style={{ maxWidth:'100%' }}
          onChange={e => select(e.currentTarget.value)}
          data={[{value:'', label:'All positions'}, ...[...names].map(([value,label]) => ({value,label}))]} />
      </Group>
      <Group gap="xs" align="end">
        {mode === 'Custom' && <TextInput type="date" size="xs" label="From close" value={from} max={today}
          onChange={e => { setRange([e.currentTarget.value,to]); setChecked(undefined); }} />}
        <TextInput type="date" size="xs" label={mode === 'Custom' ? 'To close' : 'Date in period'} value={to} max={today}
          onChange={e => { setRange([from,e.currentTarget.value]); setChecked(undefined); }} />
        {mode !== 'Custom' && <Text size="sm">{start} → {end}</Text>}
      </Group>
      {!p && <SnapshotChange snapshots={snapshots} currency={currency} />}
      {!names.size ? <Text size="sm">Add a position in Holdings &amp; PAC first.</Text> :
        !valid ? <Alert color="yellow">{end > today ? 'This period has not ended. Choose an earlier period or use Custom.' :
          'Choose two different dates in order.'}</Alert> :
        !p ? <>
          <Text size="sm">Select a missing close to enter the statement value. Use zero if you had no shares at that close.</Text>
          <SimpleGrid cols={3} spacing={4}>
            <Text size="xs" c="dimmed">Position</Text>
            <Text size="xs" ta="right" c="dimmed">{start}</Text>
            <Text size="xs" ta="right" c="dimmed">{end}</Text>
          </SimpleGrid>
          {rows.map(({isin,name,open,close}) => <SimpleGrid key={isin} cols={3} spacing={4} style={{alignItems:'center'}}>
            <div>
              <Text size="sm" fw={600}>{name}</Text>
              {name !== isin && <Text size="xs" c="dimmed">{isin}</Text>}
              {open === 0 && close === 0 && <Text size="xs" c="dimmed">Check activity between closes</Text>}
            </div>
            {cell(open,start,isin,name)}
            {cell(close,end,isin,name)}
          </SimpleGrid>)}
        </> : <>
          <Statement key={[selected,start,end,reviewed].join('/')} period={p} currency={currency} names={names} reviewed={reviewed} />
          <Checkbox label="I checked the cash flows for these positions and dates" checked={reviewed}
            onChange={e => { setRange([from,to]); setChecked(e.currentTarget.checked ? entries : undefined); }} />
          {reviewed && <>
            <Text size="sm">Estimated period return · {rate(p.rate)}</Text>
            <Text size="xs" c="dimmed">Modified Dietz estimate with end-of-day cash flows. Large flows during price swings reduce accuracy. A dash means no positive weighted capital.</Text>
            {impact && impact.ranked.length > 1 && <Contributors impact={impact} currency={currency} onSelect={select} />}
            {currency === 'EUR' ? <Benchmark period={p} instruments={instruments} /> :
              <Text size="xs" c="dimmed">Benchmark history is available in EUR only.</Text>}
          </>}
        </>}
    </Stack>
  </Card>;
}

function Contributors({ impact, currency, onSelect }: {
  impact: NonNullable<ReturnType<typeof contributors>>; currency: string; onSelect: (isin: string) => void;
}) {
  const { ranked, gains, losses } = impact;
  const largest = Math.max(...ranked.map(r => Math.abs(r.period.gain)));
  const format = (amount: number) => money(amount, currency);
  return <Box component="section" aria-label="Contributors">
    <Title order={3} size="md">Contributors</Title>
    <Text size="xs" c="dimmed">Ranked by net gain in {currency}. Expand a position to see its calculation.</Text>
    <SimpleGrid cols={3} spacing="xs" my="xs">
      {([['Gains', gains], ['Losses', losses], ['Account net', gains + losses]] as const).map(([label, amount]) =>
        <Box key={label}>
          <Text size="xs" c="dimmed">{label}</Text>
          <Text size="sm" fw={650}>{format(amount)}</Text>
        </Box>)}
    </SimpleGrid>
    <Accordion multiple variant="contained" chevronPosition="left">
      {ranked.map(({isin, name, period: p}) => {
        const color = p.gain < 0 ? 'red' : p.gain > 0 ? 'teal' : 'dimmed';
        return <Accordion.Item key={isin} value={isin}>
          <Accordion.Control>
            <Group gap="xs" justify="space-between" wrap="nowrap">
              <Box flex={1} miw={0}>
                <Text size="sm" fw={600}>{name}</Text>
                {name !== isin && <Text size="xs" c="dimmed">{isin}</Text>}
              </Box>
              <Box ta="right">
                <Text size="sm" fw={650} c={color}>{format(p.gain)}</Text>
                <Text size="xs" c="dimmed">Return {rate(p.rate)}</Text>
              </Box>
            </Group>
            {largest > 0 && !getHideBalancesState() && <Box mt={6} h={5} bg="var(--mantine-color-default-border)"
              aria-hidden style={{position:'relative', borderRadius:4}}>
              <Box pos="absolute" left="50%" top={-2} h={9} w={1} bg="dimmed" />
              {p.gain !== 0 && <Box pos="absolute" left={p.gain > 0 ? '50%' : undefined} right={p.gain < 0 ? '50%' : undefined}
                bg={color} h={5} w={Math.abs(p.gain) * 50 / largest + '%'} style={{borderRadius:4}} />}
            </Box>}
          </Accordion.Control>
          <Accordion.Panel>
            <Text size="xs" c="dimmed" my={6}>
              {format(p.initial)} → {format(p.final)} · Net {p.net < 0 ? 'withdrawals' : 'contributions'} {format(Math.abs(p.net))}
            </Text>
            <SimpleGrid cols={{base:1, sm:4}} spacing={4}>
              {([['Change after flows', p.afterFlows], ['Dividends paid out', p.dividends],
                ['External fees', 0 - p.fees], [p.gain < 0 ? 'Net loss' : 'Net gain', p.gain]] as const).map(([label, amount]) =>
                <Flex key={label} direction={{base:'row', sm:'column'}} justify="space-between" gap={2}>
                  <Text size="sm">{label}</Text>
                  <Text size="sm" fw={600}>{format(amount)}</Text>
                </Flex>)}
            </SimpleGrid>
            <Button size="compact-xs" variant="subtle" mt="xs" onClick={() => onSelect(isin)}>View position</Button>
          </Accordion.Panel>
        </Accordion.Item>;
      })}
    </Accordion>
  </Box>;
}

function SnapshotChange({ snapshots, currency }: { snapshots: Snapshot[]; currency: string }) {
  const [a,b] = snapshots.filter(s => s.currency === currency).sort((a,b) => a.observed_on.localeCompare(b.observed_on)).slice(-2);
  return <Box bg="var(--mantine-color-default-hover)" p="xs">
    {a && b && <Text size="sm">Latest snapshots · All {currency} accounts · {a.observed_on} → {b.observed_on}<br />
      {money(a.portfolio_minor,currency)} → {money(b.portfolio_minor,currency)} · Value change {money(b.portfolio_minor - a.portfolio_minor,currency)}
    </Text>}
    <Text size="xs" c="dimmed">Snapshots combine accounts. Record statement values and cash flows here to calculate this account’s gain or loss.</Text>
  </Box>;
}

function Benchmark({ period, instruments }: { period: Result; instruments: Instrument[] }) {
  const [isin, setIsin] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | { gain: number; rate?: number; fetched: string }>('');
  const compare = async () => {
    if (!isin) return;
    setBusy(true);
    setMessage('');
    try {
      const data = await instrumentClient.getInstrumentPerformance({ isin });
      const b = benchmark(period, data.series);
      setMessage(b ? { ...b, fetched: data.fetchedAt.slice(0,10) } :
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
    {message && <Text size="sm" mt="sm" role="status">{typeof message === 'string' ? message :
      `Benchmark gain ${money(message.gain,'EUR')} · ${rate(message.rate)} · justETF history fetched ${message.fetched}`}</Text>}
  </Box>;
}
