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

export async function readRows(keys: RowKey[]): Promise<Partial<Rows>> {
  return Object.fromEntries(await Promise.all(keys.map(async key => [key, await loaders[key]()])));
}
