import { Button, Checkbox, Popover, Stack, Text } from '@mantine/core';
import { IconColumns } from '@tabler/icons-react';

export const defaultColumns = ['invested', 'profit', 'weight', 'pac'];
const labels = {
  invested: 'Invested', profit: 'Gain / loss', weight: 'Account %, target and drift', pac: 'PAC share',
  actual: 'Weight across accounts in currency', type: 'Type', asset_class: 'Asset class',
  ter: 'TER', aum: 'Fund size', tax: 'Tax',
};
export const allColumns = Object.keys(labels);

export function HoldingColumns({ columns, onChange }: { columns: string[]; onChange: (columns: string[]) => void }) {
  return (
    <Popover position="bottom-end" trapFocus shadow="sm">
      <Popover.Target>
        <Button size="xs" variant="default" leftSection={<IconColumns size={15} />}>Columns</Button>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap="xs">
          <Text size="xs" c="dimmed">Instrument and current value always shown</Text>
          <Checkbox.Group value={columns} onChange={onChange}>
            <Stack gap="xs">
              {Object.entries(labels).map(([key, label]) => <Checkbox key={key} size="xs" value={key} label={label} />)}
            </Stack>
          </Checkbox.Group>
          <Button size="xs" variant="light" onClick={() => onChange(defaultColumns)}>Reset columns</Button>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  );
}
