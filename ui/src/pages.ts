import { lazy } from 'react';

const pages = {
  overview: () => import('./views/overview/OverviewView').then(m => ({ default: m.OverviewView })),
  accounts: () => import('./views/AccountsView').then(m => ({ default: m.AccountsView })),
  backtest: () => import('./views/backtest/BacktestView').then(m => ({ default: m.BacktestView })),
  sandbox: () => import('./views/sandbox/SandboxView').then(m => ({ default: m.SandboxView })),
  instruments: () => import('./views/InstrumentFinderView').then(m => ({ default: m.InstrumentFinderView })),
  detail: () => import('./views/InstrumentDetailView').then(m => ({ default: m.InstrumentDetailView })),
  investments: () => import('./views/investments/InvestmentWorkspace'),
  agent: () => import('./views/agent/AgentView').then(m => ({ default: m.AgentView })),
  btp: () => import('./views/BtpRankView').then(m => ({ default: m.BtpRankView })),
  market: () => import('./views/market/MarketContextView').then(m => ({ default: m.MarketContextView })),
  settings: () => import('./views/SettingsView').then(m => ({ default: m.SettingsView })),
};

export function warmPage(section: string) {
  // Load static code on intent. Only opening a section may request portfolio data.
  if (Object.hasOwn(pages, section)) void pages[section as keyof typeof pages]().catch(() => {});
}

export const OverviewView = lazy(pages.overview);
export const AccountsView = lazy(pages.accounts);
export const BacktestView = lazy(pages.backtest);
export const SandboxView = lazy(pages.sandbox);
export const InstrumentFinderView = lazy(pages.instruments);
export const InstrumentDetailView = lazy(pages.detail);
export const InvestmentWorkspace = lazy(pages.investments);
export const AgentView = lazy(pages.agent);
export const BtpRankView = lazy(pages.btp);
export const MarketContextView = lazy(pages.market);
export const SettingsView = lazy(pages.settings);
