import { Group, Text } from '@mantine/core';
import { IconTrendingDown, IconTrendingUp } from '@tabler/icons-react';
import { getHideBalancesState, signedMoney, signedPercent, changeColor } from '../utils/format';
import { performanceMood } from '../utils/visual';

export function PerformanceResult({
  value,
  invested,
  currency,
  mood = false,
}: {
  value: number;
  invested: number;
  currency: string;
  mood?: boolean;
}) {
  if (invested <= 0) return <Text size="sm" c="dimmed">—</Text>;
  if (getHideBalancesState()) return <Text size="sm">••••••</Text>;
  const change = value - invested;
  const changePercent = (change / invested) * 100;
  const state = performanceMood(changePercent);
  return (
    <Group gap={4} wrap="nowrap" align="center">
      {mood && <Text title={state.label} size="lg" lh={1}>{state.emoji}</Text>}
      {change === 0 ? null : change > 0 ? (
        <IconTrendingUp size={14} color="var(--gain)" />
      ) : (
        <IconTrendingDown size={14} color="var(--loss)" />
      )}
      <Text size="sm" fw={700} c={changeColor(change)}>
        {signedMoney(change, currency)} · {signedPercent(changePercent)}
      </Text>
    </Group>
  );
}
