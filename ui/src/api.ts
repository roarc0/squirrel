import { holdingPatch } from './utils/holdingPatch';
import { createClient } from '@connectrpc/connect';
import type { Interceptor } from '@connectrpc/connect';
import { createConnectTransport } from '@connectrpc/connect-web';

import { AccountService } from './pb/v1/account_pb.js';
import { HoldingService } from './pb/v1/holding_pb.js';
import { InstrumentService } from './pb/v1/instrument_pb.js';
import { BacktestService } from './pb/v1/backtest_pb.js';
import { RateService } from './pb/v1/rate_pb.js';
import { SnapshotService, type Snapshot as ProtoSnapshot } from './pb/v1/snapshot_pb.js';
import { SummaryService } from './pb/v1/summary_pb.js';
import { SystemService } from './pb/v1/system_pb.js';
import { ProfileService } from './pb/v1/profile_pb.js';
import { BtpService } from './pb/v1/btp_pb.js';
import { getToken } from './auth';

const authInterceptor: Interceptor = (next) => async (req) => {
  const token = getToken();
  if (token) {
    req.header.set('Authorization', `Bearer ${token}`);
  }
  return next(req);
};

const transport = createConnectTransport({
  baseUrl: '',
  interceptors: [authInterceptor],
});

export const accountClient = createClient(AccountService, transport);
export const holdingClient = createClient(HoldingService, transport);
export const instrumentClient = createClient(InstrumentService, transport);
export const backtestClient = createClient(BacktestService, transport);
export const rateClient = createClient(RateService, transport);
export const snapshotClient = createClient(SnapshotService, transport);
export const summaryClient = createClient(SummaryService, transport);
export const systemClient = createClient(SystemService, transport);
export const profileClient = createClient(ProfileService, transport);
export const btpClient = createClient(BtpService, transport);

export type ReferenceRate = {
  code: string;
  label: string;
  rate_bps: number;
  observed_on: string;
  updated_at?: string;
};

function protoToReferenceRate(rate: any): ReferenceRate {
  return {
    code: rate.code,
    label: rate.label,
    rate_bps: num(rate.rateBps),
    observed_on: rate.observedOn,
    updated_at: optStr(rate.updatedAt),
  };
}

export type TaxRate = { code: string; label: string; rate_bps: number };

export type InterestTier = {
  id?: number;
  up_to_minor: number | null;
  fixed_rate_bps: number | null;
  reference_code?: string;
  spread_bps: number;
  resolved_rate_bps?: number;
};

export type Account = {
  id: number;
  name: string;
  institution: string;
  type: 'bank' | 'broker' | 'other';
  preferred: boolean;
  archived: boolean;
  currency: string;
  balance_minor: number;
  tax_bps: number;
  annual_fee_minor: number;
  tiers: InterestTier[] | null;
  gross_revenue_minor: number;
  tax_minor: number;
  net_revenue_minor: number;
  holding_count: number;
  holdings_value_minor: number;
  total_assets_minor: number;
  pac_amount_minor?: number;
  notes?: string;
  balance_confirmed_at?: string;
  updated_at?: string;
};

export type CurrencySummary = {
  currency: string;
  balance_minor: number;
  gross_revenue_minor: number;
  tax_minor: number;
  fees_minor: number;
  net_revenue_minor: number;
  invested_minor: number;
  portfolio_minor: number;
  total_minor: number;
  allocations: { asset_class: string; value_minor: number }[] | null;
};

export type Diagnostic = {
  id: string;
  category: string;
  severity: 'info' | 'warning' | 'alert';
  title: string;
  message: string;
  holding_id?: number;
  account_id?: number;
  isin?: string;
};

export type Summary = {
  base_currency: string;
  reserve_target_minor: number;
  monthly_expenses_minor: number;
  reserve_source: string;
  currencies: CurrencySummary[];
  diagnostics?: Diagnostic[];
};

export type InstrumentType = 'etf' | 'etc' | 'etn' | 'etp' | 'fund' | 'stock' | 'bond' | 'crypto' | 'commodity' | 'real_estate' | 'other';

