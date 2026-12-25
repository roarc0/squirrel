import type { Account, Holding, Instrument } from '../../api';
import { checkAge } from '../../utils/format.ts';

export function holdingClass(h: Holding) {
  return h.asset_class || (h.instrument_type === 'stock' ? 'equity' : 'other');
}

export function investmentScope(accounts: Account[], holdings: Holding[], selectedIDs: string[], selectedCurrency: string) {
  const allAccounts = accounts.filter(account => !account.archived);
  const active = new Set(allAccounts.map(account => account.id));
  const allHoldings = holdings.filter(h => active.has(h.account_id));
  const currencies = [...new Set(allAccounts.map(a => a.currency))].sort();
  const accountIDs = [...new Set(selectedIDs)].filter(id => String(Number(id)) === id && active.has(Number(id)));
  const currency = currencies.includes(selectedCurrency) ? selectedCurrency : '';
  const excluded = new Map<number, string>();
  for (const account of allAccounts) {
    if (accountIDs.length && !accountIDs.includes(String(account.id))) excluded.set(account.id, 'Account');
    else if (currency && account.currency !== currency) excluded.set(account.id, 'Currency');
  }
  return {
    allAccounts, allHoldings, accountIDs, currency, currencies, active, excluded,
    scoped: !!(accountIDs.length || currency),
    accounts: allAccounts.filter(a => !excluded.has(a.id)),
    holdings: allHoldings.filter(h => !excluded.has(h.account_id)),
  };
}

type Filters = { excluded: Map<number, string>; query: string; assetClass: string | null; reviewOnly: boolean };

export function filterPositions(holdings: Holding[], instruments: Map<number, Instrument>, filters: Filters, now = Date.now()) {
  const { excluded, assetClass, reviewOnly } = filters;
  const query = filters.query.trim().toLowerCase();
  const shown: Holding[] = [];
  const hidden: { holding: Holding; reason: string }[] = [];
  let reviewCount = 0;
  for (const holding of holdings) {
    const isin = holding.instrument_isin || instruments.get(holding.instrument_id)?.isin;
    const reason = excluded.get(holding.account_id);
    if (reason) {
      hidden.push({ holding, reason });
    } else if (assetClass && holdingClass(holding) !== assetClass) {
      hidden.push({ holding, reason: 'Asset class' });
    } else if (query && ![holding.instrument_name, holding.instrument_ticker, isin].some(s => s?.toLowerCase().includes(query))) {
      hidden.push({ holding, reason: 'Search' });
    } else {
      const { review } = checkAge(holding, now);
      if (review) reviewCount++;
      if (reviewOnly && !review) hidden.push({ holding, reason: 'Recently checked' });
      else shown.push(holding);
    }
  }
  return { shown, hidden, reviewCount };
}
