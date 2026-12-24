import { useMemo } from 'react';
import { type Instrument, type InstrumentAlternative } from '../../api';
import { type SortDirection } from '../../components/DataTable';
import {
  computeInstrumentScore,
  isESG,
  matchesFilters,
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
    case 'starred':
      return inst.starred ? 1 : 0;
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
  starVersion: number,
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
  }, [instruments, similarity, alternatives, starVersion]);

  const matchingRows = useMemo(() => {
    if (similarity) return rows;
    return rows.filter(({ instrument }) => matchesFilters(instrument, filters));
  }, [rows, similarity, filters]);

  const sortedRows = useMemo(() => {
    const list = [...matchingRows];
    if (localSortKey) {
      list.sort((a, b) => {
        const valA = getRowSortValue(a, localSortKey);
        const valB = getRowSortValue(b, localSortKey);
        let comp = 0;
        if (typeof valA === 'string' && typeof valB === 'string') {
          comp = valA.localeCompare(valB);
        } else {
          comp = (valA ?? 0) < (valB ?? 0) ? -1 : (valA ?? 0) > (valB ?? 0) ? 1 : 0;
        }
        return localSortDir === 'desc' ? -comp : comp;
      });
    } else {
      // Starred instruments automatically ordered at top when no column sort is selected
      list.sort((a, b) => (b.instrument.starred ? 1 : 0) - (a.instrument.starred ? 1 : 0));
    }
    return list;
  }, [matchingRows, localSortKey, localSortDir]);

  const avgTer = useMemo(() => {
    const withTer = matchingRows.filter((r) => r.instrument.ter_bps > 0);
    if (!withTer.length) return 0;
    const sum = withTer.reduce((acc, r) => acc + r.instrument.ter_bps, 0);
    return sum / withTer.length / 100;
  }, [matchingRows]);

  return { rows, matchingRows, sortedRows, avgTer };
}
