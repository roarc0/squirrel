import type { ReactNode } from 'react';
import { Card, Text, Tooltip } from '@mantine/core';

type Props = {
  label: string;
  value: string;
  color?: string;
  detail?: ReactNode;
  help?: string;
};

export function MetricCard({ label, value, color, detail, help }: Props) {
  const card = (
    <Card withBorder className="metric-card" p="sm" radius="md"
      tabIndex={help ? 0 : undefined} aria-label={help && `${label}: ${value}. ${help}`}>
      <Text size="xs" fw={600} c="dimmed">{label}</Text>
      <Text size="xl" fw={700} c={color} my={3} lh={1.25}>{value}</Text>
      {typeof detail === 'string' ? <Text size="xs" c="dimmed" lh={1.4}>{detail}</Text> : detail}
    </Card>
  );
  return help ? (
    <Tooltip label={help} multiline maw="min(280px, 90vw)" withArrow events={{ hover: true, focus: true, touch: true }}>
      {card}
    </Tooltip>
  ) : card;
}
