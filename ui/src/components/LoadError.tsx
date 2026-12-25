import { Alert, Button, Group, Text } from '@mantine/core';

type Props = {
  title: string;
  message: string;
  retry: () => void;
  busy?: boolean;
  warning?: boolean;
};

export function LoadError({ title, message, retry, busy, warning }: Props) {
  return (
    <Alert role="alert" title={title} color={warning ? 'orange' : 'red'} p="sm" style={{ overflowWrap: 'anywhere' }}>
      <Group gap="xs" justify="space-between">
        <Text size="sm" style={{ flex: '1 1 12rem' }}>{message}</Text>
        <Button type="button" size="compact-sm" variant="light" loading={busy} onClick={retry}>Retry</Button>
      </Group>
    </Alert>
  );
}
