import React from 'react';
import { visibleTools } from './tools';
import {
  ActionIcon,
  Avatar,
  Badge,
  Box,
  Button,
  Card,
  Divider,
  Group,
  Indicator,
  Kbd,
  Menu,
  Popover,
  ScrollArea,
  SegmentedControl,
  Stack,
  Text,
  Tooltip,
  UnstyledButton,
} from '@mantine/core';
import {
  IconActivity,
  IconBell,
  IconBook,
  IconBellRinging,
  IconBriefcase,
  IconBuildingBank,
  IconCamera,
  IconChartPie,
  IconCheck,
  IconChevronRight,
  IconCompass,
  IconEye,
  IconEyeOff,
  IconLayoutSidebarLeftCollapse,
  IconLayoutSidebarLeftExpand,
  IconLogout,
  IconMoon,
  IconRobot,
  IconSearch,
  IconSettings,
  IconSun,
  IconUser,
  IconUserPlus,
  IconTools,
} from '@tabler/icons-react';
import type { AuthUser } from '../auth';
import type { Diagnostic, RefreshTickData } from '../api';
import { handleLinkClick } from '../utils/navigation';
import {
  type ThemeAccent,
  type ThemeScheme,
  ACCENT_HEX,
  ACCENT_LABELS,
  ACCENTS,
} from '../utils/userTheme';

export {
  type ThemeAccent,
  type ThemeScheme,
  ACCENT_HEX,
  ACCENT_LABELS,
  ACCENTS,
};

function NotificationBadge({ count, offsetBg = '#ffffff' }: { count: number; offsetBg?: string }) {
  if (count <= 0) return null;
  const isMultiDigit = count > 9;
  return (
    <Box
      style={{
        position: 'absolute',
        top: -2,
        right: -2,
        width: isMultiDigit ? 'auto' : 13,
        minWidth: 13,
        height: 13,
        padding: isMultiDigit ? '0 3.5px' : 0,
        borderRadius: 999,
        background: 'var(--mantine-color-orange-6)',
        color: '#ffffff',
        fontSize: 8.5,
        fontWeight: 800,
        fontFamily: 'system-ui, -apple-system, sans-serif',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        lineHeight: 1,
        boxShadow: `0 0 0 1.5px ${offsetBg}`,
        pointerEvents: 'none',
        zIndex: 2,
      }}
    >
      {count}
    </Box>
  );
}

export interface SidebarProps {
  collapsed: boolean;
  mobile?: boolean;
  onToggleCollapse: () => void;
  activeTab: string;
  onNavigate: (tab: string) => void;
  agentStatus: { color: string; label: string };
  diagnosticsCount: number;
  diagnostics: Diagnostic[];
  accountsCount: number;
  currentUser: AuthUser | null;
  signedInUsers: AuthUser[];
  hideBalances: boolean;
  onToggleHideBalances: () => void;
  onOpenUpdate: () => void;
  onOpenSearch: () => void;
  onOpenResources: () => void;
  onAddAccount: () => void;
  onSwitchAccount: (googleID: string) => void;
  onSignOut: () => void;
  scheme: ThemeScheme;
  accent: ThemeAccent;
  onApplyTheme: (scheme: ThemeScheme, accent: ThemeAccent) => void;
  enableBtp: boolean;
  squirrelIcon: React.ReactNode;
  squirrelBrandLogo: React.ReactNode;
  latestSnapshotDate?: string;
  refreshTick?: RefreshTickData | null;
  onToggleRefresh?: () => void;
}

export function formatRelativeSnapshot(dateStr?: string): { label: string; tooltip: string } {
  if (!dateStr) {
    return { label: 'No snapshot', tooltip: 'No snapshots recorded yet' };
  }
  try {
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      const year = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1;
      const day = parseInt(parts[2], 10);
      const snapshotDate = new Date(year, month, day);
      const today = new Date();
      const todayMid = new Date(today.getFullYear(), today.getMonth(), today.getDate());
      const diffMs = todayMid.getTime() - snapshotDate.getTime();
      const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));

      let label = '';
      if (diffDays <= 0) label = 'Today';
      else if (diffDays === 1) label = 'Yesterday';
      else if (diffDays < 7) label = `${diffDays}d ago`;
      else if (diffDays < 30) label = `${Math.max(1, Math.round(diffDays / 7))}w ago`;
      else if (diffDays < 365) label = `${Math.max(1, Math.round(diffDays / 30))}mo ago`;
      else label = `${Math.max(1, Math.round(diffDays / 365))}y ago`;

      const formatted = snapshotDate.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
      return { label, tooltip: `Last snapshot: ${formatted}` };
    }
  } catch {
    /* fallback */
  }
  return { label: dateStr, tooltip: `Last snapshot: ${dateStr}` };
}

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

