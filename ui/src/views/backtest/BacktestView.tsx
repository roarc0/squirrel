import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  Divider,
  Group,
  MultiSelect,
  NumberInput,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { IconChartLine, IconPlayerPlay } from '@tabler/icons-react';
import { backtestClient, type Account, type Holding, type Instrument } from '../../api';
import type { RunBacktestResponse } from '../../pb/v1/backtest_pb';
import { SectionHeader } from '../../components/SectionHeader';
import { AllocationEditor } from './PortfolioAllocation';
import { colors } from './format';
import { copyPAC, selectPACs, type DraftPlan } from './draft';
import { useProfile } from '../../hooks/useProfile';
import { modelPortfolios } from '../../utils/modelPortfolios';
import { strategy, modelStrategy, validateStrategy, type Strategy } from './comparison';
import { StrategyEditor } from './StrategyEditor';
import { RefreshBacktestData } from './RefreshBacktestData';
import { PortfolioResults } from './PortfolioResults';

export function BacktestView({
  initialDraft,
  initialISIN,
  onReset,
  accounts,
  holdings,
  instruments,
  reload,
}: {
  initialDraft?: string;
  initialISIN?: string;
  onReset: () => void;
  accounts: Account[];
  holdings: Holding[];
  instruments: Instrument[];
  reload: (opts?: { refreshInstruments?: boolean }) => Promise<void>;
}) {
  const eligible = accounts.filter(
    (a) =>
      !a.archived &&
      a.currency === 'EUR' &&
      (a.pac_amount_minor ?? 0) > 0 &&
      holdings.some((h) => h.account_id === a.id && (h.pac_bps ?? 0) > 0) &&
      holdings
        .filter((h) => h.account_id === a.id && (h.pac_bps ?? 0) > 0)
        .every((h) => h.instrument_isin && (!h.pac_frequency || h.pac_frequency === 'monthly')),
  );
  const [plans, setPlans] = useState<DraftPlan[]>(() => {
    if (!initialISIN && eligible.length) return eligible.map(account => copyPAC(account, holdings));
    const allocations = initialISIN ? [{ isin: initialISIN, weight: 100 }] : [];
    return [{ id: 'custom', name: initialISIN ?? 'Custom portfolio', monthly: 300, allocations }];
  });
  const [profile] = useProfile();
  const models = modelPortfolios(profile.draft_portfolios_json);
  const pacs = eligible.map((a) => copyPAC(a, holdings));
  const catalog = new Set(instruments.map((i) => i.isin));
  const [compare, setCompare] = useState(!!initialDraft);
  const [expanded, setExpanded] = useState(true);
  const [monthly, setMonthly] = useState<number | string>(pacs[0]?.monthly ?? 300);
  const [strategies, setStrategies] = useState<Strategy[]>(() => {
    const draft = models.find((m) => m.id === initialDraft);
    return [strategy('A', pacs[0]), draft ? modelStrategy('B', draft, 'target_pct') : strategy('B')];
  });
  const activePlans = compare ? strategies : plans;
  const accountIds = plans.filter((plan) => plan.id !== 'custom').map((plan) => plan.id);
  const [initial, setInitial] = useState<number | string>(0);
  const [period, setPeriod] = useState('max');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [rebalance, setRebalance] = useState('none');
  const [riskFree, setRiskFree] = useState<number | string>(0);
  const [target, setTarget] = useState<number | string>(0);
  const [runId, setRunId] = useState(0);
  const [result, setResult] = useState<RunBacktestResponse>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [dataVersion, setDataVersion] = useState(0);
  const [chartMode, setChartMode] = useState('return');
  const [runInputs, setRunInputs] = useState('');
  const controller = useRef<AbortController | null>(null);
  useEffect(() => {
    // Mantine pauses this panel on navigation. Cancel work but retain the draft.
    setBusy(false);
    setRefreshing(false);
    setRunInputs('');
    return () => controller.current?.abort();
  }, []);
  useEffect(() => {
    // ETF history can be refreshed in another browser tab while this result stays mounted.
    const recheck = () => {
      if (document.visibilityState === 'visible') setRunInputs('');
    };
    window.addEventListener('focus', recheck);
    document.addEventListener('visibilitychange', recheck);
    return () => {
      window.removeEventListener('focus', recheck);
      document.removeEventListener('visibilitychange', recheck);
    };
  }, []);
  const choosePACs = (ids: string[]) => {
    try {
      setPlans(
        ids.length
          ? selectPACs(ids, plans, eligible, holdings)
          : [{ id: 'custom', name: 'Custom portfolio', monthly: 300, allocations: [] }],
      );
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };
  const inputKey = JSON.stringify({
    dataVersion,
    plans: activePlans,
    compare,
    monthly: compare ? monthly : undefined,
    initial,
    period,
    start: period === 'max' ? '' : start,
    end: period === 'max' ? '' : end,
    rebalance,
    riskFree,
    target,
  });
  const refreshIsins = [
    ...new Set(
      activePlans.flatMap((plan) =>
        plan.allocations.filter((a) => a.weight > 0 && catalog.has(a.isin)).map((a) => a.isin),
      ),
    ),
  ];
  const noBudget = compare && !(Number(initial) > 0 || Number(monthly) > 0);
  const blocked =
    refreshing ||
    noBudget ||
    (compare
      ? strategies.some((plan) => validateStrategy(plan, catalog))
      : plans.some(
          (plan) =>
            plan.allocations.every((a) => a.weight <= 0) ||
            plan.allocations.reduce((sum, a) => sum + Math.round(a.weight * 100), 0) > 10000,
        ));

  const run = async () => {
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    setBusy(true);
    setError('');
    try {
      const response = await backtestClient.runBacktest(
        {
          compareStrategies: compare,
          monthlyMinor: compare ? BigInt(Math.round(Number(monthly) * 100)) : 0n,
          draftPlans: activePlans.map((plan) => ({
            id: plan.id,
            name: plan.name,
            monthlyMinor: 'monthly' in plan ? BigInt(Math.round(plan.monthly * 100)) : 0n,
            allocations: plan.allocations
              .filter((a) => a.weight > 0)
              .map((a) => ({ isin: a.isin, weightBps: Math.round(a.weight * 100) })),
          })),
          initialMinor: BigInt(Math.round(Number(initial) * 100)),
          startDate: period === 'max' ? '' : start,
          endDate: period === 'max' ? '' : end,
          rebalance,
          riskFreeRate: Number(riskFree) / 100,
          targetReturn: Number(target) / 100,
        },
        { signal: request.signal },
      );
      if (!request.signal.aborted) {
        setRunId((id) => id + 1);
        setResult(response);
        setRunInputs(inputKey);
        setExpanded(false);
        requestAnimationFrame(() =>
          document.getElementById('backtest-header')?.scrollIntoView({ block: 'start' }),
        );
      }
    } catch (cause) {
      if (!request.signal.aborted) setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      if (!request.signal.aborted) setBusy(false);
    }
  };

  return (
    <Stack gap="sm">
      <div id="backtest-header" style={{ scrollMarginTop: 72 }}>
        <SectionHeader
          title="Portfolio backtest"
          subtitle={
            !expanded
              ? undefined
              : compare
                ? 'Test alternative uses of one EUR budget over the same dates.'
                : 'Replay monthly EUR PACs together or build a custom allocation.'
          }
          actions={
            <SegmentedControl
              aria-label="Backtest mode"
              disabled={busy || refreshing}
              value={compare ? 'compare' : 'portfolio'}
              onChange={(v) => {
                setCompare(v === 'compare');
                setExpanded(true);
                setResult(undefined);
                setError('');
              }}
              data={[
                { value: 'portfolio', label: 'My portfolio' },
                { value: 'compare', label: 'Compare strategies' },
              ]}
            />
          }
        />
      </div>
      <Card
        withBorder={expanded}
        p={expanded ? { base: 'xs', sm: 'md' } : 0}
        bg={expanded ? undefined : 'transparent'}
        radius="md"
      >
        <Stack gap="sm">
          <div hidden={!expanded} inert={busy}>
            <Stack gap="md">
              {compare ? (
                <StrategyEditor
                  plans={strategies}
                  pacs={pacs}
                  models={models}
                  instruments={instruments}
                  catalog={catalog}
                  monthly={Number(monthly)}
                  onChange={setStrategies}
                  key={dataVersion}
                />
              ) : (
                <>
                  <Group align="end">
                    <MultiSelect
                      label="PACs to backtest"
                      placeholder="Choose one or more PACs, or build from scratch"
                      value={accountIds}
                      onChange={choosePACs}
                      data={eligible.map((a) => ({ value: String(a.id), label: a.name }))}
                      clearable
                      searchable
                      style={{ flex: 1, minWidth: 220 }}
                    />
                    <Button variant="subtle" onClick={() => choosePACs([])}>
                      Start from scratch
                    </Button>
                    <Badge color="gray" variant="light">
                      EUR · Dividends reinvested
                    </Badge>
                  </Group>
                  <Text size="xs" c="dimmed">
                    Replace instruments and edit weights directly below. Changes apply only to this backtest;
                    saved PACs stay unchanged.
                  </Text>
                  <AllocationEditor
                    key={dataVersion}
                    plans={plans}
                    instruments={instruments}
                    onChange={setPlans}
                  />
                </>
              )}
              <Group justify="space-between">
                <div>
                  <Text size="sm" fw={500}>
                    Analysis period
                  </Text>
                  <Text size="xs" c="dimmed">
                    Max automatically uses all available shared history, independent of when you created your
                    PAC.
                  </Text>
                </div>
                <SegmentedControl
                  aria-label="Analysis period"
                  value={period}
                  onChange={setPeriod}
                  data={[
                    { value: 'max', label: 'Max history' },
                    { value: 'custom', label: 'Custom dates' },
                  ]}
                />
              </Group>
              {period === 'custom' && (
                <SimpleGrid cols={2}>
                  <TextInput
                    type="date"
                    label="Start date"
                    description="Empty = earliest shared date"
                    value={start}
                    onChange={(e) => setStart(e.currentTarget.value)}
                    max={end || new Date().toISOString().slice(0, 10)}
                  />
                  <TextInput
                    type="date"
                    label="End date"
                    description="Empty = latest shared date"
                    value={end}
                    onChange={(e) => setEnd(e.currentTarget.value)}
                    min={start || undefined}
                    max={new Date().toISOString().slice(0, 10)}
                  />
                </SimpleGrid>
              )}
              {period === 'max' && result && runInputs === inputKey && (
                <Text size="sm" c="blue">
                  Maximum available period: {result.startDate} → {result.endDate}
                </Text>
              )}
              <SimpleGrid cols={{ base: 1, sm: compare ? 3 : 2 }}>
                <NumberInput
                  label="Initial investment (€)"
                  value={initial}
                  onChange={setInitial}
                  min={0}
                  max={1e10}
                  decimalScale={2}
                />
                {compare && (
                  <NumberInput
                    label="Monthly deposit (€)"
                    value={monthly}
                    onChange={setMonthly}
                    min={0}
                    max={1e10}
                    decimalScale={2}
                    error={noBudget && 'Enter an initial or monthly amount'}
                  />
                )}
                <Select
                  label="Rebalancing"
                  value={rebalance}
                  onChange={(v) => setRebalance(v ?? 'none')}
                  data={[
                    { value: 'none', label: 'None · new deposits follow weights' },
                    { value: 'monthly', label: 'Monthly · first calendar day' },
                    { value: 'annually', label: 'Annually · 1 January' },
                  ]}
                />
              </SimpleGrid>
              {!compare && plans.length > 1 && (
                <Text size="xs" c="dimmed">
                  Initial capital is split by PAC budgets, or equally if all are zero.
                </Text>
              )}
              <details>
                <summary style={{ cursor: 'pointer', fontSize: 13 }}>
                  Advanced assumptions · Risk-free {riskFree || 0}% · Sortino target {target || 0}% · Refresh
                  data
                </summary>
                <Stack mt="xs" gap="sm">
                  <SimpleGrid cols={{ base: 1, sm: 2 }}>
                    <NumberInput
                      label="Risk-free rate (% / year)"
                      value={riskFree}
                      onChange={setRiskFree}
                      min={-99}
                      max={100}
                      decimalScale={2}
                    />
                    <NumberInput
                      label="Sortino target (% / year)"
                      value={target}
                      onChange={setTarget}
                      min={-99}
                      max={100}
                      decimalScale={2}
                    />
                  </SimpleGrid>
                  <Divider />
                  <Button size="xs" variant="default" disabled={busy || refreshing} onClick={onReset}>Reset draft from saved PACs</Button>
                  <RefreshBacktestData
                    isins={refreshIsins}
                    disabled={busy}
                    busy={refreshing}
                    onBusyChange={setRefreshing}
                    onComplete={async () => {
                      setDataVersion((version) => version + 1);
                      await reload({ refreshInstruments: true });
                    }}
                  />
                </Stack>
              </details>
              <Text size="xs" c="dimmed">
                Dividends reinvested · Unassigned cash earns 0% · Excludes personal taxes, trading fees and
                inflation.
              </Text>
            </Stack>
          </div>
          <Group justify="space-between" gap="xs">
            {result ? (
              <Button
                size="xs"
                variant="default"
                disabled={busy || refreshing}
                onClick={() => setExpanded(!expanded)}
              >
                {expanded ? 'View results' : 'Edit assumptions'}
              </Button>
            ) : (
              <Text size="xs" c="dimmed">
                Drafts stay in this tab until reload. Saved allocations stay unchanged.
              </Text>
            )}
            <Button
              size="xs"
              leftSection={<IconPlayerPlay size={16} />}
              loading={busy}
              disabled={blocked}
              onClick={() => void run()}
            >
              {compare ? 'Run comparison' : 'Run backtest'}
            </Button>
          </Group>
          {busy && (
            <Group>
              <Text size="xs" c="dimmed" role="status">
                Loading saved histories and fetching missing ones. First runs may take longer.
              </Text>
              <Button
                variant="subtle"
                size="xs"
                onClick={() => {
                  controller.current?.abort();
                  setBusy(false);
                }}
              >
                Cancel
              </Button>
            </Group>
          )}
          {error && (
            <Alert color="red" title="Backtest could not run">
              {error}
            </Alert>
          )}
        </Stack>
      </Card>

      {!compare && !result && !busy && !error && (
        <Card withBorder p="xl" radius="md">
          <Stack align="center" gap="sm">
            <IconChartLine size={32} color={colors[0]} />
            <Text fw={600}>Your strategy, through past markets</Text>
            <Text size="sm" c="dimmed" ta="center">
              Select accounts or build an allocation, then run a backtest to explore returns, downside risk
              and diversification.
            </Text>
          </Stack>
        </Card>
      )}
      {result && (
        <PortfolioResults key={runId} result={result} compare={compare} stale={runInputs !== inputKey}
          chartMode={chartMode} setChartMode={setChartMode} />
      )}
    </Stack>
  );
}
