const knownColors: Record<string, string> = {
  cash: 'teal', equity: 'blue', bond: 'green', mixed: 'violet', other: 'gray',
  commodity: 'yellow', monetary: 'cyan', 'real estate': 'pink', crypto: 'orange',
  etp: 'grape', 'non-ucits etp': 'grape', etf: 'gray', 'ucits etf': 'gray', 'non-ucits etf': 'gray', etc: 'yellow', 'non-ucits etc': 'yellow', etn: 'orange', 'non-ucits etn': 'orange',
  fund: 'grape', stock: 'blue', bank: 'cyan', broker: 'violet',
  acc: 'violet', accumulating: 'violet', dist: 'orange', distributing: 'orange',
  active: 'orange', broad: 'blue', dividend: 'yellow', factor: 'grape',
  esg: 'green',
  refreshed: 'teal', 'awaiting refresh': 'gray', archived: 'gray', hedged: 'cyan', default: 'teal', rate: 'green', tax: 'red',
  'strictly better': 'green', 'same index': 'blue', 'same exposure': 'violet', score: 'teal',
  'phy / full': 'cyan', 'phy / sampled': 'teal', 'swap / syn': 'grape', synthetic: 'grape',
  'physical_full': 'cyan', 'physical_sampling': 'teal',
};
const fallbackColors = ['blue', 'cyan', 'teal', 'green', 'lime', 'yellow', 'orange', 'red', 'pink', 'grape', 'violet', 'indigo'];

export function chipColor(value: string) {
  const key = value.trim().toLowerCase();
  if (knownColors[key]) return knownColors[key];
  const hash = [...key].reduce((total, character) => ((total * 31) + character.charCodeAt(0)) >>> 0, 0);
  return fallbackColors[hash % fallbackColors.length];
}

export function performanceMood(percent: number) {
  if (percent <= -30) return { emoji: '💀', label: 'Critical' };
  if (percent <= -15) return { emoji: '😰', label: 'Rough' };
  if (percent < -3) return { emoji: '😕', label: 'Down' };
  if (percent <= 3) return { emoji: '😐', label: 'Flat' };
  if (percent < 15) return { emoji: '🙂', label: 'Good' };
  if (percent < 30) return { emoji: '🔥', label: 'Great' };
  return { emoji: '🚀', label: 'Excellent' };
}

export type ChartRange = '1w' | '2w' | '1m' | '3m' | '6m' | 'ytd' | '1y' | '3y' | '5y' | 'max';

const chartRanges: Record<Exclude<ChartRange, 'max' | 'ytd'>, { days?: number; months?: number }> = { '1w': { days: 7 }, '2w': { days: 14 }, '1m': { months: 1 }, '3m': { months: 3 }, '6m': { months: 6 }, '1y': { months: 12 }, '3y': { months: 36 }, '5y': { months: 60 } };

export function chartCutoff(range: Exclude<ChartRange, 'max'>, end: Date) {
  if (range === 'ytd') return new Date(Date.UTC(end.getUTCFullYear(), 0, 1));
  const cutoff = new Date(end);
  const offset = chartRanges[range];
  if (offset.days) cutoff.setUTCDate(cutoff.getUTCDate() - offset.days);
  else {
    const day = cutoff.getUTCDate();
    cutoff.setUTCDate(1);
    cutoff.setUTCMonth(cutoff.getUTCMonth() - offset.months!);
    cutoff.setUTCDate(Math.min(day, new Date(Date.UTC(cutoff.getUTCFullYear(), cutoff.getUTCMonth() + 1, 0)).getUTCDate()));
  }
  return cutoff;
}

export function filterChartRange<T extends { observed_on: string }>(items: T[], range: ChartRange) {
  if (range === 'max' || items.length === 0) return items;
  const toIso = (d: string) => (d.length === 7 ? `${d}-01T00:00:00Z` : d.endsWith('Z') ? d : `${d}T00:00:00Z`);
  const end = range === 'ytd' ? new Date() : new Date(toIso(items.at(-1)!.observed_on));
  const cutoffTime = chartCutoff(range, end).getTime();
  return items.filter(item => Date.parse(toIso(item.observed_on)) >= cutoffTime);
}

export function chartGeometry(values: number[], scaleValues = values, floorAtZero = true, width = 760, { dates, height = 260, max }: { dates?: number[]; height?: number; max?: number } = {}) {
  const minimum = Math.min(...scaleValues);
  const maximum = Math.max(...scaleValues);
  const padding = Math.max((maximum - minimum) * 0.08, Math.abs(maximum) * 0.01, 1);
  const low = floorAtZero ? Math.max(0, minimum - padding) : minimum - padding;
  const high = Math.min(max ?? Infinity, maximum + padding);
  const plotWidth = width - 94;
  const span = dates && dates[dates.length - 1] - dates[0];
  const fraction = (i: number) => {
    if (dates && span) return (dates[i] - dates[0]) / span;
    return values.length === 1 ? 0.5 : i / (values.length - 1);
  };
  return {
    low,
    high,
    points: values.map((value, index) => ({
      x: 74 + plotWidth * fraction(index),
      y: 24 + ((high - value) / (high - low)) * (height - 64),
    })),
  };
}

export function nearestChartIndex(x: number, count: number, width = 760) {
  if (count < 2) return 0;
  const plotWidth = width - 94;
  return Math.min(count - 1, Math.max(0, Math.round(((x - 74) / plotWidth) * (count - 1))));
}

export function chartTickIndexes(points: {x:number}[], limit: number) {
  const last = points.length - 1;
  if (last < 1) return last < 0 ? [] : [0];
  const ticks = [0];
  // End labels face inward. Reserve an extra half-label beside each endpoint.
  const span = points[last].x - points[0].x;
  for (let i = 1; i < limit - 1; i++) {
    const target = points[0].x + span * i / (limit - 1);
    const nearest = points.reduce((best,p,j) => Math.abs(p.x-target) < Math.abs(points[best].x-target) ? j : best, 0);
    const prev = ticks.at(-1)!;
    if (points[nearest].x - points[prev].x >= (prev ? 84 : 122) && points[last].x - points[nearest].x >= 122)
      ticks.push(nearest);
  }
  return [...ticks,last];
}

export function pageBounds(total: number, page: number, requestedSize = 50) {
  const size = Math.min(100, Math.max(1, requestedSize)); const pages = Math.max(1, Math.ceil(total / size)); const current = Math.min(pages, Math.max(1, page)); const start = (current - 1) * size;
  return { current, pages, start, end: Math.min(total, start + size) };
}

export function matchesExactFilters<K extends string>(values: Record<K, string | boolean>, filters: Record<K, string>) {
  return (Object.keys(filters) as K[]).every(key => !filters[key] || String(values[key]) === filters[key]);
}
