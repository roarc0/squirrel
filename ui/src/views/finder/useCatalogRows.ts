import { useMemo } from 'react';
import { type Instrument, type InstrumentAlternative } from '../../api';
import { type SortDirection } from '../../components/DataTable';
import {
  computeInstrumentScore,
  isESG,
  matchesFilters,
  parseSearchTerms,
  resolveInstrumentProvider,
  type InstrumentFilters,
} from '../../utils/rankFilters';

export type CatalogRow = {
  instrument: Instrument;
  score: number | null;
  similarity?: InstrumentAlternative;
};
const getRowSortValue = (row: CatalogRow, key: string) => {
  const inst = row.instrument;
  switch (key) {
    case 'score':
      return row.score ?? -999999;
    case 'similarity':
      return row.similarity?.better ? 2 : row.similarity?.match === 'exact_index' ? 1 : 0;
    case 'name':
      return (inst.name || '').toLowerCase();
    case 'ticker':
      return (inst.ticker || '').toLowerCase();
    case 'isin':
      return inst.isin || '';
    case 'type':
      return inst.instrument_type || '';
    case 'issuer':
      return resolveInstrumentProvider(inst).toLowerCase();
    case 'asset_class':
    case 'assetClass':
      return (inst.asset_class || '').toLowerCase();
    case 'esg':
      return isESG(inst) ? 1 : 0;
    case 'exposure':
      return (inst.index_name || inst.investment_focus || '').toLowerCase();
    case 'policy':
      return inst.distribution || '';
    case 'replication':
      return inst.replication || '';
    case 'ter':
      return inst.ter_bps;
    case 'size':
      return inst.fund_size_million;
    case 'domicile':
      return inst.domicile || '';
    case 'currency':
      return inst.fund_currency || '';
    case 'inception':
      return inst.inception_date || '';
    case 'tracking':
      return inst.tracking_difference_bps ?? 999999;
    case 'enriched':
      return inst.refreshed_at || '';
    default:
      return 0;
  }
};

export function useCatalogRows(
  instruments: Instrument[],
  alternatives: InstrumentAlternative[],
  similarity: string,
  filters: InstrumentFilters,
  localSortKey: string,
  localSortDir: SortDirection,
  stars: ReadonlySet<string>,
) {
  const rows: CatalogRow[] = useMemo(() => {
    if (similarity) {
      return alternatives.map((item) => ({
        instrument: item.instrument,
        score: computeInstrumentScore(item.instrument),
        similarity: item,
      }));
    }
    return instruments.map((instrument) => ({
      instrument,
      score: computeInstrumentScore(instrument),
    }));
  }, [instruments, similarity, alternatives]);

  const matchingRows = useMemo(() => {
    if (similarity) return rows;
    const terms = parseSearchTerms(filters.query, filters.excludeQuery);
    const asOf = Date.now();
    return rows.filter(({ instrument }) => matchesFilters(instrument, filters, asOf, terms));
  }, [rows, similarity, filters]);

  const sortStars = !localSortKey || localSortKey === 'starred' ? stars : undefined;
  const sortedRows = useMemo(() => {
    if (sortStars) {
      if (!sortStars.size) return matchingRows;
      const favorites: CatalogRow[] = [];
      const others: CatalogRow[] = [];
      for (const row of matchingRows) {
        (sortStars.has(row.instrument.isin) ? favorites : others).push(row);
      }
      return localSortKey && localSortDir === 'asc' ? others.concat(favorites) : favorites.concat(others);
    }
    const direction = localSortDir === 'desc' ? -1 : 1;
    return matchingRows
      .map(row => ({ row, value: getRowSortValue(row, localSortKey) ?? 0 }))
      .sort(({ value: a }, { value: b }) => {
        if (typeof a === 'string' && typeof b === 'string') return direction * a.localeCompare(b);
        return direction * (a < b ? -1 : a > b ? 1 : 0);
      })
      .map(item => item.row);
  }, [matchingRows, localSortKey, localSortDir, sortStars]);

  const avgTer = useMemo(() => {
    const withTer = matchingRows.filter((r) => r.instrument.ter_bps > 0);
    if (!withTer.length) return 0;
    const sum = withTer.reduce((acc, r) => acc + r.instrument.ter_bps, 0);
    return sum / withTer.length / 100;
  }, [matchingRows]);

  return { rows, matchingRows, sortedRows, avgTer };
}
