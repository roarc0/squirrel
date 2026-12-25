import { Group, Loader, Text } from '@mantine/core';

export function LoadingStatus({ children }: { children: string }) {
  return (
    <Group gap="xs" wrap="nowrap" role="status" aria-label={children}>
      <Loader size="xs" aria-hidden />
      <Text size="sm" c="dimmed">{children}</Text>
    </Group>
  );
}
