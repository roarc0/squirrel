import { useEffect, useState } from 'react';
import { Anchor, Button, Card, Group, NativeSelect, NumberInput, SimpleGrid, Stack, Text } from '@mantine/core';
import { IconCalendarStats, IconChartCircles, IconCoins, IconClock } from '@tabler/icons-react';
import { summaryClient, type Account, type Holding, type Instrument, type Snapshot } from '../../api';
import type { FundComposition } from '../../pb/v1/summary_pb.js';
import { getHideBalancesState, localDateISO, minor, money, percent } from '../../utils/format';
import { historyPoint } from '../investments/history';
import { overlap, positions } from '../investments/analysis/analysis';
import { shareLabel } from '../investments/analysis/geoRadar';
import { latestChanges, mostOverlap, pacPreview, staleAmounts, staleProfiles } from './checks';

const questions = {
  'Snapshot changes': 'What changed since the previous recorded day?',
  'Most overlap': 'Which ETFs overlap the most?',
  'PAC preview': 'How would a different monthly PAC budget change my exposure?',
  'Stale data': 'Which information is outdated?',
};
const icons = { 'Snapshot changes': IconCalendarStats, 'Most overlap': IconChartCircles, 'PAC preview': IconCoins, 'Stale data': IconClock };
type Question = keyof typeof questions;
type Portfolio = { accounts: Account[]; holdings: Holding[]; currency: string };

