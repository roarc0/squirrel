import type { Instrument } from '../../api.ts';

export type ExplorerRow = { instrument: Instrument; score: number | null };
type Candidate = { instrument: Instrument; score: number; exposure: string; peers: number };

const categories = [
  'Global equities', 'Europe', 'North America', 'Emerging markets', 'Small caps',
  'Factors', 'Dividends & income', 'Low volatility', 'Sectors & themes', 'Other equities',
  'Fixed income', 'Money market', 'Commodities', 'Real estate', 'Multi-asset',
] as const;

function category(fund: Instrument): typeof categories[number] | undefined {
  switch (fund.asset_class) {
    case 'bond': return 'Fixed income';
    case 'monetary': return 'Money market';
    case 'commodity': return 'Commodities';
    case 'real_estate': return 'Real estate';
    case 'mixed': return 'Multi-asset';
    case 'equity': break;
    default: return;
  }

  const exposure = [fund.investment_focus, fund.index_name]
    .map(value => value?.split(/\b(?:ex|excluding)[ -]/i, 1)[0]).join(' ');
  if (/\bsmall[ -]?caps?\b/i.test(exposure)) return 'Small caps';
  if (/\b(minimum|min|low)[ -]vol(atility)?\b/i.test(exposure)) return 'Low volatility';
  if (fund.strategy === 'dividend') return 'Dividends & income';
  if (fund.strategy === 'factor') return 'Factors';
  if (/\b(sectors?|thematic|themes?|technology|semiconductors?|robotics|cybersecurity|health ?care|energy|financials|utilities|industrials|materials|consumer|telecommunications)\b/i.test(exposure)) return 'Sectors & themes';
  if (/\b(emerging markets?|MSCI EM)\b/i.test(exposure)) return 'Emerging markets';
  if (/\b(europe|eurozone|euro stoxx|EMU)\b/i.test(exposure)) return 'Europe';
  if (/\b(north america|united states|USA|canada|S&P 500)\b/i.test(exposure)) return 'North America';
  if (/\b(world|global|ACWI)\b/i.test(exposure)) return 'Global equities';
  return 'Other equities';
}

function hasExposure(value?: string) {
  return value && /[\p{L}\d]/u.test(value) && !/^(n\/?a|none|unknown|not available)$/i.test(value.trim());
}

export function discover(rows: ExplorerRow[]) {
  const groups = categories.map(title => ({ title, count: 0, picks: [] as Candidate[] }));
  const ranked: Candidate[] = [];
  for (const { instrument, score } of rows) {
    // The catalog uses zero both for missing fees and for a reported zero TER.
    if (score === null || instrument.ter_bps <= 0) continue;
    const exposure = [instrument.index_name, instrument.investment_focus].find(hasExposure);
    if (exposure) ranked.push({ instrument, score, exposure, peers: 1 });
  }
  ranked.sort((a, b) => b.score - a.score || a.instrument.isin.localeCompare(b.instrument.isin));
  const leaders = new Map<string, Candidate>();
  for (const pick of ranked) {
    const title = category(pick.instrument);
    const group = groups.find(g => g.title === title);
    if (!group) continue;
    group.count++;
    const key = pick.exposure.toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').trim();
    const leader = leaders.get(key);
    if (leader) {
      leader.peers++;
    } else {
      leaders.set(key, pick);
      if (group.picks.length < 3) group.picks.push(pick);
    }
  }
  return groups.filter(group => group.picks.length);
}