export type Instrument = {
  id: number;
  isin: string;
  name: string;
  ticker?: string;
  instrument_type: InstrumentType;
  provider?: string;
  index_name?: string;
  investment_focus?: string;
  asset_class?: string;
  strategy?: string;
  currency_hedged: boolean;
  starred: boolean;
  data_status: 'catalog' | 'enriched';
  distribution: 'accumulating' | 'distributing';
  replication: 'physical_full' | 'physical_sampling' | 'synthetic';
  domicile?: string;
  fund_currency: string;
  ter_bps: number;
  fund_size_million: number;
  inception_date?: string;
  tracking_difference_bps: number | null;
  tracking_error_bps: number | null;
  ucits: boolean;
  source_url?: string;
  refreshed_at?: string;
};

export type InstrumentAlternative = {
  instrument: Instrument;
  match: 'exact_index' | 'same_exposure';
  better: boolean;
  score: number;
  reasons: string[];
};

export type Holding = {
  id: number;
  account_id: number;
  instrument_id: number;
  account_name?: string;
  currency?: string;
  instrument_name?: string;
  instrument_isin?: string;
  instrument_ticker?: string;
  instrument_type?: InstrumentType;
  asset_class?: string;
  invested_minor: number;
  value_minor: number;
  tax_bps: number;
  actual_bps: number;
  ter_bps?: number;
  is_pac?: boolean;
  target_bps?: number;
  pac_bps?: number;
  pac_frequency?: string;
  notes?: string;
  value_confirmed_at?: string;
  invested_confirmed_at?: string;
  updated_at?: string;
};

export type Snapshot = {
  id: number;
  observed_on: string;
  currency: string;
  cash_minor: number;
  invested_minor: number;
  portfolio_minor: number;
  total_minor: number;
  positions?: { isin: string; name: string; value_minor: number; invested_minor: number; missing_basis?: boolean }[];
  missing_basis?: boolean;
  aggregate_only?: boolean;
};

export type RankedInstrument = {
  instrument: Instrument;
  total: number;
  cost: number;
  tracking_difference: number;
  tracking_error: number;
  size: number;
  age: number;
};

function num(val: bigint | number | undefined | null): number {
  if (val === undefined || val === null) return 0;
  return typeof val === 'bigint' ? Number(val) : val;
}

function optNum(val: bigint | number | undefined | null): number | null {
  if (val === undefined || val === null) return null;
  return typeof val === 'bigint' ? Number(val) : val;
}

function optStr(val: string | undefined | null): string | undefined {
  return val ? val : undefined;
}

function bigint(val: number | null | undefined): bigint | undefined {
  if (val === null || val === undefined) return undefined;
  return BigInt(val);
}

// Convert Proto Account -> UI Account
function protoToAccount(a: any): Account {
  return {
    id: num(a.id),
    name: a.name ?? '',
    institution: a.institution ?? '',
    type: (a.type || 'other') as Account['type'],
    preferred: Boolean(a.preferred),
    archived: Boolean(a.archived),
    currency: a.currency ?? 'EUR',
    balance_minor: num(a.balanceMinor),
    tax_bps: num(a.taxBps),
    annual_fee_minor: num(a.annualFeeMinor),
    tiers: Array.isArray(a.tiers)
      ? a.tiers.map((t: any) => ({
          id: t.id !== undefined && t.id !== null ? num(t.id) : undefined,
          up_to_minor: optNum(t.upToMinor),
          fixed_rate_bps: optNum(t.fixedRateBps),
          reference_code: optStr(t.referenceCode),
          spread_bps: num(t.spreadBps),
          resolved_rate_bps: optNum(t.resolvedRateBps) ?? undefined,
        }))
      : null,
    gross_revenue_minor: num(a.grossRevenueMinor),
    tax_minor: num(a.taxMinor),
    net_revenue_minor: num(a.netRevenueMinor),
    holding_count: num(a.holdingCount),
    holdings_value_minor: num(a.holdingsValueMinor),
    total_assets_minor: num(a.totalAssetsMinor),
    pac_amount_minor: num(a.pacAmountMinor),
    notes: optStr(a.notes),
    updated_at: optStr(a.updatedAt),
    balance_confirmed_at: optStr(a.balanceConfirmedAt),
  };
}

