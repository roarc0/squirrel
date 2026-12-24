import type { Holding, Instrument } from '../../api';
import { checkAge } from '../../utils/format.ts';

type Filters = { accountIDs: string[]; query: string; assetClass: string | null; reviewOnly: boolean };

export function filterPositions(holdings: Holding[], instruments: Map<number, Instrument>, filters: Filters, now = Date.now()) {
  const { accountIDs, assetClass, reviewOnly } = filters;
  const query = filters.query.trim().toLowerCase();
  const shown: Holding[] = [];
  const hidden: { holding: Holding; reason: string }[] = [];
  let reviewCount = 0;
  for (const holding of holdings) {
    const isin = holding.instrument_isin || instruments.get(holding.instrument_id)?.isin;
    if (accountIDs.length && !accountIDs.includes(String(holding.account_id))) {
      hidden.push({ holding, reason: 'Account' });
    } else if (assetClass && (holding.asset_class || 'other') !== assetClass) {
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
