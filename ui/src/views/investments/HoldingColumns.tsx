import { ColumnPicker } from '../../components/ColumnPicker';

export const defaultColumns = ['invested', 'profit', 'weight', 'pac'];
const labels = {
  invested: 'Invested', profit: 'Gain / loss', weight: 'Account %, target and drift', pac: 'PAC share',
  actual: 'Weight across accounts in currency', type: 'Type', asset_class: 'Asset class',
  ter: 'TER', aum: 'Fund size', tax: 'Tax',
};
export const allColumns = Object.keys(labels);

export function HoldingColumns({ columns, onChange }: { columns: string[]; onChange: (columns: string[]) => void }) {
  return <ColumnPicker hint="Instrument and current value always shown" defaults={defaultColumns}
    options={Object.entries(labels).map(([value,label]) => ({value,label}))} value={columns} onChange={onChange} />;
}