// Convert Proto Instrument -> UI Instrument
function protoToInstrument(inst: any): Instrument {
  return {
    id: num(inst.id),
    isin: inst.isin ?? '',
    name: inst.name ?? '',
    ticker: optStr(inst.ticker),
    instrument_type: (inst.instrumentType || 'etf') as InstrumentType,
    provider: optStr(inst.provider),
    index_name: optStr(inst.indexName),
    investment_focus: optStr(inst.investmentFocus),
    asset_class: optStr(inst.assetClass),
    strategy: optStr(inst.strategy),
    currency_hedged: Boolean(inst.currencyHedged),
    starred: Boolean(inst.starred),
    data_status: (inst.dataStatus || 'catalog') as Instrument['data_status'],
    distribution: (inst.distribution || 'accumulating') as Instrument['distribution'],
    replication: (inst.replication || 'physical_full') as Instrument['replication'],
    domicile: optStr(inst.domicile),
    fund_currency: inst.fundCurrency ?? 'EUR',
    ter_bps: num(inst.terBps),
    fund_size_million: num(inst.fundSizeMillion),
    inception_date: optStr(inst.inceptionDate),
    tracking_difference_bps: optNum(inst.trackingDifferenceBps),
    tracking_error_bps: optNum(inst.trackingErrorBps),
    ucits: Boolean(inst.ucits),
    source_url: optStr(inst.sourceUrl),
    refreshed_at: optStr(inst.refreshedAt),
  };
}

// Convert Proto Holding -> UI Holding
function protoToHolding(h: any): Holding {
  return {
    id: num(h.id),
    account_id: num(h.accountId),
    instrument_id: num(h.instrumentId),
    account_name: optStr(h.accountName),
    currency: optStr(h.currency),
    instrument_name: optStr(h.instrumentName),
    instrument_isin: optStr(h.instrumentIsin),
    instrument_ticker: optStr(h.instrumentTicker),
    instrument_type: h.instrumentType ? (h.instrumentType as InstrumentType) : undefined,
    asset_class: optStr(h.assetClass),
    invested_minor: num(h.investedMinor),
    value_minor: num(h.valueMinor),
    tax_bps: num(h.taxBps),

    actual_bps: num(h.actualBps),
    ter_bps: optNum(h.terBps) ?? undefined,
    is_pac: Boolean(h.isPac),
    pac_bps: num(h.pacBps),
    pac_frequency: optStr(h.pacFrequency) ?? 'monthly',
    notes: optStr(h.notes),
    updated_at: optStr(h.updatedAt),
    value_confirmed_at: optStr(h.valueConfirmedAt),
    invested_confirmed_at: optStr(h.investedConfirmedAt),
  };
}

// Convert Proto Snapshot -> UI Snapshot
function protoToSnapshot(s: ProtoSnapshot | undefined): Snapshot {
  if (!s) throw new Error('Missing snapshot in response');
  return {
    id: num(s.id),
    observed_on: s.observedOn ?? '',
    currency: s.currency ?? 'EUR',
    cash_minor: num(s.cashMinor),
    invested_minor: num(s.investedMinor),
    portfolio_minor: num(s.portfolioMinor),
    total_minor: num(s.totalMinor),
    positions: s.positions.map(p => ({
      isin: p.isin, name: p.name, value_minor: num(p.valueMinor), invested_minor: num(p.investedMinor),
      missing_basis: p.missingBasis,
    })),
    missing_basis: s.missingBasis,
    aggregate_only: s.aggregateOnly,
  };
}

// --- Typed Connect-RPC Service Wrappers ---

