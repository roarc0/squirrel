import type { GetGeoRadarResponse } from '../../../pb/v1/summary_pb.js';

export function sourceURL(raw: string, domain: 'justetf.com' | 'ecb.europa.eu') {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return;
    if (url.hostname === domain || url.hostname.endsWith('.' + domain)) return url.href;
  } catch {
    // Older reports may contain missing or malformed source links.
  }
}

export function shareLabel(share: number | undefined, digits: 1 | 2 = 1) {
  if (share === undefined || !Number.isFinite(share) || share < 0 || share > 100) return '—';
  const step = 10 ** -digits;
  if (share > 0 && share < step) return `<${step}%`;
  if (share > 100 - step && share < 100) return `>${100 - step}%`;
  return `${share.toFixed(digits)}%`;
}

export function breakdownRows(data: GetGeoRadarResponse, view: string) {
  if (view === 'Sectors') return data.sectors.map(s => ({ ...s, name: s.sector }));
  if (view === 'Countries') return data.countries.map(c => ({
    ...c, name: c.countryName || c.countryCode,
    detail: [c.countryCode !== c.countryName && c.countryCode, c.region].filter(Boolean).join(' · '),
  }));
  return data.regions.map(r => ({ ...r, name: r.region }));
}
