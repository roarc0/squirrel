import { useState } from 'react';
import { Accordion, ActionIcon, Badge, Box, Button, Card, Group, NativeSelect, SimpleGrid, Stack, Text } from '@mantine/core';
import { IconAlertTriangle, IconChartPie, IconPencil } from '@tabler/icons-react';
import type { Account, CurrencySummary, Holding, Snapshot, Summary } from '../../api';
import { Empty } from '../../components/Empty';
import { SnapshotChart } from '../../components/SnapshotChart';
import { SubnavTabs } from '../../components/SubnavTabs';
import { priorSnapshot } from '../../utils/snapshot';
import { localDateISO, checkAge, getHideBalancesState, label, missingCostBasis, money } from '../../utils/format';
import { chipColor } from '../../utils/visual';
import { useProfile } from '../../hooks/useProfile';
import { DiagnosticsView } from './DiagnosticsView';
import { EmergencyReserve, FreedomCalculator } from './Planning';
import { SnapshotLedger } from './SnapshotLedger';
import type { ReviewScope } from '../investments/review/review';
import { FreshnessCard } from './FreshnessCard';
import './overview.css';

type Data = { summary: Summary; accounts: Account[]; holdings: Holding[]; snapshots: Snapshot[] };
type Tab = 'overview' | 'diagnostics';

export function OverviewView({ data, reload, onSwitchTab, onUpdateValues, activeSubtab, onSubtabChange }: {
  data: Data;
  reload: () => Promise<void>;
  onSwitchTab: (tab: string) => void;
  onUpdateValues: (scope?:ReviewScope) => void;
  activeSubtab: Tab;
  onSubtabChange: (tab: Tab) => void;
}) {
  const { summary, accounts, holdings, snapshots } = data;
  const [profile] = useProfile();
  const [selected, setSelected] = useState<string>();
  const diagnostics = summary.diagnostics ?? [];
  const active = accounts.filter(a => !a.archived);
  const due = [...active, ...holdings].filter(row => checkAge(row).review).length;
  const currencies = [...new Set([...summary.currencies.map(c => c.currency), ...snapshots.map(s => s.currency)])];
  const currency = selected && currencies.includes(selected) ? selected : currencies[0];
  const current = summary.currencies.find(c => c.currency === currency);
  const history = snapshots.filter(s => s.currency === currency);
  const latest = priorSnapshot(history, currency, localDateISO());
  const positions = holdings.filter(h => (h.currency ?? 'EUR') === currency);
  const base = currency === summary.base_currency;

  return (
    <Box className="overview">
      <SubnavTabs<Tab> size="sm" value={activeSubtab} onChange={onSubtabChange}
        tabs={[
          { value: 'overview', label: 'Overview', icon: <IconChartPie size={16} /> },
          { value: 'diagnostics', label: 'Diagnostics', icon: <IconAlertTriangle size={16} />,
            badge: diagnostics.length || undefined, badgeColor: 'orange' },
        ]}
        rightSection={activeSubtab === 'overview' && active.length > 0 && (
          <Group gap="xs">
            <Text visibleFrom="sm" size="xs" c={due ? 'orange' : 'dimmed'}>
              {due ? `${due} ${due === 1 ? 'entry' : 'entries'} to check across all accounts` : 'All amounts checked within 7 days'}
            </Text>
            <Button visibleFrom="sm" size="xs" variant="light" leftSection={<IconPencil size={14} />} onClick={() => onUpdateValues()}>Update values</Button>
            <ActionIcon hiddenFrom="sm" size="lg" variant="light" aria-label="Update values" onClick={() => onUpdateValues()}>
              <IconPencil size={18} />
            </ActionIcon>
          </Group>
        )} />
      {activeSubtab === 'diagnostics' ? (
        <DiagnosticsView diagnostics={diagnostics} onOpenSettings={() => onSwitchTab('settings')} onOpenInvest={() => onSwitchTab('investments')} />
      ) : (
        <Stack gap="md">
          {!currencies.length ? <Empty title="No accounts yet" text="Add a bank or brokerage account to see your allocation." /> : (
            <div className="wealth-row">
              <Card withBorder className="section-card wealth-current" radius="md">
                <Group justify="space-between" gap={4}>
                  <Text size="sm" fw={600}>{current ? 'Current net worth' : 'Historical balances'}</Text>
                  {currencies.length > 1 ? (
                    <NativeSelect size="xs" aria-label="Overview currency" data={currencies}
                      value={currency} onChange={event => setSelected(event.currentTarget.value)} />
                  ) : <Badge variant="light">{currency}</Badge>}
                </Group>
                {current ? <CurrentWealth item={current} holdings={positions}
                  accountCount={active.filter(a => a.currency === currency).length} latest={latest} />
                  : <Text size="sm" c="dimmed" mt="xs">No active accounts in {currency}. Saved snapshots remain available.</Text>}
              </Card>
              {history.length ? <SnapshotChart key={currency} snapshots={history} /> : (
                <Card withBorder className="section-card" radius="md">
                  <h2 className="section-card-title">Wealth history</h2>
                  <Text size="sm" c="dimmed" mt="xs">Update cash in Accounts or values in Investments to start tracking {currency} balances.</Text>
                </Card>
              )}
            </div>
          )}
          {current && <>
            <FreshnessCard accounts={accounts} holdings={holdings} currency={currency} onReview={onUpdateValues} />
            <SimpleGrid cols={{ base: 1, sm: 2, lg: base ? 3 : 2 }} spacing="md">
              <Allocation key={currency} item={current} holdings={positions} accounts={active.filter(a => a.currency === currency)} />
              <CashIncome item={current} />
              {base && <EmergencyReserve cashMinor={current.balance_minor} summary={summary} />}
            </SimpleGrid>
            {base && profile.show_fire_calculator && <FreedomCalculator totalWealthMinor={current.total_minor} currency={currency} />}
          </>}
          <SnapshotLedger snapshots={snapshots} reload={reload} />
        </Stack>
      )}
    </Box>
  );
}

