import { summaryClient } from '../../api';
import type { Diagnostic } from '../../pb/v1/summary_pb.js';

export type GeoExposure = {
  region?: string;
  country_code?: string;
  country_name?: string;
  value_minor: number;
  percentage: number;
};

export type CurrencyExposure = {
  currency: string;
  is_hedged: boolean;
  value_minor: number;
  percentage: number;
  fx_impact_5pct_minor: number;
};

export type GeoRadarResult = {
  sectors: { sector: string; value_minor: number; percentage: number }[];
  sector_coverage_pct: number;
  sources: { isin: string; name: string; as_of: string; source_url: string }[];
  regions: GeoExposure[];
  countries: GeoExposure[];
  currencies: CurrencyExposure[];
  diagnostics: Diagnostic[];
  current_eur_usd_rate: number;
  current_eur_usd_observed_on: string;
  current_eur_usd_source_url: string;
};

export async function getGeoRadar(includeCash = false): Promise<GeoRadarResult> {
  const res = await summaryClient.getGeoRadar({ includeCash });
  return {
    sectors: res.sectors.map(s => ({ sector: s.sector, value_minor: Number(s.valueMinor), percentage: s.percentage })),
    sector_coverage_pct: res.sectorCoveragePct,
    sources: res.sources.map(s => ({ isin: s.isin, name: s.name, as_of: s.asOf, source_url: s.sourceUrl })),
    current_eur_usd_rate: Number(res.currentEurUsdRate),
    current_eur_usd_observed_on: res.currentEurUsdObservedOn ?? '',
    current_eur_usd_source_url: res.currentEurUsdSourceUrl ?? '',
    regions: (res.regions ?? []).map((r) => ({
      region: r.region,
      value_minor: Number(r.valueMinor),
      percentage: Number(r.percentage),
    })),
    countries: (res.countries ?? []).map((c) => ({
      region: c.region,
      country_code: c.countryCode,
      country_name: c.countryName,
      value_minor: Number(c.valueMinor),
      percentage: Number(c.percentage),
    })),
    currencies: (res.currencies ?? []).map((c) => ({
      currency: c.currency,
      is_hedged: Boolean(c.isHedged),
      value_minor: Number(c.valueMinor),
      percentage: Number(c.percentage),
      fx_impact_5pct_minor: Number(c.fxImpact5pctMinor),
    })),
    diagnostics: res.diagnostics,
  };
}