// Summary
export async function getSummary(): Promise<Summary> {
  const res = await summaryClient.getSummary({});
  return {
    reserve_target_minor: Number(res.summary?.reserveTargetMinor ?? 0),
    monthly_expenses_minor: Number(res.summary?.monthlyExpensesMinor ?? 0),
    reserve_source: res.summary?.reserveSource ?? 'unavailable',
    base_currency: res.summary?.baseCurrency ?? 'EUR',
    currencies: (res.summary?.currencies ?? []).map((c: any) => ({
      currency: c.currency,
      balance_minor: num(c.balanceMinor),
      gross_revenue_minor: num(c.grossRevenueMinor),
      tax_minor: num(c.taxMinor),
      fees_minor: num(c.feesMinor),
      net_revenue_minor: num(c.netRevenueMinor),
      invested_minor: num(c.investedMinor),
      portfolio_minor: num(c.portfolioMinor),
      total_minor: num(c.totalMinor),
      allocations: (c.allocations ?? []).map((a: any) => ({
        asset_class: a.assetClass,
        value_minor: num(a.valueMinor),
      })),
    })),
    diagnostics: (res.summary?.diagnostics ?? []).map((d: any) => ({
      id: d.id,
      category: d.category,
      severity: d.severity,
      title: d.title,
      message: d.message,
      holding_id: optNum(d.holdingId) ?? undefined,
      account_id: optNum(d.accountId) ?? undefined,
      isin: optStr(d.isin),
    })),
  };
}

// Reference Rates & Tax Rates
export async function listReferenceRates(): Promise<ReferenceRate[]> {
  const res = await rateClient.listReferenceRates({});
  return (res.rates ?? []).map(protoToReferenceRate);
}

export async function listTaxRates(): Promise<TaxRate[]> {
  const res = await rateClient.listTaxRates({});
  return (res.rates ?? []).map((r: any) => ({
    code: r.code,
    label: r.label,
    rate_bps: num(r.rateBps),
  }));
}

// Accounts
export async function listAccounts(sort?: string): Promise<Account[]> {
  const res = await accountClient.listAccounts({ sort });
  return (res.accounts ?? []).map(protoToAccount);
}

export async function createAccount(data: Partial<Account> & { tiers?: any[] | null }): Promise<Account> {
  const res = await accountClient.createAccount({
    account: {
      name: data.name ?? '',
      institution: data.institution ?? '',
      type: data.type ?? 'broker',
      preferred: Boolean(data.preferred),
      archived: Boolean(data.archived),
      currency: data.currency ?? 'EUR',
      balanceMinor: bigint(data.balance_minor),
      taxBps: bigint(data.tax_bps),
      annualFeeMinor: bigint(data.annual_fee_minor),
      pacAmountMinor: bigint(data.pac_amount_minor),
      notes: data.notes ?? '',
      tiers: (data.tiers ?? []).map((t: any) => ({
        upToMinor: t.up_to_minor !== null && t.up_to_minor !== undefined ? bigint(t.up_to_minor) : undefined,
        fixedRateBps: t.fixed_rate_bps !== null && t.fixed_rate_bps !== undefined ? bigint(t.fixed_rate_bps) : undefined,
        referenceCode: t.reference_code || undefined,
        spreadBps: bigint(t.spread_bps) ?? 0n,
      })),
    } as any,
  });
  return protoToAccount(res.account);
}

export async function updateAccount(id: number | bigint, data: Partial<Account> & { tiers?: any[] | null }): Promise<Account> {
  const accountId = BigInt(id);
  const res = await accountClient.updateAccount({
    id: accountId,
    account: {
      id: accountId,
      name: data.name,
      institution: data.institution ?? '',
      type: data.type ?? 'broker',
      preferred: Boolean(data.preferred),
      archived: Boolean(data.archived),
      currency: data.currency ?? 'EUR',
      balanceMinor: bigint(data.balance_minor),
      taxBps: bigint(data.tax_bps),
      annualFeeMinor: bigint(data.annual_fee_minor),
      pacAmountMinor: bigint(data.pac_amount_minor),
      notes: data.notes ?? '',
      tiers: (data.tiers ?? []).map((t: any) => ({
        id: t.id !== undefined && t.id !== null ? bigint(t.id) : undefined,
        upToMinor: t.up_to_minor !== null && t.up_to_minor !== undefined ? bigint(t.up_to_minor) : undefined,
        fixedRateBps: t.fixed_rate_bps !== null && t.fixed_rate_bps !== undefined ? bigint(t.fixed_rate_bps) : undefined,
        referenceCode: t.reference_code || undefined,
        spreadBps: bigint(t.spread_bps) ?? 0n,
      })),
    } as any,
  });
  return protoToAccount(res.account);
}