function CurrentWealth({ item, accountCount, holdings, latest }: {
  item: CurrencySummary; accountCount: number; holdings: Holding[]; latest?: Snapshot;
}) {
  const fmt = (n: number) => money(n, item.currency);
  const change = latest ? item.total_minor - latest.total_minor : 0;
  const incomplete = holdings.some(h => missingCostBasis(h.value_minor, h.invested_minor));
  const hasBasis = !incomplete && item.invested_minor > 0;
  const gain = item.portfolio_minor - item.invested_minor;
  return (
    <>
      <Text fw={750} className="wealth-amount">{fmt(item.total_minor)}</Text>
      <Text size="xs" c="dimmed">
        {latest ? <><Text span fw={650} c={change > 0 ? 'teal' : change < 0 ? 'red' : 'inherit'}>
          {change > 0 && !getHideBalancesState() ? '+' : ''}{fmt(change)}</Text> since {latest.observed_on}</>
          : 'Cash and investments in active accounts'}
      </Text>
      <div className="wealth-balances">
        <Box>
          <Text size="xs" c="dimmed">Cash</Text>
          <Text fw={650}>{fmt(item.balance_minor)}</Text>
          <Text size="xs" c="dimmed">{accountCount} active {accountCount === 1 ? 'account' : 'accounts'}</Text>
        </Box>
        <Box>
          <Text size="xs" c="dimmed">Investments</Text>
          <Text fw={650}>{fmt(item.portfolio_minor)}</Text>
          <Text size="xs" c="dimmed">{holdings.length} {holdings.length === 1 ? 'position' : 'positions'}</Text>
        </Box>
      </div>
      <Box className="wealth-gain">
        <Text size="xs" c="dimmed">Unrealized gain / loss</Text>
        {hasBasis ? <>
          <Text fw={650} c={gain >= 0 ? 'teal' : 'red'}>
            {fmt(gain)} · {(gain / item.invested_minor * 100).toFixed(1)}%
          </Text>
          <Text size="xs" c="dimmed">{fmt(item.invested_minor)} invested</Text>
        </> : <Text size="xs" c={incomplete ? 'orange' : 'dimmed'}>
          {incomplete ? 'Missing cost basis. Review the invested amounts in Investments.' : 'No cost basis recorded.'}
        </Text>}
      </Box>
    </>
  );
}

