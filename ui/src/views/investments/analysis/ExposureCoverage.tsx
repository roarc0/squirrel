import { Box, Group, Progress, SegmentedControl, Text } from '@mantine/core';
import { percent } from '../../../utils/format';
import type { Dimension } from './analysis';
import { shareLabel } from './geoRadar';

export function ExposureCoverage({ dimension, onChange, total, unknown, format }: {
  dimension: Dimension; onChange: (value: Dimension) => void; total: number; unknown: number | undefined;
  format: (value: number) => string;
}) {
  const coveredPct = total && unknown !== undefined ? 100 * (total - unknown) / total : 0;
  // Round one side only so the two displayed amounts always add up to the total.
  return <Group role="region" aria-label="Exposure coverage" mt="sm" pt="sm" gap="sm"
    style={{ borderTop: '1px solid var(--mantine-color-default-border)' }}>
    <SegmentedControl<Dimension> size="xs" aria-label="Exposure" value={dimension} onChange={onChange}
      data={[{label:'Securities', value:'holdings'}, {label:'Countries', value:'countries'}, {label:'Sectors', value:'sectors'}]} />
    {unknown !== undefined && (total ? <Box style={{ flex: '1 1 300px' }}>
      <Group justify="space-between" gap={4}>
        <Box>
          <Text size="xs" c="teal" fw={600}>Identified · {shareLabel(coveredPct)}</Text>
          <Text size="sm" fw={650}>{format(total - Math.round(unknown))}</Text>
        </Box>
        <Box ta="right">
          <Text size="xs" c="dimmed" fw={600}>Unknown · {shareLabel(100 * unknown / total)}</Text>
          <Text size="sm" fw={650}>{format(unknown)}</Text>
        </Box>
      </Group>
      <Progress value={coveredPct} color="teal" size={6} mt={6} aria-label="Identified exposure" />
    </Box> : <Text size="sm" c="dimmed">No market value to analyse.</Text>)}
  </Group>;
}

export function CoverageNote({ reason, bps, amount }: { reason: string; bps: number; amount: string }) {
  return <Text size="xs" fw={500}>
    {reason}{bps > 0 && <> · {amount} unknown ({percent(bps)})</>}
  </Text>;
}