export function Sidebar({
  collapsed,
  mobile = false,
  onToggleCollapse,
  activeTab,
  onNavigate,
  agentStatus,
  diagnosticsCount,
  diagnostics,
  accountsCount,
  currentUser,
  signedInUsers,
  hideBalances,
  onToggleHideBalances,
  onOpenUpdate,
  onOpenSearch,
  onOpenResources,
  onAddAccount,
  onSwitchAccount,
  onSignOut,
  scheme,
  accent,
  onApplyTheme,
  enableBtp,
  squirrelIcon,
  squirrelBrandLogo,
  latestSnapshotDate,
  refreshTick,
  onToggleRefresh,
}: SidebarProps) {
  const snapshotInfo = formatRelativeSnapshot(latestSnapshotDate);
  const userName = formatUserName(currentUser);
  const userSubtitle = currentUser?.is_admin
    ? 'Admin'
    : currentUser?.email
    ? currentUser.email
    : 'Personal Portfolio';

  const tools = visibleTools(enableBtp);
  const toolActive = tools.some(tool => tool.key === activeTab);
  const [toolsOpen, setToolsOpen] = React.useState(toolActive);
  React.useEffect(() => {
    if (toolActive) setToolsOpen(true);
  }, [activeTab, toolActive]);

  const navItems = [
    { key: 'overview', label: 'Overview', icon: <IconChartPie size={18} />, href: '/overview' },
    { key: 'accounts', label: 'Accounts', icon: <IconBuildingBank size={18} />, href: '/accounts', badge: accountsCount > 0 ? String(accountsCount) : undefined },
    { key: 'investments', label: 'Investments', icon: <IconBriefcase size={18} />, href: '/investments' },
    { key: 'instruments', label: 'Instruments', icon: <IconCompass size={18} />, href: '/instruments' },
    { key: 'agent', label: 'Agent', icon: (
      <Indicator inline display="flex" size={9} color={agentStatus.color} withBorder position="bottom-end">
        <IconRobot size={18} />
      </Indicator>
    ), status: agentStatus.label, href: '/agent', badge: 'AI', badgeColor: 'teal' },
  ];

  const renderDiagnosticsPopover = (trigger: React.ReactNode) => (
    <Popover width={360} position={collapsed ? 'right-start' : 'bottom-end'} shadow="md" radius="lg" withArrow>
      <Popover.Target>{trigger}</Popover.Target>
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
            <Text size="sm" fw={600} c="teal">All systems optimal!</Text>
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

  const renderUserMenu = (trigger: React.ReactNode) => (
    <Menu shadow="xl" width={260} position={collapsed ? 'right-end' : 'top-start'} radius="md" withArrow>
      <Menu.Target>{trigger}</Menu.Target>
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

  if (collapsed) {
    return (
      <aside className="app-sidebar collapsed">
        {/* Top brand icon & expand toggle */}
        <Stack gap="xs" align="center" w="100%" mb="md">
          <Box
            component="a"
            href="/overview"
            onClick={(e) => handleLinkClick(e, '/overview', onNavigate)}
            style={{ cursor: 'pointer', display: 'flex', justifyContent: 'center' }}
            title="Squirrel Overview"
            aria-label="Squirrel overview"
          >
            {squirrelIcon}
          </Box>
          <Tooltip label="Expand sidebar (⌘B)" position="right" withArrow offset={14}>
            <ActionIcon variant="subtle" color="gray" size="md" radius="md" onClick={onToggleCollapse} aria-label="Expand sidebar">
              <IconLayoutSidebarLeftExpand size={18} />
            </ActionIcon>
          </Tooltip>
        </Stack>

        <Divider w="60%" my="xs" opacity={0.6} />

        {/* Tools in collapsed state */}
        <Stack gap={6} align="center" my={2}>
          <Tooltip label={snapshotInfo.tooltip ? `${snapshotInfo.tooltip} · Snapshot` : 'Snapshot'} position="right" withArrow offset={14}>
            <ActionIcon variant="light" color="teal" size="md" radius="md" onClick={onOpenUpdate} aria-label="Snapshot">
              <IconCamera size={17} />
            </ActionIcon>
          </Tooltip>

          {renderDiagnosticsPopover(
            <Tooltip label={diagnosticsCount > 0 ? `${diagnosticsCount} Warnings` : 'Alerts'} position="right" withArrow offset={14}>
              <Box style={{ position: 'relative', display: 'inline-flex' }}>
                <ActionIcon variant="subtle" color={diagnosticsCount > 0 ? 'orange' : 'gray'} size="md" radius="md" aria-label="Diagnostics and alerts">
                  {diagnosticsCount > 0 ? <IconBellRinging size={17} stroke={1.8} /> : <IconBell size={17} stroke={1.8} />}
                </ActionIcon>
                <NotificationBadge count={diagnosticsCount} offsetBg="light-dark(#f8fafc, #11141a)" />
              </Box>
            </Tooltip>
          )}
        </Stack>

        {/* Nav items vertical stack */}
        <Stack gap={6} align="center" style={{ flex: 1, width: '100%', overflowY: 'auto' }} py="xs">
          {navItems.map(item => {
            const isActive = activeTab === item.key;
            return (
              <Tooltip key={item.key} label={item.status ?? item.label} position="right" withArrow offset={14}>
                <button
                  type="button"
                  className={`sidebar-nav-item-collapsed ${isActive ? 'active' : ''}`}
                  onClick={(e) => handleLinkClick(e, item.href, onNavigate)}
                  aria-label={item.label}
                  aria-description={item.status}
                >
                  {item.icon}
                </button>
              </Tooltip>
            );
          })}
          <Menu position="right-start" shadow="md" withinPortal>
            <Menu.Target>
              <button type="button" className={`sidebar-nav-item-collapsed ${toolActive ? 'active' : ''}`} aria-label="Tools" title="Tools">
                <IconTools size={18} />
              </button>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Label>Tools</Menu.Label>
              {tools.map(({ key, label, icon: Icon }) => (
                <Menu.Item component="a" key={key} href={`/${key}`} leftSection={<Icon size={16} />}
                  aria-current={activeTab === key ? 'page' : undefined}
                  onClick={e => handleLinkClick(e, `/${key}`, onNavigate)}>{label}</Menu.Item>
              ))}
            </Menu.Dropdown>
          </Menu>
        </Stack>

        <Divider w="60%" my="xs" opacity={0.6} />

        {/* Collapsed Bottom actions: Search, Avatar */}
        <Stack gap="xs" align="center" w="100%">
          <Tooltip label="Resources" position="right" withArrow offset={14}>
            <ActionIcon variant="subtle" color="gray" size="lg" radius="md" onClick={onOpenResources} aria-label="Resources">
              <IconBook size={18} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label="Search (⌘K)" position="right" withArrow offset={14}>
            <ActionIcon variant="subtle" color="gray" size="lg" radius="md" onClick={onOpenSearch} aria-label="Search">
              <IconSearch size={18} />
            </ActionIcon>
          </Tooltip>

          {renderUserMenu(
            <Tooltip label={userName} position="right" withArrow offset={14}>
              <UnstyledButton aria-label={`Open ${userName} menu`} style={{ display: 'flex', justifyContent: 'center', marginTop: 4 }}>
                {currentUser?.picture ? (
                  <Avatar src={currentUser.picture} size={32} radius="xl" />
                ) : (
                  <Avatar color="teal" radius="xl" size={32}>
                    <IconUser size={16} />
                  </Avatar>
                )}
              </UnstyledButton>
            </Tooltip>
          )}
        </Stack>
      </aside>
    );
  }

  // Expanded Sidebar
  return (
    <aside className={`app-sidebar expanded${mobile ? ' mobile' : ''}`}>
      {/* Top row: Brand logo and collapse button */}
      {!mobile && <Group justify="space-between" align="center" mb="lg" px={4}>
        <Box
          component="a"
          href="/overview"
          onClick={(e) => handleLinkClick(e, '/overview', onNavigate)}
          style={{ textDecoration: 'none', color: 'inherit', cursor: 'pointer' }}
        >
          {squirrelBrandLogo}
        </Box>
        <Tooltip label="Collapse sidebar (⌘B)" position="bottom" withArrow>
          <ActionIcon variant="subtle" color="gray" size="sm" radius="md" onClick={onToggleCollapse} aria-label="Collapse sidebar">
            <IconLayoutSidebarLeftCollapse size={18} />
          </ActionIcon>
        </Tooltip>
      </Group>}

      {/* Portfolio / Workspace card */}
      <Box mb="md" px={4}>
        <Group justify="space-between" align="center" mb={6}>
          <Text size="10px" fw={700} c="dimmed" tt="uppercase" style={{ letterSpacing: '0.08em' }}>
            Portfolio
          </Text>
          <Group gap={4}>
            {renderDiagnosticsPopover(
              <Box style={{ position: 'relative', display: 'inline-flex' }}>
                <ActionIcon
                  variant="subtle"
                  color={diagnosticsCount > 0 ? 'orange' : 'gray'}
                  size="md"
                  radius="md"
                  title="Diagnostics & Alerts"
                  aria-label="Diagnostics and alerts"
                >
                  {diagnosticsCount > 0 ? <IconBellRinging size={17} stroke={1.8} /> : <IconBell size={17} stroke={1.8} />}
                </ActionIcon>
                <NotificationBadge count={diagnosticsCount} offsetBg="light-dark(#ffffff, #161b22)" />
              </Box>
            )}
            <ActionIcon
              variant="subtle"
              color="gray"
              size="md"
              radius="md"
              title="Settings"
              aria-label="Settings"
              onClick={() => onNavigate('settings')}
            >
              <IconSettings size={17} stroke={1.8} />
            </ActionIcon>
          </Group>
        </Group>

        <Group
          justify="space-between"
          align="center"
          wrap="nowrap"
          p="xs"
          style={{
            background: 'light-dark(#ffffff, #161b22)',
            border: '1px solid light-dark(rgba(0, 0, 0, 0.06), #21262d)',
            borderRadius: 8,
            boxShadow: '0 1px 2px rgba(0, 0, 0, 0.03)',
          }}
        >
          <Tooltip label={snapshotInfo.tooltip} position="top" withArrow>
            <Box style={{ display: 'flex', alignItems: 'center', gap: 7, flex: 1, minWidth: 0, cursor: 'default' }}>
              <Box
                w={7}
                h={7}
                style={{
                  borderRadius: '50%',
                  background: 'var(--mantine-color-teal-6)',
                  boxShadow: '0 0 0 2px color-mix(in srgb, var(--mantine-color-teal-6) 25%, transparent)',
                  flexShrink: 0,
                }}
              />
              <Text size="xs" c="dimmed" fw={600} truncate style={{ lineHeight: 1 }}>
                {snapshotInfo.label}
              </Text>
            </Box>
          </Tooltip>
          <Button
            size="compact-xs"
            variant="light"
            color="teal"
            leftSection={<IconCamera size={13} />}
            onClick={onOpenUpdate}
            radius="md"
          >
            Snapshot
          </Button>
        </Group>

        {/* Continuous ETF refresh widget */}
        <Group
          justify="space-between"
          align="center"
          wrap="nowrap"
          mt={6}
          px="xs"
          py={6}
          style={{
            background: 'light-dark(#f8f9fa, #0d1117)',
            border: '1px solid light-dark(rgba(0,0,0,0.05), #21262d)',
            borderRadius: 8,
          }}
        >
          <Tooltip
            label={
              refreshTick?.enabled
                ? `${refreshTick.refreshedToday ?? 0} refreshed today${refreshTick.ticker ? ` · last: ${refreshTick.ticker}` : ''}`
                : refreshTick ? 'Auto-refresh paused' : 'Connecting to ETF refresh'
            }
            position="top"
            withArrow
          >
            <Box style={{ display: 'flex', alignItems: 'center', gap: 7, flex: 1, minWidth: 0, cursor: 'default' }}>
              <Box
                w={7}
                h={7}
                style={{
                  borderRadius: '50%',
                  flexShrink: 0,
                  background: refreshTick?.hasError
                    ? 'var(--mantine-color-red-5)'
                    : refreshTick?.enabled
                      ? 'var(--mantine-color-green-5)'
                      : 'var(--mantine-color-gray-5)',
                  boxShadow: refreshTick?.hasError
                    ? '0 0 0 2px color-mix(in srgb, var(--mantine-color-red-5) 30%, transparent)'
                    : refreshTick?.enabled
                      ? '0 0 0 2px color-mix(in srgb, var(--mantine-color-green-5) 30%, transparent)'
                      : 'none',
                  animation: refreshTick?.enabled && refreshTick.phase === 'refreshing' ? 'pulse 1.4s ease-in-out infinite' : 'none',
                }}
              />
              <Box style={{ minWidth: 0 }}>
                <Text size="10px" fw={700} c="dimmed" tt="uppercase" style={{ letterSpacing: '0.06em', lineHeight: 1 }}>
                  ETF Refresh
                </Text>
                {refreshTick?.enabled && (
                  <Text size="10px" c="dimmed" truncate style={{ lineHeight: 1.4 }}>
                    {`${refreshTick.refreshedToday ?? 0} today`}
                    {refreshTick.ticker ? ` · ${refreshTick.ticker}` : ''}
                  </Text>
                )}
              </Box>
            </Box>
          </Tooltip>
          <ActionIcon
            size="sm"
            variant={refreshTick?.enabled ? 'light' : 'subtle'}
            color={refreshTick?.enabled ? 'green' : 'gray'}
            radius="md"
            loading={!refreshTick}
            title={!refreshTick ? 'Connecting to ETF refresh' : refreshTick.enabled ? 'Disable auto-refresh' : 'Enable auto-refresh'}
            onClick={onToggleRefresh}
          >
            <IconActivity size={13} />
          </ActionIcon>
        </Group>
      </Box>

      {/* Nav items section */}
      <Box style={{ flex: 1, overflowY: 'auto' }} pr={2}>
        <Text size="10px" fw={700} c="dimmed" tt="uppercase" style={{ letterSpacing: '0.08em' }} px={8} mb={6}>
          Navigation
        </Text>
        <Stack gap={3}>
          {navItems.map(item => {
            const isActive = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                title={item.status}
                aria-description={item.status}
                className={`sidebar-nav-item ${isActive ? 'active' : ''}`}
                onClick={(e) => handleLinkClick(e, item.href, onNavigate)}
              >
                <Box style={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>
                  {item.icon}
                </Box>
                <Text size="xs" style={{ flex: 1, textAlign: 'left', fontWeight: isActive ? 650 : 500 }} truncate>
                  {item.label}
                </Text>
                {item.badge && (
                  <Badge
                    size="xs"
                    variant={isActive ? 'filled' : 'light'}
                    color={isActive ? 'white' : item.badgeColor ?? 'gray'}
                    styles={{
                      root: isActive ? { color: 'var(--mantine-color-teal-9)', background: 'rgba(255,255,255,0.92)' } : undefined,
                    }}
                  >
                    {item.badge}
                  </Badge>
                )}
              </button>
            );
          })}
          <button type="button" className="sidebar-nav-item" aria-expanded={toolsOpen} onClick={() => setToolsOpen(open => !open)}>
            <IconTools size={18} />
            <Text size="xs" fw={500} style={{ flex: 1, textAlign: 'left' }}>Tools</Text>
            <IconChevronRight size={14} style={{ transform: toolsOpen ? 'rotate(90deg)' : undefined }} />
          </button>
          {toolsOpen && <Stack gap={2} pl="md">
            {tools.map(({ key, label, icon: Icon }) => (
              <a key={key} className={`sidebar-nav-item ${activeTab === key ? 'active' : ''}`}
                href={`/${key}`} onClick={e => handleLinkClick(e, `/${key}`, onNavigate)}
                aria-current={activeTab === key ? 'page' : undefined}>
                <Icon size={16} />
                <Text size="xs" fw={500}>{label}</Text>
              </a>
            ))}
          </Stack>}
        </Stack>
      </Box>

      <Divider my="xs" opacity={0.5} />

      {/* Bottom section: Quick Search, User card, version */}
      <Stack gap="xs" px={2} pt={4}>

        <button type="button" className="sidebar-nav-item" onClick={onOpenResources}>
          <IconBook size={18} />
          <Text size="xs" fw={500}>Resources</Text>
        </button>
        <button type="button" className="sidebar-search-btn" onClick={onOpenSearch}>
          <IconSearch size={14} style={{ opacity: 0.7 }} />
          <span style={{ flex: 1, textAlign: 'left', fontSize: 12 }}>Search or jump to...</span>
          <Kbd size="xs">⌘K</Kbd>
        </button>

        {renderUserMenu(
          <UnstyledButton className="sidebar-user-card" aria-label={`Open ${userName} menu`}>
            {currentUser?.picture ? (
              <Avatar src={currentUser.picture} size={30} radius="xl" />
            ) : (
              <Avatar color="teal" radius="xl" size={30}>
                <IconUser size={15} />
              </Avatar>
            )}
            <div style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
              <Text size="xs" fw={650} truncate lh={1.2}>
                {userName}
              </Text>
              <Text size="11px" c="dimmed" truncate lh={1.2}>
                {userSubtitle}
              </Text>
            </div>
            <IconChevronRight size={14} style={{ opacity: 0.5 }} />
          </UnstyledButton>
        )}

        <Text size="10px" c="dimmed" ta="center" style={{ letterSpacing: '0.02em' }}>
          squirrel · stash, track & grow
        </Text>
      </Stack>
    </aside>
  );
}
