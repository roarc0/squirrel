import { lazy, useEffect, useMemo, type ComponentProps } from 'react';
import { Group, MultiSelect, NativeSelect } from '@mantine/core';
import type { Account, Holding } from '../../api';
import { SubnavTabs } from '../../components/SubnavTabs';
import { useQueryParam, useQueryParamArray } from '../../hooks/useQueryParam';
import { investmentScope } from './filters';
import { InvestmentsView } from './InvestmentsView';
import './workspace.css';

const PortfolioAnalysis = lazy(() => import('./analysis/PortfolioAnalysis'));
const PerformanceView = lazy(() => import('./performance/PerformanceView'));
const TargetsView = lazy(() => import('./targets/TargetsView'));

type Props = Omit<ComponentProps<typeof InvestmentsView>, 'scope' | 'onClearScope'> & {
  accounts: Account[];
  holdings: Holding[];
  subtab?: string;
  onNavigate: (path: string) => void;
  canRefresh: boolean;
};

export default function InvestmentWorkspace({
  accounts, holdings, subtab, onNavigate, canRefresh, ...props
}: Props) {
  const [ids, setIDs] = useQueryParamArray('accounts');
  const [currency, setCurrency] = useQueryParam('currency');
  // The workspace stays mounted when Back/Forward changes the investment tab.
  useEffect(() => {
    const restoreFilters = () => {
      const params = new URLSearchParams(window.location.search);
      setIDs(params.get('accounts')?.split(',').filter(Boolean) ?? []);
      setCurrency(params.get('currency') ?? '');
    };
    window.addEventListener('popstate', restoreFilters);
    return () => window.removeEventListener('popstate', restoreFilters);
  }, [setIDs, setCurrency]);
  const scope = useMemo(() => investmentScope(accounts, holdings, ids, currency), [accounts, holdings, ids, currency]);
  const shared = { accounts: scope.accounts, holdings: scope.holdings, instruments: props.instruments, reload: props.reload };

  return <>
    <div className="investment-nav">
    <SubnavTabs size="sm" value={subtab ?? 'holdings'}
      onChange={tab => onNavigate(tab === 'holdings' ? 'investments' : 'investments/' + tab)}
      tabs={[
        { value: 'holdings', label: 'Holdings & PAC' },
        { value: 'analysis', label: 'Portfolio Analysis' },
        { value: 'performance', label: 'Performance' },
        { value: 'targets', label: 'Targets' },
      ]}
      rightSection={<Group gap="xs">
        <MultiSelect size="xs" style={{ flex: '1 1 165px', minWidth: 0 }} searchable clearable aria-label="Filter by account"
          placeholder="All active accounts" value={scope.accountIDs} onChange={setIDs}
          data={scope.allAccounts.map(a => ({ value: String(a.id), label: a.name }))} />
        <NativeSelect size="xs" aria-label="Filter by currency" value={scope.currency}
          data={[{ value: '', label: 'All currencies' }, ...scope.currencies]} onChange={e => setCurrency(e.currentTarget.value)} />
      </Group>} />
    </div>
    {subtab === 'analysis' ? <PortfolioAnalysis {...shared} canRefresh={canRefresh} onOpenDetail={props.onOpenDetail}
      allAccounts={scope.allAccounts} allHoldings={scope.allHoldings} /> :
      subtab === 'performance' ? <PerformanceView snapshots={props.snapshots} accounts={scope.accounts} holdings={scope.holdings} instruments={props.instruments} /> :
      subtab === 'targets' ? <TargetsView accounts={scope.accounts} holdings={scope.holdings} reload={props.reload} /> :
      <InvestmentsView {...props} scope={scope} onClearScope={() => { setIDs([]); setCurrency(''); }} />}
  </>;
}
