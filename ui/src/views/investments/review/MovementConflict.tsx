import { Box, Radio, SimpleGrid, Stack, Text, VisuallyHidden } from '@mantine/core';
import { money } from '../../../utils/format';
import type { PreviewRow, Resolution } from './statement';

export function MovementConflict({ conflict, incoming, currency, row, onChoose }: {
  conflict: NonNullable<PreviewRow['conflict']>; incoming: number; currency: string; row: number;
  onChoose: (choice: Resolution) => void;
}) {
  const { saved, choice } = conflict;
  const total = saved + incoming;
  return <Stack gap="xs" mt="xs">
    <SimpleGrid cols={2} spacing="xs">
      {([['Saved', saved], ['Statement', incoming]] as const).map(([label, amount]) =>
        <Box key={label} p="xs" bg="var(--mantine-color-default-hover)" style={{borderRadius:'var(--mantine-radius-sm)'}}>
          <Text size="xs" c="dimmed">{label}</Text>
          <Text size="sm" fw={650}>{money(amount,currency)}</Text>
        </Box>)}
    </SimpleGrid>
    <Radio.Group label={<VisuallyHidden>Daily total for row {row}</VisuallyHidden>} value={choice ?? ''} onChange={v => onChoose(v as Resolution)}>
      <Stack gap="xs">
        <Radio size="xs" value="keep" label="Keep saved total and skip this row" />
        <Radio size="xs" value="replace" label="Use statement amount as the full daily total" />
        <Radio size="xs" value="combine" label={'Combine to ' + money(total,currency)}
          disabled={total > 1_000_000_000_000}
          description={total > 1_000_000_000_000 ? 'Combined amount exceeds the limit.' : 'Only if this is a separate movement on the same day.'} />
      </Stack>
    </Radio.Group>
  </Stack>;
}