export function LocalAnswers({ accounts, holdings, currency, snapshots, instruments }: Portfolio & {
  snapshots: Snapshot[]; instruments: Instrument[];
}) {
  const [question, setQuestion] = useState<Question>();
  const [selected, setSelected] = useState(currency);
  const active = accounts.filter(a => !a.archived);
  const currencies = [...new Set(active.map(a => a.currency))].sort();
  const unit = currencies.includes(selected) ? selected : currencies[0];
  const scoped = active.filter(a => a.currency === unit);
  const ids = new Set(scoped.map(a => a.id));
  const portfolio = { accounts: scoped, holdings: holdings.filter(h => ids.has(h.account_id)), currency: unit };

  return (
    <Card component="section" aria-label="Local portfolio checks" withBorder radius="md" className="section-card"
      style={{ fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}>
      <Group justify="space-between" gap="xs" mb="xs">
        <Text fw={650} size="sm">Quick checks</Text>
        {currencies.length > 1 ? <NativeSelect aria-label="Answer currency" size="xs" data={currencies}
          value={unit} onChange={event => setSelected(event.currentTarget.value)} />
          : <Text size="xs" c="dimmed">{unit}</Text>}
      </Group>
      <Text size="xs" c="dimmed" mb="sm">Use saved data without sending anything to a model. Available even when chat is offline.</Text>
      <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="xs">
        {(Object.keys(questions) as Question[]).map(key => {
          const Icon = icons[key];
          return <Button size="xs" h={40} px={6} key={key} variant={question === key ? 'light' : 'default'}
            leftSection={<Icon size={16} />} aria-pressed={question === key}
            onClick={() => setQuestion(question === key ? undefined : key)}>{key}</Button>;
        })}
      </SimpleGrid>
      {question && <Stack key={unit} gap="xs" mt="md" aria-live="polite">
        <Text fw={600} size="sm">{questions[question]}</Text>
        {!unit ? <Text size="sm">Add an <Anchor href="/accounts">active account</Anchor> to get started.</Text>
          : question === 'Snapshot changes' ? <Changes {...portfolio} snapshots={snapshots} />
          : question === 'Stale data' ? <Stale {...portfolio} instruments={instruments} />
          : <Analysis {...portfolio} preview={question === 'PAC preview'} />}
      </Stack>}
    </Card>
  );
}

function Changes({ accounts, holdings, currency, snapshots }: Portfolio & { snapshots: Snapshot[] }) {
  const result = latestChanges(accounts, holdings, snapshots, currency);
  if (!result) return <Text size="sm">No earlier day for {currency} yet. <Anchor href="/accounts">Update cash</Anchor> on different days to compare.</Text>;
  const { before, cash, value, invested, changes } = result;
  const delta = (amount: number) => (!getHideBalancesState() && amount > 0 ? '+' : '') + money(amount, currency);
  const basis = historyPoint(before)?.invested;
  return <>
    <Text size="sm">Total {money(before.total_minor, currency)} → {money(cash + value, currency)} ({delta(cash + value - before.total_minor)})</Text>
    <Text size="xs">Cash {delta(cash - before.cash_minor)} · Investments {delta(value - before.portfolio_minor)} · Invested {
      basis === undefined || invested === undefined ? 'unavailable (missing cost basis)' : delta(invested - basis)}</Text>
    {changes?.slice(0, 3).map(row => <Text key={row.isin} size="sm">
      {row.name} {row.status && `· ${row.status}`} · {delta(row.delta)}
    </Text>)}
    <Text size="xs" c="dimmed">{before.observed_on} → current records. {changes === undefined ? 'Position details unavailable.'
      : changes.length ? `Showing ${Math.min(3, changes.length)} of ${changes.length} position changes.` : 'No position changes.'}
      {' '}Values can change with purchases, sales and corrections. <Anchor size="xs" href="/investments">View investments</Anchor></Text>
  </>;
}

function Stale({ accounts, holdings, instruments }: Portfolio & { instruments: Instrument[] }) {
  const rows = staleAmounts(accounts, holdings);
  const stale = staleProfiles(holdings, instruments);
  return <>
    <Text size="sm">{rows.length} amounts need review · {stale.length} ETF profiles need a refresh</Text>
    <Text size="xs" c="dimmed">As of {localDateISO()}. Amounts are flagged after seven days or when unchecked. ETF profiles are flagged after 30 days or when incomplete.</Text>
    {rows.map((r, i) => <Text key={i} size="sm">{r.name} · {r.field} · {r.date?.slice(0, 10) || 'Unchecked'}</Text>)}
    {stale.map((i, index) => <Text key={index} size="sm">
      {i.isin ? <Anchor href={`/instruments/${i.isin}`} size="sm">{i.name}</Anchor> : i.name} · {i.status}
    </Text>)}
    <Group gap="sm"><Anchor size="xs" href="/accounts">Review cash</Anchor><Anchor size="xs" href="/investments">Review investments</Anchor></Group>
  </>;
}

function Analysis({ preview, ...portfolio }: Portfolio & { preview: boolean }) {
  const [profiles, setProfiles] = useState<FundComposition[]>();
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    summaryClient.listFundCompositions({}, { signal }).then(res => {
      if (!signal.aborted) setProfiles(res.funds);
    }).catch(() => { if (!signal.aborted) setError(true); });
    return () => controller.abort();
  }, []);
  return <>
    {error ? <Text size="sm">Unable to read saved holdings. Reopen this check to retry.</Text>
      : !profiles ? <Text size="sm">Reading saved holdings…</Text>
      : preview ? <Preview {...portfolio} profiles={profiles} /> : <Overlap {...portfolio} profiles={profiles} />}
    <Anchor size="xs" href="/investments/analysis">View Portfolio Analysis</Anchor>
  </>;
}

function Overlap({ accounts, holdings, currency, profiles }: Portfolio & { profiles: FundComposition[] }) {
  const etfs = holdings.filter(h => h.instrument_type === 'etf');
  const funds = positions(accounts, etfs, currency, profiles).funds.filter(f => f.now > 0);
  const best = mostOverlap(funds);
  if (!best) return <Text size="sm">Two ETFs with positive values and identified securities are needed for a comparison.</Text>;
  return <>
    <Text size="sm" fw={650}>{percent(best.bps)} shared · {best.count} of {funds.length} ETFs comparable</Text>
    {[best.a, best.b].map(f => <Text size="sm" key={f.id}>
      <Anchor size="sm" href={`/instruments/${f.isin}`}>{f.name}</Anchor> · {f.profile?.holdingsAsOf || 'Date unknown'} · {percent(overlap(f.holdings, f.holdings))} covered
    </Text>)}
    <Text size="xs" c="dimmed">{best.ties > 1 && `${best.ties} pairs tied. `}Each matched ISIN contributes its smaller weight.
      {' '}Partial justETF lists give a lower bound at the dates shown.</Text>
  </>;
}

