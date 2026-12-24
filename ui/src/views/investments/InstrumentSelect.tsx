import { Select } from '@mantine/core';
import type { Instrument } from '../../api';
import { instrumentLabels } from '../../utils/format';

export function InstrumentSelect({ instruments, value, onChange, label = 'Instrument' }: {
  instruments: Instrument[];
  value: string | null;
  onChange: (value: string | null) => void;
  label?: string;
}) {
  return <Select searchable required limit={40} label={label} placeholder="Search name, ticker or ISIN"
    nothingFoundMessage="No ticker, name, or ISIN match" value={value}
    data={instruments.map(item => ({
      value: String(item.id),
      label: [item.ticker, item.name, instrumentLabels[item.instrument_type], item.isin].filter(Boolean).join(' · '),
    }))}
    onChange={onChange} />;
}