export async function deleteAccount(id: number | bigint): Promise<void> {
  await accountClient.deleteAccount({ id: BigInt(id) });
}

// Holdings
export async function listHoldings(sort?: string): Promise<Holding[]> {
  const [{ holdings }, { targets }] = await Promise.all([
    holdingClient.listHoldings({ sort }), holdingClient.listAllocationTargets({}),
  ]);
  const byHolding = new Map(targets.map(t => [t.holdingId, t]));
  return holdings.map(h => {
    const target = byHolding.get(h.id);
    const row = protoToHolding(h);
    if (target?.instrumentId === h.instrumentId && target.weightBps !== undefined) row.target_bps = Number(target.weightBps);
    return row;
  });
}

export async function createHolding(data: Partial<Holding>): Promise<Holding> {
  const res = await holdingClient.createHolding({
    holding: {
      accountId: bigint(data.account_id),
      instrumentId: bigint(data.instrument_id),
      investedMinor: bigint(data.invested_minor),
      valueMinor: bigint(data.value_minor),
      taxBps: bigint(data.tax_bps),
      isPac: Boolean(data.is_pac),
      pacBps: bigint(data.pac_bps),
      pacFrequency: data.pac_frequency || 'monthly',
      notes: data.notes ?? '',
    } as any,
  });
  return protoToHolding(res.holding);
}

export async function updateHolding(id: number | bigint, data: any): Promise<Holding> {
  const holdingId = BigInt(id);
  const res = await holdingClient.updateHolding({
    id: holdingId,
    holding: { ...holdingPatch(data), id: holdingId } as any,
  });
  return protoToHolding(res.holding);
}

export async function deleteHolding(id: number | bigint): Promise<void> {
  await holdingClient.deleteHolding({ id: BigInt(id) });
}

// Snapshots
export async function listSnapshots(sort?: string): Promise<Snapshot[]> {
  const res = await snapshotClient.listSnapshots({ sort, includePositions: true });
  return (res.snapshots ?? []).map(protoToSnapshot);
}

export async function createSnapshot(observedOn: string, replaceId: number): Promise<void> {
  await snapshotClient.createSnapshot({ observedOn, replaceId: BigInt(replaceId) });
}

export async function updateSnapshot(id: number | bigint, data: Partial<Snapshot>): Promise<Snapshot> {
  const snapshotId = BigInt(id);
  const res = await snapshotClient.updateSnapshot({
    id: snapshotId,
    observedOn: data.observed_on,
    currency: data.currency ?? 'EUR',
    cashMinor: bigint(data.cash_minor) ?? 0n,
    investedMinor: bigint(data.invested_minor) ?? 0n,
    portfolioMinor: bigint(data.portfolio_minor) ?? 0n,
  });
  return protoToSnapshot(res.snapshot);
}

export async function deleteSnapshot(id: number | bigint, allCurrencies: boolean): Promise<void> {
  await snapshotClient.deleteSnapshot({ id: BigInt(id), allCurrencies });
}

// Instruments
export async function listInstruments(sort?: string): Promise<Instrument[]> {
  const res = await instrumentClient.listInstruments({ sort });
  return (res.instruments ?? []).map(protoToInstrument);
}

export async function searchInstruments(query: string): Promise<Instrument[]> {
  const res = await instrumentClient.searchInstruments({ query });
  return (res.instruments ?? []).map(protoToInstrument);
}

