import { rateClient } from '../../api';

export type MarketMetric = {
  code: string;
  label: string;
  category: string;
  value: number;
  unit: string;
  observed_on: string;
  source_url: string;
  change_1y?: number;
  distance_52w_high?: number;
  sma_200?: number;
};

export type MarketObservation = { code: string; observed_on: string; value: number };

export type InflationRange = '1y' | '3y' | '5y' | 'max';

export type MarketContext = { metrics: MarketMetric[]; observations: MarketObservation[]; warnings: string[] };

export async function getMarketContext(inflationRange: InflationRange = '1y', forceRefresh = false): Promise<MarketContext> {
  const res = await rateClient.getMarketContext({ inflationRange, forceRefresh });
  return {
    metrics: (res.metrics ?? []).map((metric) => ({
      code: metric.code,
      label: metric.label,
      category: metric.category,
      value: Number(metric.value),
      unit: metric.unit,
      observed_on: metric.observedOn,
      source_url: metric.sourceUrl,
      change_1y: metric.change1y,
      distance_52w_high: metric.distance52wHigh,
      sma_200: metric.sma200,
    })),
    observations: (res.observations ?? []).map((observation) => ({
      code: observation.code,
      observed_on: observation.observedOn,
      value: Number(observation.value),
    })),
    warnings: res.warnings ?? [],
  };
}
