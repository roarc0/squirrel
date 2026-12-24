import type { ReactElement } from 'react';
import { Avatar, Badge, Box, Group, Kbd, Menu, SegmentedControl, Text, Tooltip } from '@mantine/core';
import { IconCheck, IconEye, IconEyeOff, IconLogout, IconMoon, IconSettings, IconSun, IconUser, IconUserPlus } from '@tabler/icons-react';
import type { AuthUser } from '../../auth';
import { ACCENTS, ACCENT_LABELS, ACCENT_HEX, type ThemeScheme } from '../../utils/userTheme';
import type { SidebarProps } from '../Sidebar';

export function formatUserName(user: AuthUser | null) {
  if (!user) return 'Personal Portfolio';
  const emailPart = user.email.split('@')[0] ?? '';
  const namePart = emailPart.replace(/[0-9]+$/, '');
  if (!namePart) return emailPart;
  return namePart
    .split(/[._-]/)
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

type Props = Pick<SidebarProps, 'collapsed' | 'currentUser' | 'signedInUsers' | 'onSwitchAccount' |
  'onAddAccount' | 'onSignOut' | 'onNavigate' | 'hideBalances' | 'onToggleHideBalances' |
  'accent' | 'scheme' | 'onApplyTheme'>;

export function UserMenu({ children, collapsed, currentUser, signedInUsers, onSwitchAccount, onAddAccount,
  onSignOut, onNavigate, hideBalances, onToggleHideBalances, accent, scheme, onApplyTheme }: Props & {children: ReactElement}) {
  return (
    <Menu shadow="xl" width={260} position={collapsed ? 'right-end' : 'top-start'} radius="md" withArrow>
      <Menu.Target>{children}</Menu.Target>
      <Menu.Dropdown p="xs">
        {currentUser && (
          <>
            <Box px="xs" py="xs">
              <Group gap="xs" align="center" mb={2}>
                <Text size="sm" fw={700}>{formatUserName(currentUser)}</Text>
                {currentUser.is_admin && <Badge size="xs" color="teal" variant="filled">admin</Badge>}
              </Group>
              <Text size="xs" c="dimmed" truncate>{currentUser.email}</Text>
              <Text
                size="10px"
                c="dimmed"
                style={{ fontFamily: 'monospace', cursor: 'pointer', marginTop: 4 }}
                title="Click to copy ID"
                onClick={() => navigator.clipboard.writeText(currentUser.google_id)}
              >
                ID: {currentUser.google_id.slice(0, 16)}...
              </Text>
            </Box>
            <Menu.Divider />
          </>
        )}

        {signedInUsers.length > 1 && (
          <>
            <Box px="xs" pt={4}>
              <Text size="10px" fw={700} c="dimmed" tt="uppercase">Signed-in users</Text>
            </Box>
            {signedInUsers.map(user => (
              <Menu.Item
                key={user.google_id}
                leftSection={<Avatar src={user.picture} size={22} radius="xl"><IconUser size={12} /></Avatar>}
                rightSection={user.google_id === currentUser?.google_id ? <IconCheck size={14} /> : null}
                onClick={() => user.google_id !== currentUser?.google_id && onSwitchAccount(user.google_id)}
              >
                <Text size="xs" truncate>{user.email}</Text>
              </Menu.Item>
            ))}
            <Menu.Divider />
          </>
        )}

        {currentUser && (
          <Menu.Item leftSection={<IconUserPlus size={15} />} onClick={onAddAccount}>
            Add another account
          </Menu.Item>
        )}

        <Menu.Item
          leftSection={hideBalances ? <IconEyeOff size={15} /> : <IconEye size={15} />}
          onClick={onToggleHideBalances}
          rightSection={<Kbd size="xs">⌘H</Kbd>}
        >
          {hideBalances ? 'Show Balances' : 'Hide Balances'}
        </Menu.Item>

        <Menu.Item
          leftSection={<IconSettings size={15} />}
          onClick={() => onNavigate('settings')}
        >
          Settings
        </Menu.Item>

        <Menu.Divider />

        <Box px="xs" py="xs">
          <Text size="10px" fw={700} c="dimmed" tt="uppercase" style={{ letterSpacing: '0.06em' }} mb={6}>Theme & Appearance</Text>
          <SegmentedControl
            size="xs"
            fullWidth
            value={scheme}
            onChange={v => onApplyTheme(v as ThemeScheme, accent)}
            data={[
              { value: 'light', label: <Group gap={4} justify="center"><IconSun size={13} /><span>Light</span></Group> },
              { value: 'dark', label: <Group gap={4} justify="center"><IconMoon size={13} /><span>Dark</span></Group> },
            ]}
            mb="xs"
          />
          <Group gap={8} justify="space-between" wrap="nowrap" px={2} py={2}>
            {ACCENTS.map(a => (
              <Tooltip key={a} label={ACCENT_LABELS[a]} position="top" withArrow>
                <Box
                  component="button"
                  w={22}
                  h={22}
                  onClick={() => onApplyTheme(scheme, a)}
                  aria-label={ACCENT_LABELS[a]}
                  style={{
                    borderRadius: '50%',
                    background: ACCENT_HEX[a],
                    cursor: 'pointer',
                    border: 'none',
                    padding: 0,
                    flexShrink: 0,
                    boxShadow: a === accent
                      ? `0 0 0 2px var(--mantine-color-body), 0 0 0 4px ${ACCENT_HEX[a]}`
                      : '0 1px 3px rgba(0,0,0,0.15)',
                    transform: a === accent ? 'scale(1.1)' : 'scale(1)',
                    transition: 'transform 0.15s ease, box-shadow 0.15s ease',
                  }}
                />
              </Tooltip>
            ))}
          </Group>
        </Box>

        {currentUser && (
          <>
            <Menu.Divider />
            <Menu.Item color="red" leftSection={<IconLogout size={15} />} onClick={onSignOut}>
              Sign out current account
            </Menu.Item>
          </>
        )}
      </Menu.Dropdown>
    </Menu>
  );
}
