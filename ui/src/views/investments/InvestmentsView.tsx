import { useState } from 'react';
import { Badge, Box, Button, Group, SimpleGrid, Text, TextInput } from '@mantine/core';
import { IconSearch } from '@tabler/icons-react';
import { useRefreshInstrument } from './useRefreshInstrument';
import {
  listHoldings,
  deleteHolding,
  type Snapshot,
  type Holding,
  type Instrument,
  type TaxRate,
} from '../../api';
import { InvestmentHistory } from './InvestmentHistory';
import { InvestmentSummary } from './InvestmentSummary';
import type { ReviewScope } from './review/review';
import { Empty } from '../../components/Empty';
import { label } from '../../utils/format';
import { useBackendRows } from '../../hooks/useBackendRows';
import { useConfirmDelete } from '../../components/ConfirmDeleteModal';
import { useLocalStorage } from '@mantine/hooks';
import { HoldingColumns, defaultColumns, allColumns } from './HoldingColumns';
import { ViewShell } from '../../components/ViewShell';
import { SectionHeader } from '../../components/SectionHeader';
import { HoldingModal } from './HoldingModal';
import { accountPlan } from './pac';
import { filterPositions, type investmentScope } from './filters';
import { AccountHoldings } from './AccountHoldings';

export function InvestmentsView({
  onUpdateValues,
  snapshots,
  scope,
  onClearScope,
  instruments,
  taxRates,
  reload,
  onOpenDetail,
}: {
  onUpdateValues: (scope?: ReviewScope) => void;
  snapshots: Snapshot[];
  scope: ReturnType<typeof investmentScope>;
  onClearScope: () => void;
  instruments: Instrument[];
  taxRates: TaxRate[];
  reload: (opts?: { refreshInstruments?: boolean }) => Promise<void>;
  onOpenDetail: (isin: string) => void;
}) {
  const [opened, setOpened] = useState(false);
  const [editing, setEditing] = useState<Holding>();
  const [error, setError] = useState('');
  const [preferredColumns, setColumns] = useLocalStorage<string[]>({
    key: 'squirrel.holdings.columns', defaultValue: defaultColumns, getInitialValueInEffect: false,
  });
  const [selectedAssetClass, setSelectedAssetClass] = useState<string | null>(null);
  const { confirmDelete, modal: confirmDeleteModal } = useConfirmDelete();
  const { refreshingISIN, refreshInstrument } = useRefreshInstrument(reload);
  const [details, setDetails] = useState(false);
  const columns = details ? allColumns : Array.isArray(preferredColumns) ? preferredColumns : defaultColumns;
  const [filterQuery, setFilterQuery] = useState('');
  const [reviewOnly, setReviewOnly] = useState(false);

  const { allAccounts: activeAccounts, accounts: visibleAccounts, excluded } = scope;
  const table = useBackendRows(listHoldings, scope.allHoldings);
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

  const ready = activeAccounts.length > 0 && instruments.length > 0;
  const activeHoldings = table.rows.filter(holding => scope.active.has(holding.account_id));
  const { shown, hidden, reviewCount } = filterPositions(activeHoldings, instMap, {
    excluded, query: filterQuery, assetClass: selectedAssetClass, reviewOnly,
  });
  const zeroCount = shown.filter(h => !h.value_minor).length;
  const filtering = Boolean(filterQuery.trim() || selectedAssetClass || reviewOnly);
  const groups = visibleAccounts.map(account => {
    const positions = activeHoldings.filter(h => h.account_id === account.id);
    const rows = shown.filter(h => h.account_id === account.id);
    return { account, positions, rows, plan: accountPlan(account, positions) };
  }).filter(group => group.positions.length || group.plan.budget);
  const displayedGroups = groups.filter(group => group.rows.length || !filtering);

  const currencies = [...new Set(groups.map(g => g.account.currency))];
  const scoped = scope.scoped || filtering;
  const updateSelection = () => {
    if (!scoped) return onUpdateValues();
    onUpdateValues({
      accountIds: filtering ? displayedGroups.map(g => g.account.id) : visibleAccounts.map(a => a.id),
      holdingIds: shown.map(h => h.id),
      label: filtering ? 'Filtered investments' : 'Selected accounts',
    });
  };
  // Snapshot positions are aggregated across accounts within a currency.
  const selectedCurrencies = new Set(visibleAccounts.map(a => a.currency));
  const history = scope.scoped ? snapshots.filter(s => selectedCurrencies.has(s.currency)) : snapshots;
  const summaryCount = currencies.length + (history.length ? 1 : 0);
  return (
    <ViewShell error={error || table.sortError} onCloseError={() => setError('')}>
      <SectionHeader
        title="Investments"
        subtitle={`${shown.length} of ${activeHoldings.length} positions in active accounts${zeroCount ? ` · ${zeroCount} with zero value` : ''}`}
        actions={<>
          <Button variant="light" onClick={updateSelection} disabled={!visibleAccounts.length || (filtering && !shown.length)}>{scoped ? 'Update selection' : 'Update values'}</Button>
          <Button disabled={!ready} onClick={() => open()}>Add investment</Button>
        </>}
      />
      <Group gap="xs">
        <TextInput size="sm" style={{ flex: '1 1 200px' }} type="search" aria-label="Search holdings" placeholder="Search name, ticker or ISIN"
          leftSection={<IconSearch size={15} />} value={filterQuery} onChange={e => setFilterQuery(e.currentTarget.value)} />
        <HoldingColumns columns={columns} onChange={next => { setDetails(false); setColumns(next); }} />
        <Button size="sm" variant="default" aria-pressed={details} onClick={() => setDetails(v => !v)}>{details ? 'Hide details' : 'Show details'}</Button>
        {scoped && (
          <Button variant="subtle" size="sm" onClick={() => { onClearScope(); setSelectedAssetClass(null); setFilterQuery(''); setReviewOnly(false); }}>
            Clear filters
          </Button>
        )}
      </Group>
      {summaryCount > 0 && (
        <SimpleGrid cols={{ base: 1, md: Math.min(summaryCount, 2) }}>
          {currencies.map(currency => (
            <InvestmentSummary key={currency} currency={currency} groups={groups.filter(g => g.account.currency === currency)}
              selected={scope.scoped} details={details} assetClass={selectedAssetClass}
              onSelectClass={setSelectedAssetClass} onReview={onUpdateValues} />
          ))}
          {history.length > 0 && <Box style={{ gridColumn: currencies.length % 2 ? undefined : '1 / -1', minWidth: 0 }}>
            <InvestmentHistory snapshots={history} />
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
          instruments={instMap} details={details} columns={columns} snapshots={history} sort={table.sort} direction={table.direction} onSort={table.sortRows}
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
        defaultAccountID={visibleAccounts.length === 1 ? String(visibleAccounts[0].id) : undefined}
        saved={async () => {
          setOpened(false);
          await reload();
        }}
      />}
      {confirmDeleteModal}
    </ViewShell>
  );
}
