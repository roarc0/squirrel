import { useRef, useState } from 'react';
import { Alert, Box, Button, Card, Group, NativeSelect, NumberInput, Select, SimpleGrid, Stack, Text, TextInput, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { holdingClient, type Account, type Holding, type Instrument, type Snapshot } from '../../../api';
import { useConfirmDelete } from '../../../components/ConfirmDeleteModal';
import { SectionHeader } from '../../../components/SectionHeader';
import type { InvestmentActivity } from '../../../pb/v1/holding_pb.js';
import { useQueryParam } from '../../../hooks/useQueryParam';
import { localDateISO, minor, money } from '../../../utils/format';
import { AccountRecords } from '../AccountRecords';
import { PerformanceReport } from './PerformanceReport';
import { labels } from './performance';

export default function PerformanceView({ accounts, holdings, instruments, snapshots = [] }: {
  accounts: Account[]; holdings: Holding[]; instruments: Instrument[]; snapshots?: Snapshot[];
}) {
  return <Stack gap="sm" style={{ fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}>
    <SectionHeader title="Investment performance" subtitle="Separate changes in value from money paid in and taken out. Cash balances are excluded." />
    <AccountRecords accounts={accounts}>{(account, records, refresh) => {
      const current = holdings.filter(h => h.account_id === account.id);
      const names = new Map(current.map(h => [h.instrument_isin!, h.instrument_name || h.instrument_isin!]));
      for (const e of records.activity) if (!names.has(e.isin)) names.set(e.isin, e.isin);
      return <AccountPerformance account={account} holdings={current} names={names} entries={records.activity}
        instruments={instruments} snapshots={snapshots} refresh={refresh} />;
    }}</AccountRecords>
  </Stack>;
}

function AccountPerformance({ account, holdings, names, entries, instruments, snapshots, refresh }: {
  account: Account; holdings: Holding[]; names: Map<string,string>; entries: InvestmentActivity[]; refresh: () => void;
  instruments: Instrument[]; snapshots: Snapshot[];
}) {
  const [query, setQuery] = useQueryParam('isin');
  const selected = names.has(query.toUpperCase()) ? query.toUpperCase() : '';
  const amountInput = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [date, setDate] = useState(localDateISO);
  const [kind, setKind] = useState('valuation');
  const [amount, setAmount] = useState<number | string>('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { confirmDelete, modal } = useConfirmDelete();
  const isin = picked && names.has(picked) ? picked : selected || names.keys().next().value || '';
  const position = holdings.find(h => h.instrument_isin === isin);
  const accountId = BigInt(account.id);
  const valid = date && date <= localDateISO() && isin && typeof amount === 'number' && (kind === 'valuation' || minor(amount) > 0);
  const save = async (remove?: InvestmentActivity) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (remove) await holdingClient.deleteInvestmentActivity({ accountId, id: remove.id });
      else await holdingClient.addInvestmentActivity({ accountId, currency: account.currency,
        entry: { isin, observedOn: date, kind, amountMinor: BigInt(minor(amount)) } });
      notifications.show({id:'activity-saved', autoClose:1500, color:'teal', message: remove ? 'Entry removed' : 'Activity recorded'});
      if (!remove) setAmount('');
      refresh();
    } catch (cause) {
      if (remove) throw cause;
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally { setBusy(false); }
  };
  return <>
    <PerformanceReport entries={entries} names={names} currency={account.currency} instruments={instruments}
      snapshots={snapshots} selected={selected} onSelect={value => {
        setQuery(value);
        setPicked(null);
        setAmount('');
      }}
      onEnterClose={(key, day) => {
        setPicked(key);
        setDate(day);
        setKind('valuation');
        setAmount('');
        setError('');
        amountInput.current?.focus();
      }} />
    <Card withBorder radius="md" className="section-card">
      <Title order={3}>Investment activity</Title>
      <Text size="sm" c="dimmed" mt={4}>Record daily totals from your statements. This ledger leaves balances, holdings, PACs and snapshots unchanged.</Text>
      {error && <Alert color="red" mt="sm">{error}</Alert>}
      <SimpleGrid mt="sm" cols={{ base: 1, sm: 2, lg: 4 }} spacing="xs">
        <Select label="Activity position" searchable value={isin || null} allowDeselect={false}
          onChange={v => { setPicked(v); setAmount(''); }}
          data={[...names].map(([value,label]) => ({value, label:label === value ? value : label + ' · ' + value}))} />
        <TextInput type="date" label="Activity date" value={date} max={localDateISO()} onChange={e => setDate(e.currentTarget.value)} />
        <NativeSelect label="Activity kind" value={kind} onChange={e => { setKind(e.currentTarget.value); setAmount(''); }}
          data={Object.entries(labels).map(([value,label]) => ({value,label}))} />
        <NumberInput ref={amountInput} label={'Amount in ' + account.currency} min={0} max={10000000000} allowNegative={false} decimalScale={2}
          value={amount} hideControls onChange={setAmount} />
      </SimpleGrid>
      <Group justify="space-between" mt="sm">
        {kind === 'valuation' && position && <Button variant="subtle" size="compact-xs"
          onClick={() => { setDate(localDateISO()); setAmount(position.value_minor / 100); }}>Use current value for today</Button>}
        <Button size="sm" disabled={!valid} loading={busy} onClick={() => void save()}>Record activity</Button>
      </Group>
      <Text size="xs" c="dimmed" mt="sm">Use the end-of-day value after all movements. Enter buys and sales once. Skip reinvested dividends and costs already reflected in the value or transaction amount.</Text>
      <Stack gap="xs" mt="md">
        {[...entries].reverse().map(e => <Group key={String(e.id)} gap="xs" justify="space-between" style={{borderTop:'1px solid var(--mantine-color-default-border)'}} pt="xs">
          <Box flex="1 1 180px">
            <Text size="sm" fw={600}>{names.get(e.isin)}</Text>
            <Text size="xs" c="dimmed">{e.observedOn} · {labels[e.kind]}</Text>
          </Box>
          <Text size="sm">{money(Number(e.amountMinor), account.currency)}</Text>
          <Button size="compact-xs" color="red" variant="subtle" disabled={busy}
            onClick={() => confirmDelete('entry', [e.isin, e.observedOn, labels[e.kind]].join(' · '), () => save(e), 'Only this activity record will be removed.')}>Remove</Button>
        </Group>)}
      </Stack>{modal}
    </Card>
  </>;
}
