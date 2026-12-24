import { useState } from 'react';
import { Badge, Box, Button, Card, Group, MultiSelect, SimpleGrid, Text, TextInput } from '@mantine/core';
import { IconSearch } from '@tabler/icons-react';
import { notifications } from '@mantine/notifications';
import {
  listHoldings,
  deleteHolding,
  importInstruments,
  type Account,
  type Snapshot,
  type Holding,
  type Instrument,
  type TaxRate,
} from '../../api';
import { SnapshotChart } from '../../components/SnapshotChart';
import { AllocationBar } from '../../components/AllocationBar';
import { Empty } from '../../components/Empty';
import { PerformanceResult } from '../../components/PerformanceResult';
import { money, label, percent } from '../../utils/format';
import { useBackendRows } from '../../hooks/useBackendRows';
import { useConfirmDelete } from '../../components/ConfirmDeleteModal';
import { useQueryParamArray } from '../../hooks/useQueryParam';
import { ViewShell } from '../../components/ViewShell';
import { SectionHeader } from '../../components/SectionHeader';
import { HoldingModal } from './HoldingModal';
import { accountPlan } from './pac';
import { filterPositions } from './filters';
import { AccountHoldings } from './AccountHoldings';

export function InvestmentsView({
  onUpdateValues,
  snapshots,
  holdings,
  accounts,
  instruments,
  taxRates,
  reload,
  onOpenDetail,
}: {
  onUpdateValues: () => void;
  snapshots: Snapshot[];
  holdings: Holding[];
  accounts: Account[];
  instruments: Instrument[];
  taxRates: TaxRate[];
  reload: (opts?: { refreshInstruments?: boolean }) => Promise<void>;
  onOpenDetail: (isin: string) => void;
}) {
  const [opened, setOpened] = useState(false);
  const [editing, setEditing] = useState<Holding>();
  const [error, setError] = useState('');
  const [selectedIDs, setAccountIDs] = useQueryParamArray('accounts');
  const [selectedAssetClass, setSelectedAssetClass] = useState<string | null>(null);
  const { confirmDelete, modal: confirmDeleteModal } = useConfirmDelete();
  const [refreshingISIN, setRefreshingISIN] = useState<string | null>(null);
  const [details, setDetails] = useState(false);
  const [filterQuery, setFilterQuery] = useState('');
  const [reviewOnly, setReviewOnly] = useState(false);

  const table = useBackendRows(listHoldings, holdings);
  const activeAccounts = accounts.filter(account => !account.archived);
  const activeAccountIDs = new Set(activeAccounts.map(account => account.id));
  const accountIDs = selectedIDs.filter(id => activeAccountIDs.has(Number(id)));
  const instMap = new Map<number, Instrument>(instruments.map(i => [i.id, i]));

  const open = (holding?: Holding) => {
    setEditing(holding);
    setOpened(true);
  };

  const remove = (holding: Holding) => {
    confirmDelete('investment', `${holding.instrument_name} · ${holding.account_name}`, async () => {
      try {
        await deleteHolding(holding.id);
        await reload();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause));
      }
    });
  };

  const refreshInstrument = async (isin: string) => {
    setRefreshingISIN(isin);
    try {
      const { failedIsins } = await importInstruments([isin]);
      if (failedIsins.length) throw new Error(`Could not import ${isin}`);
      await reload({ refreshInstruments: true });
      notifications.show({ color: 'teal', message: `${isin} data refreshed` });
    } catch (cause) {
      notifications.show({ color: 'red', message: `Failed to refresh ${isin}: ${cause instanceof Error ? cause.message : String(cause)}` });
    } finally {
      setRefreshingISIN(null);
    }
  };

  const ready = activeAccounts.length > 0 && instruments.length > 0;
  const activeHoldings = table.rows.filter(holding => activeAccountIDs.has(holding.account_id));
  const visibleAccounts = activeAccounts.filter(account => accountIDs.length === 0 || accountIDs.includes(String(account.id)));

  const { shown, hidden, reviewCount } = filterPositions(activeHoldings, instMap, {
    accountIDs, query: filterQuery, assetClass: selectedAssetClass, reviewOnly,
  });
  const zeroCount = shown.filter(h => !h.value_minor).length;
  const filtering = Boolean(filterQuery.trim() || selectedAssetClass || reviewOnly);
  const groups = visibleAccounts.map(account => {
    const positions = activeHoldings.filter(h => h.account_id === account.id);
    const rows = shown.filter(h => h.account_id === account.id);
    return { account, positions, rows, plan: accountPlan(account, positions) };
  }).filter(group => group.positions.length || group.plan.budget);
  const displayedGroups = groups.filter(group => group.rows.length || !filtering);

  const totals = new Map<string, {
    value: number; invested: number; count: number; weightedTERNum: number; classes: Map<string, number>;
    budget: number; allocated: number; monthly: boolean; planTERNum: number;
  }>();
  for (const { account, positions, plan } of groups) {
    const summary = totals.get(account.currency) ?? {
      value: 0, invested: 0, count: 0, weightedTERNum: 0, classes: new Map<string, number>(),
      budget: 0, allocated: 0, monthly: true, planTERNum: 0,
    };
    summary.budget += plan.budget;
    summary.allocated += plan.allocated;
    summary.monthly &&= plan.remaining !== undefined;
    summary.planTERNum += plan.allocated * plan.weightedTER;
    for (const h of positions) {
      const assetClass = h.asset_class || 'other';
      summary.value += h.value_minor;
      summary.invested += h.invested_minor;
      summary.count++;
      summary.weightedTERNum += h.value_minor * (h.ter_bps ?? 0);
      summary.classes.set(assetClass, (summary.classes.get(assetClass) ?? 0) + h.value_minor);
    }
    totals.set(account.currency, summary);
  }

  const summaryCount = totals.size + (snapshots.length ? 1 : 0);
  return (
    <ViewShell error={error || table.sortError} onCloseError={() => setError('')}>
      <SectionHeader
        title="Investments"
        subtitle={`${shown.length} of ${activeHoldings.length} positions in active accounts${zeroCount ? ` · ${zeroCount} with zero value` : ''}`}
        actions={<>
          <Button variant="light" onClick={onUpdateValues} disabled={!activeAccounts.length}>Update values</Button>
          <Button disabled={!ready} onClick={() => open()}>Add investment</Button>
        </>}
      />
      <Group gap="xs">
        <MultiSelect size="sm" style={{ flex: '1 1 200px' }} searchable clearable aria-label="Filter by account"
          placeholder="All active accounts" value={accountIDs} onChange={setAccountIDs}
          data={activeAccounts.map(a => ({ value: String(a.id), label: a.name }))} />
        <TextInput size="sm" style={{ flex: '1 1 200px' }} type="search" aria-label="Search holdings" placeholder="Search name, ticker or ISIN"
          leftSection={<IconSearch size={15} />} value={filterQuery} onChange={e => setFilterQuery(e.currentTarget.value)} />
        <Button size="sm" variant="default" aria-pressed={details} onClick={() => setDetails(v => !v)}>{details ? 'Hide details' : 'Show details'}</Button>
        {(filtering || selectedIDs.length > 0) && (
          <Button variant="subtle" size="sm" onClick={() => { setAccountIDs([]); setSelectedAssetClass(null); setFilterQuery(''); setReviewOnly(false); }}>
            Clear filters
          </Button>
        )}
      </Group>
      {summaryCount > 0 && (
        <SimpleGrid cols={{ base: 1, md: Math.min(summaryCount, 2) }}>
          {[...totals].map(([currency, summary]) => (
            <Card key={currency} withBorder className="section-card" p="md" radius="md">
              <Group justify="space-between" align="start">
                <Box>
                  <Text size="xs" c="dimmed">{accountIDs.length ? 'Selected accounts' : 'All active accounts'} · {currency}</Text>
                  <Text size="1.75rem" fw={750}>{money(summary.value, currency)}</Text>
                </Box>
                <Text size="sm" c="dimmed">{summary.count} {summary.count === 1 ? 'investment' : 'investments'}</Text>
              </Group>
              <Group justify="space-between" align="center" mt={5}>
                <Text size="xs" c="dimmed">Invested {money(summary.invested, currency)}</Text>
                <PerformanceResult value={summary.value} invested={summary.invested} currency={currency} />
              </Group>
              <Group justify="space-between" align="center" mt="sm">
                <Text size="xs" c="dimmed">Weighted TER <Text span fw={700} c="dimmed">{summary.value > 0 ? `${(summary.weightedTERNum / summary.value / 100).toFixed(2)}%` : '—'}</Text></Text>
                <Text size="xs" c="dimmed">Annual fees <Text span fw={700} c="orange">{money(Math.round(summary.weightedTERNum / 10000), currency)}</Text></Text>
              </Group>
              <Group justify="space-between" mt="xs" gap={4}>
                <Text size="xs" c="dimmed">Monthly PAC</Text>
                <Text size="xs" fw={600}>{summary.monthly
                  ? `${money(summary.allocated, currency)} of ${money(summary.budget, currency)} assigned`
                  : 'Mixed schedules'}</Text>
              </Group>
              {details && summary.monthly && summary.allocated > 0 && (
                <Text size="xs" c="dimmed">PAC weighted TER {percent(summary.planTERNum / summary.allocated)}</Text>
              )}
              {summary.value > 0 && <AllocationBar
                currency={currency}
                total={summary.value}
                segments={[...summary.classes].map(([assetClass, value]) => ({ label: label(assetClass), value, key: assetClass }))}
                selectedKey={selectedAssetClass}
                onSelectKey={setSelectedAssetClass}
              />}
            </Card>
          ))}
          {snapshots.length > 0 && <Box style={{ gridColumn: totals.size % 2 ? undefined : '1 / -1', minWidth: 0 }}>
            <SnapshotChart snapshots={snapshots} investments />
          </Box>}
        </SimpleGrid>
      )}

      <Group gap="xs">
        {(reviewCount > 0 || reviewOnly) && (
          <Button size="compact-sm" variant={reviewOnly ? 'filled' : 'light'} color="orange" aria-pressed={reviewOnly}
            title="Show positions with a missing or outdated value or invested amount check"
            onClick={() => setReviewOnly(current => !current)}>
            Needs review ({reviewCount})
          </Button>
        )}
        {selectedAssetClass && <Badge>{label(selectedAssetClass)}</Badge>}
        <Text size="xs" c="dimmed" style={{ flex: '1 1 235px' }}>
          {reviewOnly
            ? 'The value or invested amount has no recorded check in the past 7 days.'
            : 'Account % shows current weight. Set PAC share to zero to stop contributions and keep the position.'}
          {filtering && ' Totals include all positions in selected accounts.'}
        </Text>
      </Group>
      {hidden.length > 0 && (
        <Box component="details" fz="xs" c="dimmed" mt="-xs">
          <summary style={{ cursor: 'pointer' }}>{hidden.length} {hidden.length === 1 ? 'position' : 'positions'} hidden by filters</summary>
          {hidden.map(({ holding, reason }) => (
            <Text key={holding.id} size="xs" mt={4}>
              {reason} · {holding.account_name} · {holding.instrument_name || holding.instrument_isin}
            </Text>
          ))}
        </Box>
      )}
      {displayedGroups.length ? displayedGroups.map(({ account, positions, rows, plan }) => (
        <AccountHoldings key={account.id} account={account} plan={plan} positions={positions} rows={rows}
          instruments={instMap} details={details} sort={table.sort} direction={table.direction} onSort={table.sortRows}
          refreshing={refreshingISIN !== null} onRefresh={refreshInstrument}
          openDetail={onOpenDetail} edit={open} remove={remove} reload={reload} />
      )) : !ready && !activeHoldings.length ? (
        <Empty title="Accounts and instruments required" text="Add an active account and an instrument before recording an investment." />
      ) : !activeHoldings.length ? (
        <Empty title="No active investments" text="Add an investment or restore an archived account." />
      ) : (
        <Empty title="No matching investments" text="Choose another account or clear the filters." />
      )}

      {opened && <HoldingModal
        close={() => setOpened(false)}
        holding={editing}
        accounts={activeAccounts}
        instruments={instruments}
        taxRates={taxRates}
        holdings={activeHoldings}
        defaultAccountID={accountIDs.length === 1 ? accountIDs[0] : undefined}
        saved={async () => {
          setOpened(false);
          await reload();
        }}
      />}
      {confirmDeleteModal}
    </ViewShell>
  );
}