function Allocation({ item, holdings, accounts }: { item: CurrencySummary; holdings: Holding[]; accounts: Account[] }) {
  const [selected, setSelected] = useState<string | null>(null);
  const slices = [
    { name: 'Cash', key: 'balance', value: item.balance_minor,
      entries: accounts.map(a => ({ id: a.id, name: a.name, value: a.balance_minor })) },
    ...(item.allocations ?? []).map(a => ({
      name: label(a.asset_class), key: a.asset_class, value: a.value_minor,
      entries: holdings.filter(h => (h.asset_class || 'other') === a.asset_class).map(h => ({
        id: h.id, name: [h.instrument_name || h.instrument_isin, h.account_name].filter(Boolean).join(' · '), value: h.value_minor,
      })),
    })),
  ];
  return (
    <Card withBorder className="section-card" radius="md">
      <h2 className="section-card-title">Asset allocation</h2>
      <Group gap={0} wrap="nowrap" my="sm" h={12} style={{ borderRadius: 10, overflow: 'hidden' }} aria-hidden>
        {item.total_minor > 0 && slices.filter(s => s.value > 0).map(s => (
          <Box key={s.key} h="100%" bg={chipColor(s.name) + '.5'} flex={s.value} title={s.name}
            style={{ cursor: 'pointer', opacity: selected && selected !== s.key ? 0.35 : 1 }}
            onClick={() => setSelected(selected === s.key ? null : s.key)} />
        ))}
      </Group>
      <Accordion value={selected} onChange={setSelected} chevronSize={14} styles={{ label: { paddingBlock: 8 } }}>
        {slices.map(s => (
          <Accordion.Item key={s.key} value={s.key}>
            <Accordion.Control px={0} aria-label={`Explore ${s.name} allocation`}>
              <Group gap={6} wrap="nowrap" pr={4}>
                <Box bg={chipColor(s.name) + '.5'} w={8} h={8} style={{ borderRadius: '50%' }} />
                <Text size="sm" flex={1}>{s.name} <Text span size="xs" c="dimmed">· {s.entries.length}</Text></Text>
                <Text size="sm" fw={600}>{money(s.value, item.currency)}</Text>
                <Text size="xs" c="dimmed" ta="right" w={48}>{item.total_minor ? (100 * s.value / item.total_minor).toFixed(1) + '%' : '—'}</Text>
              </Group>
            </Accordion.Control>
            <Accordion.Panel>
              {s.entries.map(entry => (
                <Group key={entry.id} gap={6} py={3} wrap="nowrap">
                  <Text size="xs" flex={1} style={{ overflowWrap: 'anywhere' }}>{entry.name}</Text>
                  <Text size="xs" fw={600}>{money(entry.value, item.currency)}</Text>
                </Group>
              ))}
            </Accordion.Panel>
          </Accordion.Item>
        ))}
      </Accordion>
    </Card>
  );
}

function CashIncome({ item }: { item: CurrencySummary }) {
  return (
    <Card withBorder className="section-card" radius="md">
      <h2 className="section-card-title">Annual cash income</h2>
      <Text fw={700} size="xl" mt={4}>{money(item.net_revenue_minor, item.currency)} <Text span size="xs" c="dimmed">est. net</Text></Text>
      <Stack gap={5} mt="xs">
        {([['Gross interest', item.gross_revenue_minor], ['Tax', -item.tax_minor], ['Account fees', -item.fees_minor]] as const).map(([name, value]) => (
          <Group key={name} justify="space-between" gap={4}>
            <Text size="sm" c="dimmed">{name}</Text>
            <Text size="sm" fw={600}>{money(value || 0, item.currency)}</Text>
          </Group>
        ))}
      </Stack>
    </Card>
  );
}
