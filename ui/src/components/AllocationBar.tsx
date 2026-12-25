import { Box, Group, Stack, Text, Tooltip, UnstyledButton } from '@mantine/core';
import { chipColor } from './Chip';
import { money } from '../utils/format';

export interface AllocationSegment {
  label: string;
  value: number;
  key?: string;
}

export function AllocationBar({
  segments,
  currency,
  total,
  selectedKey,
  onSelectKey,
}: {
  segments: AllocationSegment[];
  currency?: string;
  total: number;
  selectedKey?: string | null;
  onSelectKey?: (key: string | null) => void;
}) {
  const visible = segments.filter(segment => segment.value > 0);

  return (
    <Stack gap="xs" mt="sm">
      {total > 0 && <Box
        h={9}
        bg="light-dark(var(--mantine-color-gray-2), var(--mantine-color-dark-5))"
        style={{ display: 'flex', overflow: 'hidden', borderRadius: 999 }}
      >
        {visible.map(segment => {
          const itemKey = segment.key ?? segment.label.toLowerCase();
          const isSelected = selectedKey === itemKey;
          const isDimmed = Boolean(selectedKey && !isSelected);
          const pct = total > 0 ? (segment.value / total) * 100 : 0;

          return (
            <Tooltip
              key={segment.label}
              label={`${segment.label}: ${pct.toFixed(1)}%${currency ? ` (${money(segment.value, currency)})` : ''}${onSelectKey ? ' · Click to filter' : ''}`}
              withArrow
            >
              <Box
                bg={`${chipColor(segment.label)}.5`}
                onClick={() => onSelectKey?.(isSelected ? null : itemKey)}
                style={{
                  width: `${pct}%`,
                  cursor: onSelectKey ? 'pointer' : 'default',
                  opacity: isDimmed ? 0.35 : 1,
                  transition: 'opacity 0.15s ease',
                }}
              />
            </Tooltip>
          );
        })}
      </Box>}
      <Stack gap={2}>
        {(onSelectKey ? segments : visible).map(segment => {
          const itemKey = segment.key ?? segment.label.toLowerCase();
          const isSelected = selectedKey === itemKey;
          const pct = total > 0 ? (segment.value / total) * 100 : 0;
          const share = total ? pct.toFixed(1) + '%' : '—';
          const row = <Group gap="xs" wrap="nowrap">
            <Box w={9} h={9} bg={chipColor(segment.label) + '.5'} style={{ borderRadius: 3, flexShrink: 0 }} />
            <Text size="sm" flex={1} style={{ overflowWrap: 'anywhere' }}>{segment.label}</Text>
            {currency && <Text size="xs" c="dimmed">{money(segment.value, currency)}</Text>}
            <Text size="sm" fw={650} ta="end" miw={55}>{share}</Text>
          </Group>;
          return onSelectKey ? (
            <UnstyledButton key={itemKey} className="allocation-filter" aria-pressed={isSelected}
              aria-label={`Filter by ${segment.label} · ${share}`}
              onClick={() => onSelectKey(isSelected ? null : itemKey)}>
              {row}
            </UnstyledButton>
          ) : <Box key={itemKey}>{row}</Box>;
        })}
      </Stack>
    </Stack>
  );
}
