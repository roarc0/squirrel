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

export function shareLabel(share: number) {
  if (!Number.isFinite(share) || share < 0 || share > 100) return '—';
  if (share > 0 && share < 0.1) return '<0.1%';
  if (share > 99.9 && share < 100) return '>99.9%';
  return `${share.toFixed(1)}%`;
}

export function breakdownRows(data: GetGeoRadarResponse, view: string) {
  if (view === 'Sectors') return data.sectors.map(s => ({ ...s, name: s.sector }));
  if (view === 'Countries') return data.countries.map(c => ({
    ...c, name: c.countryName || c.countryCode,
    detail: [c.countryCode !== c.countryName && c.countryCode, c.region].filter(Boolean).join(' · '),
  }));
  return data.regions.map(r => ({ ...r, name: r.region }));
}
