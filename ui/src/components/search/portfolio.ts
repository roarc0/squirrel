import type { Account, Holding, Instrument } from '../../api';
import type { ReviewScope } from '../../views/investments/review/review';

export type PortfolioCommand = {
  id: string;
  title: string;
  subtitle: string;
  category: 'Accounts' | 'Holdings' | 'Instruments';
} & (
  | { kind: 'account'; accountId: number }
  | { kind: 'update'; scope: ReviewScope }
  | { kind: 'detail' | 'compare'; isin: string }
);

// Index only fields displayed by the palette. Balance changes must never change the results.
export function portfolioIndex(accounts: Account[], holdings: Holding[], instruments: Instrument[]) {
  const active = new Map(accounts.filter(a => !a.archived).map(({ id, name, institution, currency }) => [
    id, { id, name, subtitle: [institution, currency].filter(Boolean).join(' · '), holdingIds: [] as number[] },
  ]));
  const catalog = instruments.map(({ id, name, ticker, isin, instrument_type }) => ({
    id, name, ticker, isin, type: instrument_type, key: [name, ticker, isin, instrument_type].join(' ').toLowerCase(),
  }));
  const byId = new Map(catalog.map(i => [i.id, i]));
  const positions = [];
  for (const h of holdings) {
    const account = active.get(h.account_id);
    if (!account) continue;
    account.holdingIds.push(h.id);
    const item = byId.get(h.instrument_id);
    const isin = h.instrument_isin || item?.isin;
    const name = h.instrument_name || item?.name || isin || 'Unnamed position';
    const ticker = h.instrument_ticker || item?.ticker;
    const key = [name, isin, ticker, h.instrument_type, item?.key, account.name, account.subtitle].join(' ').toLowerCase();
    positions.push({ id: h.id, name, isin, ticker, key, account, inCatalog: item?.isin === isin });
  }
  return { accounts: [...active.values()], positions, catalog };
}

export function searchPortfolio(index: ReturnType<typeof portfolioIndex>, query: string) {
  const terms = query.toLowerCase().trim().split(/\s+/);
  const intent = ['update', 'open', 'compare'].includes(terms[0]) ? terms.shift() : undefined;
  const results: PortfolioCommand[] = [];
  if (!terms[0]) return results;
  const matches = (key: string) => terms.every(t => key.includes(t));

  if (intent !== 'compare') {
    for (const { id, name, subtitle, holdingIds } of index.accounts) {
      if (!matches([name, subtitle].join(' ').toLowerCase())) continue;
      if (intent !== 'update') results.push({
        id: 'account-' + id, kind: 'account', category: 'Accounts', title: 'Investments in ' + name, subtitle, accountId: id,
      });
      if (intent !== 'open') results.push({
        id: 'update-account-' + id, kind: 'update', category: 'Accounts', title: 'Update ' + name, subtitle,
        scope: { accountIds: [id], holdingIds, label: name },
      });
    }
  }

  const seen = new Set<string>();
  const addInstrument = (category: 'Holdings' | 'Instruments', name: string, isin: string, subtitle: string, inCatalog: boolean) => {
    if (seen.has(isin)) return;
    seen.add(isin);
    if (!intent || intent === 'open') results.push({ id: 'detail-' + isin, kind: 'detail', category, title: name, subtitle, isin });
    if (inCatalog && (!intent || intent === 'compare')) results.push({
      id: 'compare-' + isin, kind: 'compare', category, title: 'Compare ' + name, subtitle: 'Finder · ' + isin, isin,
    });
  };
  for (const { id, account, name, isin, ticker, key, inCatalog } of index.positions) {
    if (!matches(key)) continue;
    const subtitle = [account.name, ticker, isin].filter(Boolean).join(' · ');
    if (isin) addInstrument('Holdings', name, isin, subtitle, inCatalog);
    if (!intent || intent === 'update') results.push({
      id: 'update-holding-' + id, kind: 'update', category: 'Holdings', title: 'Update ' + name, subtitle,
      scope: { accountIds: [account.id], holdingIds: [id], label: account.name + ' · ' + name },
    });
  }

  if (intent === 'update') return results;
  let count = 0;
  for (const { name, isin, ticker, type, key } of index.catalog) {
    if (seen.has(isin) || !matches(key)) continue;
    const subtitle = [type.toUpperCase(), ticker, isin].filter(Boolean).join(' · ');
    addInstrument('Instruments', name, isin, subtitle, true);
    if (++count === 8) break;
  }
  return results;
}
