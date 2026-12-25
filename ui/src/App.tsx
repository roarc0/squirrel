import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { storeDraft } from './views/investments/review/reviewDraft';
import type { ReviewScope } from './views/investments/review/review';
import { IconEye, IconEyeOff, IconSearch, IconRefresh } from '@tabler/icons-react';
import {
  Burger,
  ActionIcon,
  Modal,
  Button,
  Drawer,
  Paper,
  Stack,
  Tabs,
  Text,
  MantineProvider,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { notifications, Notifications } from '@mantine/notifications';
import {
  getSummary,
  listAccounts,
  listInstruments,
  type Account,
  type Summary,
} from './api';
import { ScrollPosition } from './components/ScrollPosition';
import { AppSkeleton, InitialSkeleton } from './components/AppSkeleton';
import { OpenResource, Resources } from './components/resources/Resources';
import { createRowReader, rowsForRoute, routeRows, type RowKey, type Rows } from './hooks/routeRows';
import { useQueryParam } from './hooks/useQueryParam';
import { locationRoute, useWorkspaceRoute } from './hooks/useWorkspaceRoute';
import {
  warmPage, OverviewView, AccountsView, BacktestView, SandboxView, InstrumentFinderView, InstrumentDetailView,
  InvestmentWorkspace, AgentView, BtpRankView, MarketContextView, SettingsView,
} from './pages';
import { activateSession, captureTokenFromURL, clearToken, fetchMe, isUnauthenticatedError, listSignedInUsers, rememberSession, removeSession, type AuthUser } from './auth';
import { LoginView } from './views/LoginView';
import { flushProfile, loadProfile, resetProfile, useProfile } from './hooks/useProfile';
import { useAIConfig } from './hooks/useAIConfig';
import { agentSettings, agentStatus, runningLocalModel } from './utils/agentSettings';
import { useContinuousRefresh } from './hooks/useContinuousRefresh';
import { Sidebar } from './components/Sidebar';
import { type ThemeAccent, type ThemeScheme, resolveUserTheme, saveUserThemeLocally, buildMantineTheme, themeCssResolver } from './utils/userTheme';
import { LoadError } from './components/LoadError';
import { errorMessage } from './utils/errorMessage';
import { SquirrelIcon, SquirrelBrandLogo } from './components/SquirrelLogo';

const UpdateSituationModal = lazy(() => import('./views/investments/review/UpdateSituationModal').then(m => ({ default: m.UpdateSituationModal })));
const QuickSearchModal = lazy(() => import('./components/QuickSearchModal').then(m => ({ default: m.QuickSearchModal })));

type Data = { summary: Summary; accounts: Account[] } & Partial<Rows>;
const noRows: RowKey[] = [];
const emptyRows: Rows = { instruments: [], rates: [], taxRates: [], holdings: [], snapshots: [] };
type ReloadOptions = {
  refreshInstruments?: boolean;
  onLoaded?: () => void;
};

export default function App() {
  const [pickedFunds, setPickedFunds] = useState<string[]>([]);
  const [backtest, setBacktest] = useState<{ draft?: string; isin?: string; revision: number }>();
  const resetWorkspace = useCallback(() => {
    setPickedFunds([]);
    setBacktest(undefined);
  }, []);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [signedInUsers, setSignedInUsers] = useState<AuthUser[]>(listSignedInUsers);
  const [data, setData] = useState<Data>();
  const { config: ai, refresh: refreshAI } = useAIConfig(Boolean(data) && !needsLogin);
  const dataRef = useRef<Data | undefined>(undefined);
  dataRef.current = data;
  const [error, setError] = useState('');
  const [reloading, setReloading] = useState(false);
  const reader = useRef<ReturnType<typeof createRowReader>>(null);
  const loadId = useRef(0);
  const load = useCallback(async (opts?: ReloadOptions) => {
    const request = ++loadId.current;
    setReloading(true);
    if (!dataRef.current) setError('');
    captureTokenFromURL();
    try {
      const cached = dataRef.current;
      const initial = locationRoute();
      if (!cached) warmPage(initial.section === 'instruments' && initial.subtab ? 'detail' : initial.section);
      // Refresh every previously opened slice after a write, including empty results.
      const keys = cached
        ? (Object.keys(emptyRows) as RowKey[]).filter(key => key === 'instruments' ? opts?.refreshInstruments : cached[key] !== undefined)
        : rowsForRoute(initial);
      const readRows = createRowReader();
      const [summary, accounts, rows, user] = await Promise.all([
        getSummary(), listAccounts(), readRows(keys), fetchMe(), loadProfile(),
      ]);
      if (request !== loadId.current) return;
      reader.current = readRows;
      opts?.onLoaded?.();
      setData(prev => ({ instruments: prev?.instruments, summary, accounts, ...rows }));
      setNeedsLogin(false);
      setError('');
      setCurrentUser(user);
      if (user) setSignedInUsers(rememberSession(user));
    } catch (cause) {
      if (request !== loadId.current) return;
      if (isUnauthenticatedError(cause)) {
        setData(undefined);
        resetWorkspace();
        setNeedsLogin(true);
        return;
      }
      setError(errorMessage(cause));
    } finally {
      if (request === loadId.current) setReloading(false);
    }
  }, [resetWorkspace]);
  useEffect(() => {
    void load();
    const refresh = () => void load();
    window.addEventListener('reserveChanged', refresh);
    return () => window.removeEventListener('reserveChanged', refresh);
  }, [load]);

  const switchAccount = async (googleID: string) => {
    if (googleID === currentUser?.google_id) return;
    if (!await flushProfile()) return;
    if (!activateSession(googleID)) return;
    loadId.current++;
    dataRef.current = undefined;
    resetWorkspace();
    resetProfile();
    setCurrentUser(null);
    setData(undefined);
    setMobileNavOpened(false);
    setQuickSearchOpened(false);
    setUpdateMode(null);
    await load();
  };

  const addAccount = async () => {
    if (!await flushProfile()) return;
    window.location.assign('/auth/login/google?select=1');
  };

  const signOut = async () => {
    if (!await flushProfile() && !window.confirm('Profile edits could not be saved. Sign out and discard them?')) return;
    storeDraft(currentUser?.google_id || 'guest');
    const remaining = currentUser ? removeSession(currentUser.google_id) : [];
    if (!currentUser) clearToken();
    loadId.current++;
    dataRef.current = undefined;
    resetWorkspace();
    resetProfile();
    setSignedInUsers(remaining);
    setCurrentUser(null);
    setData(undefined);
    setMobileNavOpened(false);
    setQuickSearchOpened(false);
    setUpdateMode(null);
    if (remaining.length > 0) await load();
    else setNeedsLogin(true);
  };

  const [updateMode, setUpdateMode] = useState<'values' | 'cash' | ReviewScope | null>(null);
  const [resource, setResource] = useQueryParam('resource');
  const [quickSearchOpened, setQuickSearchOpened] = useState(false);
  const [mobileNavOpened, setMobileNavOpened] = useState(false);
  const { tick: refreshTick, toggle: handleToggleRefresh } = useContinuousRefresh(currentUser?.google_id);
  useEffect(() => {
    const previous = dataRef.current?.instruments;
    if (refreshTick?.phase !== 'waiting' || refreshTick.hasError || !previous) return;
    let active = true;
    listInstruments().then(instruments => {
      if (active) setData(current => current?.instruments === previous ? { ...current, instruments: instruments ?? [] } : current);
    }).catch(() => {});
    return () => { active = false; };
  }, [refreshTick, currentUser?.google_id]);
  const isMobile = useMediaQuery('(max-width: 48em)', undefined, { getInitialValueInEffect: false });
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    return localStorage.getItem('squirrel.sidebarCollapsed') === 'true';
  });

  const handleToggleSidebar = () => {
    setSidebarCollapsed(prev => {
      const next = !prev;
      localStorage.setItem('squirrel.sidebarCollapsed', String(next));
      return next;
    });
  };

  const [profile, setProfileField] = useProfile();
  const hideBalances = profile.hide_balances;
  const { route, navigate, openSubtab } = useWorkspaceRoute(profile.active_tab);
  const activeTab = route.section;
  const panelKeys = rowsForRoute(route);
  const dialogKeys = updateMode ? routeRows.review : quickSearchOpened ? routeRows.search : noRows;
  const pending = (key:RowKey) => data?.[key] === undefined;
  const panelLoading = panelKeys.some(pending);
  const dialogLoading = dialogKeys.some(pending);
  const missing = useMemo(() => [...new Set([...panelKeys, ...dialogKeys])].filter(key => data?.[key] === undefined),
    [data, panelKeys, dialogKeys]);
  const [rowsError, setRowsError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    setRowsError('');
    const readRows = reader.current;
    if (!data || !readRows || !missing.length) return;
    let active = true;
    readRows(missing).then(rows => {
      if (active) setData(current => current === data ? { ...current, ...rows } : current);
    }).catch(cause => {
      if (!active || reader.current !== readRows) return;
      if (isUnauthenticatedError(cause)) {
        setData(undefined);
        resetWorkspace();
        setNeedsLogin(true);
      } else setRowsError(errorMessage(cause));
    });
    return () => {active = false;};
  }, [data, missing, retry, resetWorkspace]);
  useEffect(() => {
    if (activeTab === 'backtest' && data && !panelLoading && !backtest) setBacktest({ revision: 0 });
  }, [activeTab, data, panelLoading, backtest]);


  const compareFund = (isin: string) => {
    if (!pickedFunds.includes(isin)) {
      if (pickedFunds.length >= 5) {
        notifications.show({ color: 'orange', message: 'Remove a fund in Finder before comparing more than five.' });
        return;
      }
      setPickedFunds([...pickedFunds, isin]);
    }
    navigate('instruments');
  };

  const startBacktest = (source: { draft: string } | { isin: string }) => {
    if (backtest && !window.confirm('Replace the current Backtest inputs and results? Saved investments stay unchanged.')) return;
    setBacktest({ ...source, revision: (backtest?.revision ?? 0) + 1 });
    navigate('backtest');
  };

  const setHideBalances = (fn: boolean | ((prev: boolean) => boolean)) => {
    const next = typeof fn === 'function' ? fn(profile.hide_balances) : fn;
    setProfileField({ hide_balances: next });
  };

  const [scheme, setScheme] = useState<ThemeScheme>(() => {
    return resolveUserTheme(profile.theme, currentUser?.google_id).scheme;
  });
  const [accent, setAccent] = useState<ThemeAccent>(() => {
    return resolveUserTheme(profile.theme, currentUser?.google_id).accent;
  });

  const theme = useMemo(() => buildMantineTheme(accent), [accent]);

  useEffect(() => {
    const resolved = resolveUserTheme(profile.theme, currentUser?.google_id);
    setScheme(resolved.scheme);
    setAccent(resolved.accent);
    saveUserThemeLocally(currentUser?.google_id || 'guest', resolved.scheme, resolved.accent);
    document.documentElement.setAttribute('data-accent', resolved.accent);
  }, [profile.theme, currentUser?.google_id]);

  const applyTheme = (s: ThemeScheme, a: ThemeAccent) => {
    const userKey = currentUser?.google_id || 'guest';
    const commit = () => {
      setScheme(s);
      setAccent(a);
      saveUserThemeLocally(userKey, s, a);
      document.documentElement.setAttribute('data-accent', a);
      setProfileField({ theme: `${s}:${a}` });
    };

    if ('startViewTransition' in document) {
      (document as any).startViewTransition(commit);
    } else {
      commit();
    }
  };

  // Global Keyboard Shortcuts (⌘H for balances, ⌘B for sidebar, ⌘K / / for search)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isCmdOrCtrl = e.metaKey || e.ctrlKey;
      const target = e.target as HTMLElement;
      const isEditable = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

      if (isCmdOrCtrl && e.key.toLowerCase() === 'h') {
        e.preventDefault();
        setHideBalances(v => !v);
        notifications.show({
          color: 'teal',
          title: 'Shortcut: Balances Toggled',
          message: profile.hide_balances ? 'Showing balances' : 'Hiding balances',
          autoClose: 1800,
        });
      } else if (isCmdOrCtrl && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        if (isMobile) setMobileNavOpened(opened => !opened);
        else handleToggleSidebar();
      } else if (!isEditable && (e.key === '/' || (isCmdOrCtrl && e.key.toLowerCase() === 'k'))) {
        e.preventDefault();
        if (!resource) setQuickSearchOpened(true);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [profile.hide_balances, isMobile, resource]);

  if (needsLogin) {
    return (
      <MantineProvider theme={theme} forceColorScheme={scheme} cssVariablesResolver={themeCssResolver}>
        <Notifications position="top-right" />
        <LoginView />
      </MantineProvider>
    );
  }
  if (!data) {
    return (
      <MantineProvider theme={theme} forceColorScheme={scheme} cssVariablesResolver={themeCssResolver}>
        <Notifications position="top-right" />
        {error ? (
          <main className="shell" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '80vh' }}>
            <Paper withBorder p="xl" radius="lg" style={{ maxWidth: 460, textAlign: 'center', margin: '0 auto' }}>
              <Stack align="center" gap="md">
                <SquirrelIcon size={48} />
                <Text fw={750} size="lg">Could Not Connect to Squirrel</Text>
                <Text size="sm" c="dimmed">{error}</Text>
                <Button leftSection={<IconRefresh size={16} />} color="teal" onClick={() => void load()}>
                  Retry Connection
                </Button>
              </Stack>
            </Paper>
          </main>
        ) : <InitialSkeleton mobile={isMobile} collapsed={sidebarCollapsed} />}
      </MantineProvider>
    );
  }

  const readyData = { ...emptyRows, ...data };
  const loadingRows = rowsError ? <Stack align="center" py="xl" role="alert">
    <Text size="sm" c="red">{rowsError}</Text>
    <Button size="xs" onClick={()=>setRetry(n=>n+1)}>Retry loading data</Button>
  </Stack> : <AppSkeleton />;

  const navigation = (
    <Sidebar
      collapsed={!isMobile && sidebarCollapsed}
      mobile={isMobile}
      onToggleCollapse={handleToggleSidebar}
      activeTab={activeTab}
      onIntent={warmPage}
      onNavigate={tab => { navigate(tab); setMobileNavOpened(false); }}
      agentStatus={agentStatus(profile.ai_settings_json, ai)}
      diagnostics={data.summary.diagnostics ?? []}
      accountsCount={data.accounts.length}
      currentUser={currentUser}
      signedInUsers={signedInUsers}
      hideBalances={hideBalances}
      onToggleHideBalances={() => setHideBalances(v => !v)}
      onOpenResources={() => { setMobileNavOpened(false); setResource('index'); }}
      onOpenSearch={() => { setMobileNavOpened(false); setQuickSearchOpened(true); }}
      onAddAccount={() => void addAccount()}
      onSwitchAccount={googleID => void switchAccount(googleID)}
      onSignOut={() => void signOut()}
      scheme={scheme}
      accent={accent}
      onApplyTheme={applyTheme}
      enableBtp={Boolean(profile.enable_btp_ranks)}
      squirrelIcon={<SquirrelIcon size={26} />}
      squirrelBrandLogo={<SquirrelBrandLogo size={24} />}
      refreshTick={refreshTick}
      onToggleRefresh={() => void handleToggleRefresh()}
    />
  );

  const guideAgent = resource && ai ? agentSettings(profile.ai_settings_json, ai) : undefined;
  const ready = guideAgent?.provider !== 'local' || runningLocalModel(guideAgent.endpoint, ai);
  return (
    <MantineProvider theme={theme} forceColorScheme={scheme} cssVariablesResolver={themeCssResolver}>
      <Notifications position="top-right" />
      <OpenResource value={setResource}>
      <Resources resource={resource} mobile={isMobile} agent={ready ? guideAgent : undefined} />
      <div className="app-layout">
      {isMobile ? (
        <>
          {!mobileNavOpened && (
            <header className="mobile-header">
              <Burger opened={false} onClick={() => setMobileNavOpened(true)} aria-label="Open navigation" size="sm" />
              <SquirrelBrandLogo size={20} />
              <ActionIcon variant="subtle" color="gray" ml="auto" size="lg" aria-label={hideBalances ? 'Show balances' : 'Hide balances'}
                onClick={() => setHideBalances(v => !v)}>
                {hideBalances ? <IconEyeOff size={19} /> : <IconEye size={19} />}
              </ActionIcon>
              <ActionIcon variant="subtle" color="gray" size="lg" aria-label="Search portfolio" onClick={() => setQuickSearchOpened(true)}>
                <IconSearch size={19} />
              </ActionIcon>
            </header>
          )}
          <Drawer
            className="mobile-nav-drawer"
            opened={mobileNavOpened}
            onClose={() => setMobileNavOpened(false)}
            title={<SquirrelBrandLogo size={22} />}
            size={280}
            padding={0}
          >
            {navigation}
          </Drawer>
        </>
      ) : navigation}

      <div className="app-main-content">
        <main className="app-content-container">
          {error && (
            <div style={{ position: 'sticky', top: isMobile ? 46 : 0, zIndex: 10, background: 'var(--canvas)', marginBottom: 12 }}>
              <LoadError warning title="Portfolio may be out of date" message={error}
                busy={reloading} retry={() => void load({ refreshInstruments: !!data.instruments })} />
            </div>
          )}
          <Suspense fallback={<AppSkeleton />}>
            {panelLoading && loadingRows}
            <Tabs value={panelLoading ? null : activeTab} onChange={navigate} keepMounted={false}>
            <Tabs.Panel value="overview" className="tab-content">
              <OverviewView
                onUpdateValues={scope => setUpdateMode(scope ?? 'values')}
                data={readyData}
                reload={load}
                onSwitchTab={navigate}
                activeSubtab={(route.subtab as 'overview' | 'diagnostics') || 'overview'}
                onSubtabChange={(subtab) => openSubtab('overview', subtab)}
              />
            </Tabs.Panel>
            <Tabs.Panel value="accounts" className="tab-content">
              <AccountsView onUpdateCash={() => setUpdateMode('cash')} accounts={data.accounts} rates={readyData.rates} taxRates={readyData.taxRates} reload={load} />
            </Tabs.Panel>
            <Tabs.Panel value="backtest" className="tab-content" keepMounted>
              {(activeTab === 'backtest' || backtest) && data.holdings && data.instruments && <BacktestView
                key={backtest?.revision ?? 0} initialDraft={backtest?.draft} initialISIN={backtest?.isin}
                onReset={() => setBacktest(prev => ({ revision: (prev?.revision ?? 0) + 1 }))}
                accounts={data.accounts} holdings={data.holdings} instruments={data.instruments} reload={load} />}
            </Tabs.Panel>
            <Tabs.Panel value="sandbox" className="tab-content"><SandboxView onCompare={draft => startBacktest({ draft })} /></Tabs.Panel>
            <Tabs.Panel value="investments" className="tab-content">
              <InvestmentWorkspace
                key={currentUser?.google_id || 'guest'}
                subtab={route.subtab} onNavigate={navigate}
                canRefresh={!currentUser || currentUser.is_admin}
                snapshots={readyData.snapshots}
                onUpdateValues={scope => setUpdateMode(scope ?? 'values')}
                holdings={readyData.holdings}
                accounts={data.accounts}
                instruments={readyData.instruments}
                taxRates={readyData.taxRates}
                reload={load}
                onOpenDetail={isin => openSubtab('instruments', isin)}
              />
            </Tabs.Panel>
            <Tabs.Panel value="instruments" className="tab-content">
              {route.subtab && /^[A-Z]{2}[A-Z0-9]{10}$/.test(route.subtab)
                ? <InstrumentDetailView
                    key={route.subtab}
                    onCompare={compareFund}
                    onBacktest={isin => startBacktest({ isin })}
                    isin={route.subtab}
                    instrument={readyData.instruments.find(i => i.isin === route.subtab)}
                    instruments={readyData.instruments}
                    onBack={() => openSubtab('instruments', '')}
                    onOpenDetail={isin => openSubtab('instruments', isin)}
                    reload={load}
                  />
                : <InstrumentFinderView
                    selectedCompareISINs={pickedFunds} setSelectedCompareISINs={setPickedFunds}
                    key={currentUser?.google_id || 'guest'}
                    instruments={readyData.instruments}
                    reload={load}
                    onOpenDetail={isin => openSubtab('instruments', isin)}
                  />
              }
            </Tabs.Panel>
            <Tabs.Panel value="market" className="tab-content"><MarketContextView rates={readyData.rates} reload={load} /></Tabs.Panel>
            <Tabs.Panel value="agent" className="tab-content">
              <AgentView
                config={ai}
                refreshAI={refreshAI}
                key={currentUser?.google_id || 'guest'}
                summary={data.summary}
                snapshots={readyData.snapshots}
                accounts={data.accounts}
                holdings={readyData.holdings}
                instruments={readyData.instruments}
              />
            </Tabs.Panel>
            <Tabs.Panel value="btp" className="tab-content">
              <BtpRankView canRefresh={!currentUser || currentUser.is_admin} key={currentUser?.google_id || 'guest'} />
            </Tabs.Panel>
            <Tabs.Panel value="settings" className="tab-content">
              <SettingsView
                baseCurrency={data.summary.base_currency}
                key={currentUser?.google_id || 'guest'}
                reload={load}
                scheme={scheme}
                accent={accent}
                onApplyTheme={applyTheme}
              />
            </Tabs.Panel>
          </Tabs>
          <ScrollPosition pending={panelLoading} key={currentUser?.google_id || 'guest'} page={activeTab + '/' + (route.subtab ?? '')} />
          </Suspense>

          {dialogLoading && <Modal opened title="Loading data" onClose={() => {
            setUpdateMode(null);
            setQuickSearchOpened(false);
          }}>{loadingRows}</Modal>}
          {updateMode && !dialogLoading && (
            <Suspense fallback={null}>
              <UpdateSituationModal
                userKey={currentUser?.google_id || 'guest'}
                instruments={readyData.instruments}
                defaultTaxBps={readyData.taxRates[0]?.rate_bps ?? 2600}
                initialCash={updateMode === 'cash'}
                initialScope={typeof updateMode === 'object' ? updateMode : undefined}
                snapshots={readyData.snapshots}
                onClose={() => setUpdateMode(null)}
                accounts={data.accounts}
                holdings={readyData.holdings}
                reload={load}
              />
            </Suspense>
          )}
          {quickSearchOpened && !dialogLoading && (
            <Suspense fallback={null}>
              <QuickSearchModal
                opened={quickSearchOpened}
                accounts={data.accounts}
                holdings={readyData.holdings}
                onUpdateValues={setUpdateMode}
                onCompare={compareFund}
                onOpenAccount={id => navigate('investments', id)}
                onClose={() => setQuickSearchOpened(false)}
                onSwitchTab={navigate}
                enableBtp={profile.enable_btp_ranks}
                onToggleHideBalances={() => setHideBalances(v => !v)}
                onUpdateCash={() => setUpdateMode('cash')}
                hideBalances={hideBalances}
                instruments={readyData.instruments}
                scheme={scheme}
                accent={accent}
                onApplyTheme={applyTheme}
                onOpenDetail={isin => openSubtab('instruments', isin)}
              />
            </Suspense>
          )}
        </main>
        <footer className="app-footer">
          <Text size="xs" c="dimmed">Squirrel · Stash, track & grow your wealth</Text>
        </footer>
      </div>
    </div>
    </OpenResource>
    </MantineProvider>
  );
}
