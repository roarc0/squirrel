import { ActionIcon, Badge, Box, Button, Card, Group, Indicator, Popover, ScrollArea, Stack, Text } from '@mantine/core';
import { IconBell, IconBellRinging, IconCheck } from '@tabler/icons-react';
import type { SidebarProps } from '../Sidebar';

export function DiagnosticsBell({ collapsed, diagnostics, onNavigate }: Pick<SidebarProps, 'collapsed' | 'diagnostics' | 'onNavigate'>) {
  const diagnosticsCount = diagnostics.length;
  return (
    <Popover width="min(360px, calc(100vw - 24px))" position={collapsed ? 'right-start' : 'bottom-end'} shadow="md" radius="lg" withArrow>
      <Popover.Target>
        <ActionIcon variant="subtle" color={diagnosticsCount ? 'orange' : 'gray'} size="md"
          title="Diagnostics & Alerts" aria-label="Diagnostics and alerts" style={{ overflow: 'visible' }}>
          <Indicator display="flex" label={diagnosticsCount} size={15} offset={-2} color="orange" disabled={!diagnosticsCount}
            styles={{ indicator: { fontSize: 10, fontWeight: 700, paddingInline: 3 } }}>
            {diagnosticsCount ? <IconBellRinging size={17} /> : <IconBell size={17} />}
          </Indicator>
        </ActionIcon>
      </Popover.Target>
      <Popover.Dropdown p="sm">
        <Group justify="space-between" align="center" pb="xs" mb="xs" style={{ borderBottom: '1px solid var(--mantine-color-default-border)' }}>
          <Group gap="xs">
            <IconBellRinging size={18} color="var(--mantine-color-teal-6)" />
            <Text fw={750} size="sm">Diagnostics & Warnings</Text>
          </Group>
          <Badge color={diagnosticsCount > 0 ? 'orange' : 'teal'} variant="light" size="sm">
            {diagnosticsCount} {diagnosticsCount === 1 ? 'issue' : 'issues'}
          </Badge>
        </Group>

        {diagnosticsCount === 0 ? (
          <Stack align="center" gap="xs" py="md">
            <IconCheck size={28} color="var(--mantine-color-teal-6)" />
            <Text size="sm" fw={600} c="teal">No issues detected</Text>
            <Text size="xs" c="dimmed" ta="center">No diagnostic warnings or allocation issues detected across your portfolio.</Text>
          </Stack>
        ) : (
          <ScrollArea.Autosize mah={360} offsetScrollbars>
            <Stack gap="xs">
              {diagnostics.map(diag => (
                <Card key={diag.id} withBorder radius="md" p="xs" style={{ background: 'var(--mantine-color-body)' }}>
                  <Group justify="space-between" align="center" mb={4}>
                    <Badge color={diag.severity === 'warning' ? 'orange' : diag.severity === 'alert' ? 'red' : 'blue'} variant="light" size="xs">
                      {diag.category.toUpperCase()}
                    </Badge>
                    <Text size="10px" c="dimmed" tt="uppercase" fw={700}>{diag.severity}</Text>
                  </Group>
                  <Text fw={700} size="xs" mb={2}>{diag.title}</Text>
                  <Text size="xs" c="dimmed" lh={1.35} mb="xs">{diag.message}</Text>
                  <Button
                    size="compact-xs"
                    variant="light"
                    color="teal"
                    onClick={() => onNavigate(diag.category === 'cash' ? 'settings' : 'investments')}
                  >
                    Resolve →
                  </Button>
                </Card>
              ))}
            </Stack>
          </ScrollArea.Autosize>
        )}
        {diagnosticsCount > 0 && (
          <Box pt="xs" mt="xs" style={{ borderTop: '1px solid var(--mantine-color-default-border)' }}>
            <Button
              fullWidth
              size="xs"
              variant="light"
              color="orange"
              onClick={() => onNavigate('diagnostics')}
            >
              Open all in Overview Diagnostics ({diagnosticsCount}) →
            </Button>
          </Box>
        )}
      </Popover.Dropdown>
    </Popover>
  );
}
