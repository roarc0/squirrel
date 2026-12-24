import { Button, Checkbox, Popover, Stack, Text } from '@mantine/core';
import { IconColumns } from '@tabler/icons-react';

export function ColumnPicker<K extends string>({ options, value, defaults, onChange, hint }: {
  options: { value: K; label: string }[];
  value: K[];
  defaults: K[];
  onChange: (selection: K[]) => void;
  hint: string;
}) {
  return (
    <Popover position="bottom-end" trapFocus shadow="sm" returnFocus>
      <Popover.Target>
        <Button size="xs" variant="default" leftSection={<IconColumns size={15} />}>Columns</Button>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap="xs" mah="65dvh" style={{ overflowY: 'auto' }}>
          <Text size="xs" c="dimmed">{hint}</Text>
          {options.map(({value: key, label}) =>
            <Checkbox key={key} size="xs" checked={value.includes(key)} label={label}
              onChange={event => onChange(event.currentTarget.checked ? [...value, key] : value.filter(k => k !== key))} />
          )}
          <Button size="xs" variant="light" onClick={() => onChange(defaults)}>Reset columns</Button>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  );
}