export async function lookupInstrument(query: string): Promise<Instrument> {
  const res = await instrumentClient.lookupInstrument({ query });
  return protoToInstrument(res.instrument);
}

export async function importInstruments(isins: string[]) {
  return instrumentClient.importInstruments({ isins });
}

export async function syncInstrumentCatalog(limit = 4000) {
  return instrumentClient.syncInstrumentCatalog({ limit });
}

export async function enrichInstrumentCatalog(limit = 20): Promise<{ enriched: number; failed: number }> {
  const res = await instrumentClient.enrichInstrumentCatalog({ limit });
  return { enriched: res.enriched, failed: res.failed };
}

export async function createInstrument(data: any): Promise<Instrument> {
  const res = await instrumentClient.createInstrument({
    instrument: {
      isin: data.isin,
      name: data.name,
      ticker: data.ticker || undefined,
      instrumentType: data.instrument_type ?? 'etf',
      provider: data.provider || undefined,
      indexName: data.index_name || undefined,
      investmentFocus: data.investment_focus || undefined,
      assetClass: data.asset_class || undefined,
      strategy: data.strategy || undefined,
      currencyHedged: Boolean(data.currency_hedged),
      starred: Boolean(data.starred),
      dataStatus: data.data_status ?? 'enriched',
      distribution: data.distribution ?? 'accumulating',
      replication: data.replication ?? 'physical_full',
      domicile: data.domicile || undefined,
      fundCurrency: data.fund_currency ?? 'EUR',
      terBps: bigint(data.ter_bps) ?? 0n,
      fundSizeMillion: bigint(data.fund_size_million) ?? 0n,
      inceptionDate: data.inception_date || undefined,
      trackingDifferenceBps: data.tracking_difference_bps !== null && data.tracking_difference_bps !== undefined ? bigint(data.tracking_difference_bps) : undefined,
      trackingErrorBps: data.tracking_error_bps !== null && data.tracking_error_bps !== undefined ? bigint(data.tracking_error_bps) : undefined,
      ucits: Boolean(data.ucits),
      sourceUrl: data.source_url || undefined,
    } as any,
  });
  return protoToInstrument(res.instrument);
}

export async function starInstrument(isin: string, starred: boolean): Promise<void> {
  await instrumentClient.starInstrument({ isin, starred });
}

export async function getInstrumentAlternatives(id: number | bigint): Promise<InstrumentAlternative[]> {
  const res = await instrumentClient.getInstrumentAlternatives({ id: BigInt(id) });
  return (res.alternatives ?? []).map((a: any) => ({
    instrument: protoToInstrument(a.instrument),
    match: a.match as InstrumentAlternative['match'],
    better: Boolean(a.better),
    score: a.score,
    reasons: a.reasons ?? [],
  }));
}

export async function deleteInstrument(id: number | bigint): Promise<void> {
  await instrumentClient.deleteInstrument({ id: BigInt(id) });
}



export async function refreshReferenceRates(): Promise<ReferenceRate[]> {
  const res = await rateClient.refreshReferenceRates({});
  return (res.rates ?? []).map(protoToReferenceRate);
}

export async function exportBackup(): Promise<{ data: Uint8Array; filename: string }> {
  const res = await systemClient.exportBackup({});
  return { data: res.backupData, filename: res.filename || 'squirrel-backup.json' };
}

export async function restoreBackup(fileBytes: Uint8Array, confirmEmpty: boolean): Promise<{ success: boolean; message: string }> {
  const res = await systemClient.restoreBackup({ backupData: fileBytes, confirmEmpty });
  return { success: Boolean(res.success), message: res.message || 'Restored successfully' };
}

export type BtpBond = {
  analytics_available: boolean;
  analytics_note: string;
  isin: string;
  name: string;
  bond_type: string;
  price: number;
  coupon: number;
  expiry_date: string;
  maturity_years: number;
  duration_mac: number;
  duration_mod: number;
  rate_hike_impact: number;
  simple_yield_net: number;
  simple_yield_gross: number;
  ytm_gross: number;
  ytm_net: number;
  total_return_net: number;
  total_return_gross: number;
  score: number;
  tier_rank: string;
  is_traded: boolean;
  scraped_at: string;
  is_starred: boolean;
};

