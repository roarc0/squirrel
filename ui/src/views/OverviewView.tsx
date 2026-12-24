import { useState, useEffect, useMemo } from 'react';
import {
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Group,
  Modal,
  NumberInput,
  Progress,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { confirmReplacement } from '../utils/snapshot';
import { listSnapshots, createSnapshot, updateSnapshot, deleteSnapshot, type Holding, type Instrument, type Snapshot, type Summary } from '../api';
import { SnapshotChart } from '../components/SnapshotChart';
import { AllocationBar } from '../components/AllocationBar';

import { useBackendRows } from '../hooks/useBackendRows';
import { Empty } from '../components/Empty';
import { DataTable, TableAction, TableActions, type DataColumn } from '../components/DataTable';
import { IconAlertTriangle, IconChartPie, IconPencil, IconTrash } from '@tabler/icons-react';
import { label, localDateISO, missingCostBasis, money } from '../utils/format';
import { useConfirmDelete } from '../components/ConfirmDeleteModal';
import { useProfile } from '../hooks/useProfile';
import { ViewShell } from '../components/ViewShell';


import { SubnavTabs } from '../components/SubnavTabs';
import { DiagnosticsView } from './DiagnosticsView';

type Data = { summary: Summary; accounts: any[]; rates: any[]; taxRates: any[]; instruments: Instrument[]; holdings: Holding[]; snapshots: Snapshot[] };
type Numeric = string | number;

const minor = (value: Numeric | undefined) => (value === '' || value === undefined ? 0 : Math.round(Number(value) * 100));

function StatTile({
  label,
  value,
  hint,
  positive,
  negative,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  hint?: React.ReactNode;
  positive?: boolean;
  negative?: boolean;
}) {
  return (
    <Card withBorder className="stat-card" p="md" radius="md">
      <div className="stat-tile-label">{label}</div>
      <div className={`stat-tile-value ${positive ? 'positive' : negative ? 'negative' : ''}`}>
        {value}
      </div>
      {hint && <div className="stat-tile-hint">{hint}</div>}
    </Card>
  );
}

function EmergencyReserveCard({ cashMinor, summary }: { cashMinor: number; summary: Summary }) {
  const { base_currency: currency, reserve_target_minor: goalMinor, monthly_expenses_minor: monthlyExpenses } = summary;
  const pct = Math.min(100, Math.round((cashMinor / Math.max(1, goalMinor)) * 100));
  const monthsCovered = monthlyExpenses > 0 ? (cashMinor / monthlyExpenses).toFixed(1) : null;

  return (
    <Card withBorder className="solid-inner-card" p="lg" radius="md">
      <div className="solid-card-header">
        <Group gap="xs">
          <Text fw={700} size="sm">Emergency Reserve</Text>
          <Button component="a" href="/settings" size="compact-xs" variant="subtle" color="gray">Edit goal</Button>
        </Group>
        <Badge color={pct >= 100 ? 'teal' : pct >= 50 ? 'blue' : 'orange'} variant="light" size="xs">
          {!goalMinor ? 'No target' : pct >= 100 ? 'Fully Reserved' : `${pct}% Funded`}
        </Badge>
      </div>
      <Group align="baseline" justify="space-between" mt={4}>
        <Text size="xl" fw={750} style={{ fontFamily: 'ui-monospace, monospace' }}>
          {money(cashMinor, currency)}
        </Text>
        <Text size="xs" c="dimmed">
          {goalMinor ? `${summary.reserve_source === 'expenses' ? 'Calculated target' : 'Goal'} · ${money(goalMinor, currency)}` : 'Set a goal or monthly expenses'}
        </Text>
      </Group>
      {goalMinor > 0 && <Progress value={pct} color={pct >= 100 ? 'teal' : pct >= 50 ? 'blue' : 'orange'} animated={pct < 100} radius="xl" mt="xs" />}
      <Text size="xs" c="dimmed" mt={8}>
        {monthsCovered ? `Covers ~${monthsCovered} months of essential living costs.` : 'Set monthly expenses to see coverage.'}
      </Text>
    </Card>
  );
}

function FreedomCalculatorCard({ totalWealthMinor, currency }: { totalWealthMinor: number; currency: string }) {
  const [profile, setProfile] = useProfile();
  const annualExpenses = Math.round(profile.fire_expenses_minor / 100) || 24000;
  const [editing, setEditing] = useState(false);
  const [draftExpenses, setDraftExpenses] = useState<Numeric>(annualExpenses);
  useEffect(() => { setDraftExpenses(Math.round(profile.fire_expenses_minor / 100) || 24000); }, [profile.fire_expenses_minor]);

  const saveExpenses = () => {
    const next = Math.max(1000, Number(draftExpenses) || 24000);
    setProfile({ fire_expenses_minor: next * 100 });
    setEditing(false);
  };

  const wealthEur = totalWealthMinor / 100;
  const swr4Annual = Math.round(totalWealthMinor * 0.04);
  const swr4Monthly = Math.round(swr4Annual / 12);
  const yearsCovered = annualExpenses > 0 ? (wealthEur / annualExpenses).toFixed(1) : '0';
  const targetFireWealthMinor = annualExpenses * 25 * 100;
  const fireProgressPct = Math.min(100, Math.round((totalWealthMinor / Math.max(1, targetFireWealthMinor)) * 100));

  return (
    <Card withBorder className="solid-inner-card" p="lg" radius="md">
      <div className="solid-card-header">
        <Group gap="xs">
          <Text fw={700} size="sm">Financial Independence (FIRE) & SWR</Text>
          <Button size="compact-xs" variant="subtle" color="gray" leftSection={<IconPencil size={12} />} onClick={() => { setDraftExpenses(annualExpenses); setEditing(true); }}>
            Expenses
          </Button>
        </Group>
        <Badge color={fireProgressPct >= 100 ? 'teal' : 'blue'} variant="light" size="xs">
          {fireProgressPct >= 100 ? 'FIRE Target Reached 🎉' : `${fireProgressPct}% to FIRE Target`}
        </Badge>
      </div>
      <SimpleGrid cols={{ base: 1, sm: 3 }} mt="xs">
        <Card withBorder className="stat-card" p="xs" radius="sm" style={{ minHeight: 74 }}>
          <div className="stat-tile-label">4% SWR Safe Income</div>
          <div className="stat-tile-value" style={{ fontSize: '1.15rem', color: 'var(--mantine-color-teal-6)' }}>
            {money(swr4Monthly, currency)}/mo
          </div>
          <div className="stat-tile-hint">{money(swr4Annual, currency)}/yr budget</div>
        </Card>
        <Card withBorder className="stat-card" p="xs" radius="sm" style={{ minHeight: 74 }}>
          <div className="stat-tile-label">Freedom Runway</div>
          <div className="stat-tile-value" style={{ fontSize: '1.15rem' }}>
            {yearsCovered} yrs
          </div>
          <div className="stat-tile-hint">at {money(annualExpenses * 100, currency)}/yr</div>
        </Card>
        <Card withBorder className="stat-card" p="xs" radius="sm" style={{ minHeight: 74 }}>
          <div className="stat-tile-label">Target 25x Wealth</div>
          <div className="stat-tile-value" style={{ fontSize: '1.15rem' }}>
            {money(targetFireWealthMinor, currency)}
          </div>
          <div className="stat-tile-hint">{money(totalWealthMinor, currency)} current</div>
        </Card>
      </SimpleGrid>
      <Progress value={fireProgressPct} color={fireProgressPct >= 100 ? 'teal' : 'blue'} radius="xl" mt="md" />
      <Modal opened={editing} onClose={() => setEditing(false)} title={`Target Annual Living Expenses (${currency})`} size="sm">
        <Stack gap="sm">
          <NumberInput label={`Annual Expenses Goal (${currency}/yr)`} min={1000} value={draftExpenses} onChange={setDraftExpenses} />
          <Text size="xs" c="dimmed">Your estimated yearly budget needed to cover your living costs independently.</Text>
          <Button onClick={saveExpenses}>Save Expenses Goal</Button>
        </Stack>
      </Modal>
    </Card>
  );
}

export function OverviewView({
  data,
  reload,
  onSwitchTab,
  activeSubtab = 'overview',
  onSubtabChange,
}: {
  data: Data;
  reload: () => Promise<void>;
  onSwitchTab: (tab: string) => void;
  activeSubtab?: 'overview' | 'diagnostics';
  onSubtabChange?: (subtab: 'overview' | 'diagnostics') => void;
}) {
  const [profile] = useProfile();
  const [currentSubtab, setCurrentSubtab] = useState<'overview' | 'diagnostics'>(activeSubtab);

  useEffect(() => {
    if (activeSubtab) {
      setCurrentSubtab(activeSubtab);
    }
  }, [activeSubtab]);

  const handleSubtabChange = (tab: 'overview' | 'diagnostics') => {
    setCurrentSubtab(tab);
    onSubtabChange?.(tab);
  };

  const currencies = data.summary.currencies ?? [];
  const diagnostics = data.summary.diagnostics ?? [];

  return (
    <ViewShell>
      <SubnavTabs<'overview' | 'diagnostics'>
        value={currentSubtab}
        onChange={handleSubtabChange}
        tabs={[
          {
            value: 'overview',
            label: 'Overview',
            icon: <IconChartPie size={16} />,
          },
          {
            value: 'diagnostics',
            label: 'Diagnostics',
            icon: <IconAlertTriangle size={16} />,
            badge: diagnostics.length > 0 ? diagnostics.length : undefined,
            badgeColor: 'orange',
          },
        ]}
      />

      {currentSubtab === 'diagnostics' ? (
        <DiagnosticsView
          diagnostics={diagnostics}
          onOpenSettings={() => onSwitchTab('settings')}
          onOpenInvest={() => onSwitchTab('investments')}
        />
      ) : (
        <>
          {currencies.length === 0 ? (
            <Empty title="No accounts yet" text="Add a bank or brokerage account to see your allocation." />
          ) : (
            currencies.map(item => {
              const allocations = (item.allocations ?? []).filter(allocation => allocation.value_minor > 0);

              const instMap = new Map<number, Instrument>(data.instruments.map(i => [i.id, i]));
              const cashRatio = item.total_minor > 0 ? ((item.balance_minor / item.total_minor) * 100).toFixed(1) : '0';

              const holdings = data.holdings.filter(h => (h.currency ?? 'EUR') === item.currency);
              const incomplete = holdings.some(h => missingCostBasis(h.value_minor, h.invested_minor));
              const hasBasis = !incomplete && item.invested_minor > 0;
              const investedChange = item.portfolio_minor - item.invested_minor;
              const investedPct = hasBasis ? ((investedChange / item.invested_minor) * 100).toFixed(1) : '0.0';

              return (
                <Stack key={item.currency} gap="md" mb="xl">
                  {/* Area 1: Summary Lead Section (Faithful to Trade Republic Analyzer) */}
                  <Card withBorder className="section-card" p="md" radius="md">
                    <div className="section-card-header">
                      <div>
                        <h2 className="section-card-title">Summary</h2>
                        <p className="section-card-meta">
                          {data.accounts.filter(a => !a.archived && a.currency === item.currency).length} active accounts · {holdings.length} investment positions · Currency {item.currency}
                        </p>
                      </div>
                      <Badge color="teal" variant="light" size="md">{item.currency}</Badge>
                    </div>

                    <div className="stat-tiles-grid">
                      <StatTile
                        label="Total Net Wealth"
                        value={money(item.total_minor, item.currency)}
                        hint="Consolidated capital across liquid cash and investments."
                      />

                      <StatTile
                        label="Investment Profit"
                        value={
                          hasBasis
                            ? `${investedChange >= 0 ? '+' : ''}${money(investedChange, item.currency)}`
                            : '—'
                        }
                        positive={hasBasis && investedChange >= 0}
                        negative={hasBasis && investedChange < 0}
                        hint={
                          hasBasis
                            ? `Return of ${investedChange >= 0 ? '+' : ''}${investedPct}% on ${money(item.invested_minor, item.currency)} capital paid in.`
                            : incomplete ? 'Missing cost basis. Review the invested amounts in Investments.' : 'No cost basis recorded.'
                        }
                      />

                      <StatTile
                        label="Net Interest Income"
                        value={`${item.net_revenue_minor >= 0 ? '+' : ''}${money(item.net_revenue_minor, item.currency)}/yr`}
                        positive={item.net_revenue_minor >= 0}
                        negative={item.net_revenue_minor < 0}
                        hint={item.gross_revenue_minor > item.net_revenue_minor ? <>
                          <span>Gross +{money(item.gross_revenue_minor, item.currency)}/yr</span>
                          <br />
                          <span>Tax −{money(item.gross_revenue_minor - item.net_revenue_minor, item.currency)}/yr</span>
                        </> : `Gross interest +${money(item.gross_revenue_minor, item.currency)}/yr.`}
                      />

                      <StatTile
                        label="Liquid Cash"
                        value={money(item.balance_minor, item.currency)}
                        hint={`${cashRatio}% liquidity ratio · Gross interest +${money(item.gross_revenue_minor, item.currency)}/yr.`}
                      />
                    </div>
                  </Card>

                  {/* Area 2: Asset Allocation & Composition */}
                  <Card withBorder className="section-card" p="md" radius="md">
                    <div className="section-card-header">
                      <div>
                        <h2 className="section-card-title">Asset Allocation</h2>
                        <p className="section-card-meta">
                          Distribution across liquid cash and investment asset classes
                        </p>
                      </div>
                      <Text size="xs" c="dimmed">
                        Total Assets: <Text span fw={750} c="inherit">{money(item.total_minor, item.currency)}</Text>
                      </Text>
                    </div>
                    <Card withBorder className="solid-inner-card" p="sm" radius="md">
                      <AllocationBar
                        currency={item.currency}
                        total={item.total_minor}
                        segments={[
                          { label: 'Cash', value: item.balance_minor },
                          ...allocations.map(a => ({ label: label(a.asset_class), value: a.value_minor })),
                        ]}
                      />
                    </Card>
                    <SimpleGrid cols={{ base: 1, sm: 2, md: 3, lg: 4 }} spacing="sm" mt="sm">
                      <Card withBorder className="asset-card" p="sm" radius="md">
                        <Group justify="space-between" align="center">
                          <Group gap={6}>
                            <Box w={8} h={8} style={{ borderRadius: '50%', background: 'var(--mantine-color-cyan-5)' }} />
                            <Text size="xs" fw={700}>Liquid Cash</Text>
                          </Group>
                          <Badge size="xs" variant="light" color="cyan">{cashRatio}%</Badge>
                        </Group>
                        <Text size="md" fw={750} mt={4} style={{ fontVariantNumeric: 'tabular-nums' }}>
                          {money(item.balance_minor, item.currency)}
                        </Text>
                        <Text size="xs" c="dimmed">
                          Net interest: +{money(item.net_revenue_minor, item.currency)}/yr
                        </Text>
                      </Card>
                      {allocations.map(a => {
                        const sharePct = item.total_minor > 0 ? ((a.value_minor / item.total_minor) * 100).toFixed(1) : '0';
                        const matchingCount = data.holdings.filter(h => {
                          if ((h.currency ?? 'EUR') !== item.currency) return false;
                          const inst = instMap.get(h.instrument_id);
                          return (inst?.asset_class ?? 'equity') === a.asset_class;
                        }).length;

                        return (
                          <Card key={a.asset_class} withBorder className="asset-card" p="sm" radius="md">
                            <Group justify="space-between" align="center">
                              <Group gap={6}>
                                <Box w={8} h={8} style={{ borderRadius: '50%', background: 'var(--mantine-color-teal-5)' }} />
                                <Text size="xs" fw={700}>{label(a.asset_class)}</Text>
                              </Group>
                              <Badge size="xs" variant="light" color="teal">{sharePct}%</Badge>
                            </Group>
                            <Text size="md" fw={750} mt={4} style={{ fontVariantNumeric: 'tabular-nums' }}>
                              {money(a.value_minor, item.currency)}
                            </Text>
                            <Text size="xs" c="dimmed">
                              {matchingCount > 0 ? `${matchingCount} position${matchingCount > 1 ? 's' : ''}` : 'Allocated assets'}
                            </Text>
                          </Card>
                        );
                      })}
                    </SimpleGrid>
                  </Card>

                  {item.currency === data.summary.base_currency && (
                  <Card withBorder className="section-card" p="md" radius="md">
                    <div className="section-card-header">
                      <div>
                        <h2 className="section-card-title">Financial Independence & Milestones</h2>
                        <p className="section-card-meta">
                          Emergency liquidity reserves and safe withdrawal capacity ({item.currency})
                        </p>
                      </div>
                    </div>
                    <SimpleGrid cols={{ base: 1, md: profile.show_fire_calculator ? 2 : 1 }} spacing="sm">
                      <EmergencyReserveCard cashMinor={item.balance_minor} summary={data.summary} />
                      {profile.show_fire_calculator && (
                        <FreedomCalculatorCard totalWealthMinor={item.total_minor} currency={item.currency} />
                      )}
                    </SimpleGrid>
                  </Card>
                  )}
                </Stack>
              );
            })
          )}
          <SnapshotHistory snapshots={data.snapshots} currency={data.summary.base_currency} reload={reload} />
        </>
      )}
    </ViewShell>
  );
}

function SnapshotHistory({ snapshots, currency, reload }: { snapshots: Snapshot[]; currency: string; reload: () => Promise<void> }) {
  const [observedOn, setObservedOn] = useState(localDateISO);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<Snapshot>();
  const [error, setError] = useState('');
  const { confirmDelete, modal: confirmDeleteModal } = useConfirmDelete();
  const table = useBackendRows(listSnapshots, snapshots, 'date', 'desc');

  const displayRows = useMemo(() => {
    const rows = [...table.rows];
    if (!table.sort || (table.sort === 'date' && table.direction === 'desc')) {
      return rows.sort((a, b) => b.observed_on.localeCompare(a.observed_on));
    }
    if (table.sort === 'date' && table.direction === 'asc') {
      return rows.sort((a, b) => a.observed_on.localeCompare(b.observed_on));
    }
    return rows;
  }, [table.rows, table.sort, table.direction]);

  const deltaMap = useMemo(() => {
    const map = new Map<string, { diff: number; pct: number }>();
    const byCurrency = new Map<string, Snapshot[]>();
    for (const s of snapshots) {
      const list = byCurrency.get(s.currency) || [];
      list.push(s);
      byCurrency.set(s.currency, list);
    }
    for (const [, list] of byCurrency) {
      list.sort((a, b) => a.observed_on.localeCompare(b.observed_on));
      for (let i = 0; i < list.length; i++) {
        if (i === 0) {
          map.set(`${list[i].id}-${list[i].currency}`, { diff: 0, pct: 0 });
        } else {
          const prev = list[i - 1];
          const diff = list[i].total_minor - prev.total_minor;
          const pct = prev.total_minor > 0 ? (diff / prev.total_minor) * 100 : 0;
          map.set(`${list[i].id}-${list[i].currency}`, { diff, pct });
        }
      }
    }
    return map;
  }, [snapshots]);

  const removeSnapshot = (item: Snapshot) => {
    const currencies = snapshots.filter(row => row.id === item.id).map(row => row.currency);
    confirmDelete('snapshot', item.observed_on, async () => {
      await deleteSnapshot(item.id, currencies.length > 1);
      await reload();
    }, `This removes every entry for this date across ${currencies.join(', ')}.`);
  };

  const columns: DataColumn<Snapshot>[] = [
    { key: 'date', label: 'Date', sortable: true, render: item => new Date(`${item.observed_on}T00:00:00`).toLocaleDateString() },
    { key: 'currency', label: 'Currency', sortable: true, render: item => <Badge variant="light" color="teal" size="xs">{item.currency}</Badge> },
    { key: 'cash', label: 'Cash', sortable: true, align: 'right', render: item => <span style={{ fontFamily: 'ui-monospace, monospace' }}>{money(item.cash_minor, item.currency)}</span> },
    { key: 'portfolio', label: 'Investments', sortable: true, align: 'right', render: item => <span style={{ fontFamily: 'ui-monospace, monospace' }}>{money(item.portfolio_minor, item.currency)}</span> },
    { key: 'total', label: 'Total', sortable: true, align: 'right', render: item => <Text fw={750} style={{ fontFamily: 'ui-monospace, monospace' }}>{money(item.total_minor, item.currency)}</Text> },
    {
      key: 'change',
      label: 'Change',
      sortable: false,
      align: 'right',
      render: item => {
        const delta = deltaMap.get(`${item.id}-${item.currency}`);
        if (!delta || (delta.diff === 0 && delta.pct === 0)) {
          return <Text size="xs" c="dimmed">—</Text>;
        }
        const isPositive = delta.diff >= 0;
        return (
          <Group gap={6} justify="flex-end" wrap="nowrap">
            <Text
              size="xs"
              fw={700}
              c={isPositive ? 'teal' : 'red'}
              style={{ fontFamily: 'ui-monospace, monospace' }}
            >
              {isPositive ? '+' : ''}{money(delta.diff, item.currency)}
            </Text>
            <Badge
              size="xs"
              variant="light"
              color={isPositive ? 'teal' : 'red'}
              style={{ fontFamily: 'ui-monospace, monospace' }}
            >
              {isPositive ? '+' : ''}{delta.pct.toFixed(1)}%
            </Badge>
          </Group>
        );
      },
    },
    {
      key: 'actions',
      align: 'right',
      render: item => (
        <TableActions>
          <TableAction label="Edit snapshot" onClick={() => setEditing(item)}>
            <IconPencil size={14} />
          </TableAction>
          <TableAction label="Delete snapshot" color="red" onClick={() => removeSnapshot(item)}>
            <IconTrash size={14} />
          </TableAction>
        </TableActions>
      ),
    },
  ];

  const save = async () => {
    setSaving(true);
    try {
      const replaceId = confirmReplacement(snapshots, observedOn);
      if (replaceId === null) return;
      await createSnapshot(observedOn, replaceId);
      setError('');
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Stack gap="lg">
      <SnapshotChart snapshots={snapshots} defaultCurrency={currency} />

      {/* Area 5: Snapshots History Ledger */}
      <Card withBorder className="section-card" p="md" radius="md">
        <div className="section-card-header">
          <div>
            <h2 className="section-card-title">Snapshots Ledger</h2>
            <p className="section-card-meta">
              Periodic historical snapshots of cash reserves and investment balances
            </p>
          </div>
          <Group align="end">
            <TextInput
              type="date"
              size="xs"
              label="Snapshot date"
              value={observedOn}
              onChange={event => setObservedOn(event.currentTarget.value)}
            />
            <Button size="xs" loading={saving} onClick={() => void save()}>
              Save snapshot
            </Button>
          </Group>
        </div>

        {(error || table.sortError) && <Alert color="red" mb="sm">{error || table.sortError}</Alert>}

        {snapshots.length === 0 ? (
          <Empty title="No snapshots yet" text="Update your balances and holdings, then save the current situation." />
        ) : (
          <DataTable
            rows={displayRows}
            columns={columns}
            rowKey={item => `${item.id}-${item.currency}`}
            minWidth={820}
            sort={table.sort}
            direction={table.direction}
            onSort={(key, direction) => void table.sortRows(key, direction)}
            compact
            stickyHeader
          />
        )}
      </Card>

      <SnapshotModal
        key={editing ? `${editing.id}-${editing.currency}` : 'closed'}
        snapshot={editing}
        close={() => setEditing(undefined)}
        saved={async () => {
          setEditing(undefined);
          await reload();
        }}
      />
      {confirmDeleteModal}
    </Stack>
  );
}

function SnapshotModal({ snapshot, close, saved }: { snapshot?: Snapshot; close: () => void; saved: () => Promise<void> }) {
  const [form, setForm] = useState<{ date: string; cash: Numeric; invested: Numeric; portfolio: Numeric }>(() => snapshot ? { date: snapshot.observed_on, cash: snapshot.cash_minor / 100, invested: snapshot.invested_minor / 100, portfolio: snapshot.portfolio_minor / 100 } : { date: '', cash: 0, invested: 0, portfolio: 0 }); const [error, setError] = useState('');
  const save = async () => { if (!snapshot) return; try { await updateSnapshot(snapshot.id, { observed_on: form.date, currency: snapshot.currency, cash_minor: minor(form.cash), invested_minor: minor(form.invested), portfolio_minor: minor(form.portfolio) }); await saved(); } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); } };
  return <Modal opened={Boolean(snapshot)} onClose={close} title="Correct snapshot"><Stack>{error && <Alert color="red">{error}</Alert>}<SimpleGrid cols={2}><TextInput type="date" label="Date" value={form.date} onChange={event => setForm({ ...form, date: event.currentTarget.value })} /><TextInput readOnly label="Currency" value={snapshot?.currency ?? ''} /><NumberInput min={0} decimalScale={2} label="Cash" value={form.cash} onChange={value => setForm({ ...form, cash: value })} /><NumberInput min={0} decimalScale={2} label="Amount invested" value={form.invested} onChange={value => setForm({ ...form, invested: value })} /><NumberInput min={0} decimalScale={2} label="Investments" value={form.portfolio} onChange={value => setForm({ ...form, portfolio: value })} /></SimpleGrid><Group justify="space-between"><Text size="sm" c="dimmed">Corrected total</Text><Text fw={700}>{money(minor(form.cash) + minor(form.portfolio), snapshot?.currency ?? 'EUR')}</Text></Group><Text size="xs" c="dimmed">The date applies to every currency in this snapshot. Changing amounts replaces the breakdown for this currency with corrected totals.</Text><Group justify="end"><Button onClick={() => void save()}>Save correction</Button></Group></Stack></Modal>;
}
