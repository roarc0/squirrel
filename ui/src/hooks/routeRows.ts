import type { RouteState } from '../utils/routes';
import { listHoldings, listInstruments, listReferenceRates, listSnapshots, listTaxRates } from '../api';

const loaders = {
  holdings: listHoldings, snapshots: listSnapshots, instruments: listInstruments,
  rates: listReferenceRates, taxRates: listTaxRates,
};
export type RowKey = keyof typeof loaders;
export type Rows = { [K in RowKey]: Awaited<ReturnType<typeof loaders[K]>> };

export const routeRows: Record<string, RowKey[]> = {
  overview: ['holdings', 'snapshots'],
  accounts: ['rates', 'taxRates'],
  investments: ['holdings', 'snapshots', 'instruments', 'taxRates'],
  agent: ['holdings', 'snapshots', 'instruments'],
  backtest: ['holdings', 'instruments'],
  instruments: ['instruments'],
  market: ['rates'],
  review: ['holdings', 'snapshots', 'instruments', 'taxRates'],
  search: ['holdings', 'instruments'],
};

const investmentTabs: Record<string, RowKey[]> = {
  targets: ['holdings'],
  analysis: ['holdings', 'instruments'],
  performance: ['holdings', 'instruments', 'snapshots'],
};
const none: RowKey[] = [];

export function rowsForRoute({ section, subtab }: RouteState) {
  if (section === 'investments' && subtab) return investmentTabs[subtab] ?? routeRows.investments;
  return routeRows[section] ?? none;
}

// One reader per workspace load. Navigation and retries can share unfinished
// batches, but a write or user switch must never reuse their results.
export function createRowReader() {
  const reads = new Map<RowKey, Promise<Rows[RowKey]>>();
  return async (keys: RowKey[]): Promise<Partial<Rows>> => {
    return Object.fromEntries(await Promise.all(keys.map(async key => {
      let read = reads.get(key);
      if (!read) {
        read = loaders[key]().catch(error => {
          reads.delete(key);
          throw error;
        });
        reads.set(key, read);
      }
      return [key, await read];
    })));
  };
}