function Preview({ accounts, holdings, currency, profiles }: Portfolio & { profiles: FundComposition[] }) {
  const [picked, setPicked] = useState('');
  const [budget, setBudget] = useState<number | string>('');
  const eligible = accounts.filter(a => holdings.some(h => h.account_id === a.id));
  const account = eligible.find(a => String(a.id) === picked) ?? eligible.find(a => a.pac_amount_minor) ?? eligible[0];
  if (!account) return <Text size="sm">Add a position in Holdings &amp; PAC to preview contributions.</Text>;
  const original = account.pac_amount_minor ?? 0;
  const amount = budget === '' ? original : minor(budget);
  const invalid = !Number.isSafeInteger(amount) || amount < 0 || amount > 1_000_000_000_000;
  const result = invalid ? undefined : pacPreview(accounts, holdings, currency, profiles, account.id, amount);
  const share = (value: number, total: number) => shareLabel(100 * value / total);
  const contributed = result?.plan.funds.filter(f => f.pac).sort((a, b) => b.pac - a.pac) ?? [];
  return <>
    <Group gap="xs" align="end">
      {eligible.length > 1 ? <NativeSelect label="PAC account" size="xs" value={String(account.id)}
        data={eligible.map(a => ({ label: a.name, value: String(a.id) }))}
        onChange={e => { setPicked(e.currentTarget.value); setBudget(''); }} /> : <Text size="sm">{account.name}</Text>}
      <NumberInput size="xs" label="Preview monthly budget" value={budget} min={0} decimalScale={2}
        placeholder={money(original, currency)} onChange={setBudget} error={invalid && 'Check the amount'} />
    </Group>
    <Text size="xs" c="dimmed">Saved budget {money(original, currency)}. One month at unchanged prices and PAC shares. No changes are saved.</Text>
    {!result ? !invalid && <Text size="sm">Check for non-monthly schedules or allocations over 100%.</Text> : <>
      <Text size="sm">Assigned {money(result.plan.pac, currency)} · Unassigned {money(result.plan.remaining, currency)}</Text>
      <Text size="sm">Investments {money(result.before.total, currency)} → {money(result.after.total, currency)}</Text>
      {contributed.length ? contributed.slice(0, 3).map(f => <Text size="xs" key={f.id}>
        {f.name} · {money(f.pac, currency)} · {share(f.now, result.before.total)} → {share(f.now + f.pac, result.after.total)}
      </Text>) : <Text size="sm">No monthly contributions assigned in {currency}.</Text>}
      {result.after.rows.slice(0, 3).map(row => {
        const previous = result.before.rows.find(r => r.key === row.key);
        return <Text size="sm" key={row.key}>{row.name} · {share(previous?.value ?? 0, result.before.total)} → {share(row.value, result.after.total)}</Text>;
      })}
      <Text size="xs" c="dimmed">Unidentified weight {share(result.before.unknown, result.before.total)} → {share(result.after.unknown, result.after.total)}.
        {' '}{result.after.rows.length ? 'Largest identified securities by projected value.' : 'No identified security weights available.'}</Text>
      <details>
        <summary style={{ cursor: 'pointer', fontSize: 'var(--mantine-font-size-xs)' }}>Sources and dates</summary>
        {result.plan.funds.filter(f => f.now || f.pac).map(f => <Text size="xs" key={f.id}>
          {f.name} · {f.stock ? 'Direct holding' : !f.holdings.size ? 'No identified securities' : f.profile?.holdingsAsOf || 'Report date unknown'}
        </Text>)}
      </details>
    </>}
  </>;
}
