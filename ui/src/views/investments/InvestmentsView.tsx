import { useState } from 'react';
import { Badge, Box, Button, Group, Text, TextInput } from '@mantine/core';
import { IconPencil, IconPlus, IconSearch } from '@tabler/icons-react';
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
import { SectionHeader } from '../../components/SectionHeader';
import { ViewShell } from '../../components/ViewShell';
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
  const { refreshingISIN, refreshInstrument } = useRefreshInstrument(() => reload({ refreshInstruments: true }));
  const [details, setDetails] = useLocalStorage({
    key: 'squirrel.holdings.details', defaultValue: false, getInitialValueInEffect: false,
  });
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

  const currencies = [...new Set(groups.map(g => g.account.currency))].sort();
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

  return (
    <ViewShell error={error || table.sortError} onCloseError={() => setError('')}>
      <SectionHeader title="Investments" actions={<>
        <Button size="xs" leftSection={<IconPencil size={14} />} onClick={updateSelection}
          disabled={!visibleAccounts.length || (filtering && !shown.length)}>
          {scoped ? 'Update selection' : 'Update values'}
        </Button>
        <Button size="xs" variant="default" leftSection={<IconPlus size={14} />} disabled={!ready} onClick={() => open()}>
          Add investment
        </Button>
      </>} />
      {(currencies.length > 0 || history.length > 0) && (
        <div className="investment-dashboard">
          <div className="investment-overview">
            {history.length > 0 && <InvestmentHistory snapshots={history} />}
            {currencies.length > 0 && <div className="investment-summaries">
              {currencies.map(currency => (
                <InvestmentSummary key={currency} currency={currency} groups={groups.filter(g => g.account.currency === currency)}
                  selected={scope.scoped} details={details} assetClass={selectedAssetClass}
                  onSelectClass={setSelectedAssetClass} onReview={onUpdateValues} />
              ))}
            </div>}
          </div>
        </div>
      )}
      <Box className="holdings-toolbar">
        <Group gap="xs">
          <TextInput size="xs" style={{ flex: '1 1 200px', minWidth: 0 }} type="search" aria-label="Search holdings" placeholder="Search name, ticker or ISIN"
            leftSection={<IconSearch size={15} />} value={filterQuery} onChange={e => setFilterQuery(e.currentTarget.value)} />
          {(reviewCount > 0 || reviewOnly) && (
            <Button size="xs" variant={reviewOnly ? 'filled' : 'light'} color="orange" aria-pressed={reviewOnly}
              title="Show positions with a missing or outdated value or invested amount check"
              onClick={() => setReviewOnly(current => !current)}>
              Needs review ({reviewCount})
            </Button>
          )}
          <HoldingColumns columns={columns} onChange={next => { setDetails(false); setColumns(next); }} />
          <Button size="xs" variant="default" aria-pressed={details} onClick={() => setDetails(v => !v)}>{details ? 'Hide details' : 'Show details'}</Button>
          {scoped && (
            <Button variant="subtle" size="xs" onClick={() => { onClearScope(); setSelectedAssetClass(null); setFilterQuery(''); setReviewOnly(false); }}>
              Clear filters
            </Button>
          )}
        </Group>
        <Group mt={6} gap="xs">
          {selectedAssetClass && <Badge>{label(selectedAssetClass)}</Badge>}
          <Text size="xs" c="dimmed">
            {shown.length} of {activeHoldings.length} positions in active accounts{zeroCount > 0 && ` · ${zeroCount} with zero value`}
            {reviewOnly && ' · Missing checks or older than 7 days'}
            {filtering && ' · Totals include all positions in selected accounts'}
          </Text>
        </Group>
      </Box>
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
          quickEntry={() => onUpdateValues({quick:true, accountIds:[account.id], holdingIds:positions.map(h => h.id), label:account.name})}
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