export async function listBtps(params?: { query?: string; bondType?: string; starredOnly?: boolean; targetMaturityYear?: number }): Promise<{ btps: BtpBond[]; lastUpdated: string; totalCount: number }> {
  const res = await btpClient.listBtps({
    query: params?.query ?? '',
    bondType: params?.bondType ?? '',
    starredOnly: Boolean(params?.starredOnly),
    targetMaturityYear: params?.targetMaturityYear ?? 0,
  });
  return {
    btps: (res.btps ?? []).map((b: any) => ({
      isin: b.isin ?? '',
      name: b.name ?? '',
      analytics_available: Boolean(b.analyticsAvailable),
      analytics_note: b.analyticsNote ?? '',
      bond_type: b.bondType ?? '',
      price: num(b.price),
      coupon: num(b.coupon),
      expiry_date: b.expiryDate ?? '',
      maturity_years: num(b.maturityYears),
      duration_mac: num(b.durationMac),
      duration_mod: num(b.durationMod),
      rate_hike_impact: num(b.rateHikeImpact),
      simple_yield_net: num(b.simpleYieldNet),
      simple_yield_gross: num(b.simpleYieldGross),
      ytm_gross: num(b.ytmGross),
      ytm_net: num(b.ytmNet),
      total_return_net: num(b.totalReturnNet),
      total_return_gross: num(b.totalReturnGross),
      score: num(b.score),
      tier_rank: b.tierRank ?? 'F',
      is_traded: Boolean(b.isTraded),
      scraped_at: b.scrapedAt ?? '',
      is_starred: Boolean(b.isStarred),
    })),
    lastUpdated: res.lastUpdated ?? '',
    totalCount: num(res.totalCount),
  };
}

export async function refreshBtps(targetMaturityYear?: number): Promise<{ count: number; lastUpdated: string }> {
  const res = await btpClient.refreshBtps({ targetMaturityYear: targetMaturityYear ?? 0 });
  return { count: num(res.count), lastUpdated: res.lastUpdated ?? '' };
}

export async function toggleStarBtp(isin: string, starred: boolean): Promise<boolean> {
  const res = await btpClient.toggleStarBtp({ isin, starred });
  return Boolean(res.starred);
}

export interface RefreshTickData {
  ticker: string;
  isin: string;
  refreshedToday: number;
  enabled: boolean;
  phase: string;
  hasError: boolean;
}

export async function* watchContinuousRefresh(options?: { signal?: AbortSignal }): AsyncIterable<RefreshTickData> {
  const stream = instrumentClient.watchContinuousRefresh({}, options);
  for await (const tick of stream) {
    yield {
      ticker: tick.ticker ?? '',
      isin: tick.isin ?? '',
      refreshedToday: tick.refreshedToday ?? 0,
      enabled: tick.enabled ?? false,
      phase: tick.phase ?? 'idle',
      hasError: tick.hasError ?? false,
    };
  }
}

export async function setContinuousRefresh(enabled: boolean): Promise<void> {
  await instrumentClient.setContinuousRefresh({ enabled });
}

export async function reclassifyInstruments(): Promise<{ updated: number; total: number }> {
  const res = await instrumentClient.reclassifyInstruments({});
  return { updated: res.updated, total: res.total };
}

export type AIConfigResponse = {
  provider: string;
  endpoint: string;
  model: string;
  context_size: number;
  has_api_key: boolean;
  local_ready: boolean;
  local_context_size?: number;
  local_preparing?: boolean;
  local_endpoint?: string;
  local_model?: string;
};

export async function getAIConfig(): Promise<AIConfigResponse> {
  const res = await fetch('/api/config/ai', { headers: getToken() ? { Authorization: `Bearer ${getToken()}` } : {} });
  if (!res.ok) throw new Error(`getAIConfig: ${res.status}`);
  return res.json();
}
