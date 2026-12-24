export type DraftAllocation = {
  instrument_id?: number;
  isin?: string;
  name: string;
  asset_class?: string;
  ter_bps?: number;
  target_pct: number;
  pac_share_pct?: number;
};

export type DraftPortfolio = {
  id: string;
  name: string;
  description: string;
  updatedAt: string;
  allocations: DraftAllocation[];
};

export const DEFAULT_PRESETS: DraftPortfolio[] = [
  {
    id: 'preset-world-em-70-30',
    name: 'Classic Core 70 / 30 World & EM',
    description: '70% Developed World equities + 30% Emerging Markets growth allocation.',
    updatedAt: new Date().toISOString().slice(0, 10),
    allocations: [
      { isin: 'IE00B4L5Y983', name: 'iShares Core MSCI World UCITS ETF', asset_class: 'equity', ter_bps: 20, target_pct: 70, pac_share_pct: 70 },
      { isin: 'IE00BKM4GZ66', name: 'iShares Core MSCI EM IMI UCITS ETF', asset_class: 'equity', ter_bps: 18, target_pct: 30, pac_share_pct: 30 },
    ],
  },
  {
    id: 'preset-boglehead-3-fund',
    name: 'Boglehead 3-Fund Global Portfolio',
    description: '60% World Equity, 20% Emerging Markets, and 20% Global Aggregate Bonds.',
    updatedAt: new Date().toISOString().slice(0, 10),
    allocations: [
      { isin: 'IE00BK5BQT80', name: 'Vanguard FTSE All-World UCITS ETF', asset_class: 'equity', ter_bps: 22, target_pct: 60, pac_share_pct: 60 },
      { isin: 'IE00BKM4GZ66', name: 'iShares Core MSCI EM IMI UCITS ETF', asset_class: 'equity', ter_bps: 18, target_pct: 20, pac_share_pct: 20 },
      { isin: 'IE00BDBRDM35', name: 'iShares Global Aggregate Bond UCITS ETF', asset_class: 'bond', ter_bps: 10, target_pct: 20, pac_share_pct: 20 },
    ],
  },
  {
    id: 'preset-all-weather-balanced',
    name: 'All-Weather Inflation Balanced',
    description: '40% World Equities, 30% Long-Term Bonds, 15% Physical Gold, 15% Commodities.',
    updatedAt: new Date().toISOString().slice(0, 10),
    allocations: [
      { isin: 'IE00B4L5Y983', name: 'iShares Core MSCI World UCITS ETF', asset_class: 'equity', ter_bps: 20, target_pct: 40, pac_share_pct: 40 },
      { isin: 'IE00BSKRJZ44', name: 'iShares $ Treasury Bond 20+yr UCITS ETF', asset_class: 'bond', ter_bps: 15, target_pct: 30, pac_share_pct: 30 },
      { isin: 'IE00B579F325', name: 'Invesco Physical Gold ETC', asset_class: 'commodity', ter_bps: 12, target_pct: 15, pac_share_pct: 15 },
      { isin: 'IE00BDFL4P12', name: 'iShares Diversified Commodity Swap UCITS ETF', asset_class: 'commodity', ter_bps: 19, target_pct: 15, pac_share_pct: 15 },
    ],
  },
];

export function modelPortfolios(raw: string): DraftPortfolio[] {
  try {
    if (!raw) return DEFAULT_PRESETS;
    const custom = JSON.parse(raw);
    return [...DEFAULT_PRESETS, ...custom];
  } catch {
    return DEFAULT_PRESETS;
  }
}
