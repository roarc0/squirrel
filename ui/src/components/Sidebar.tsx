import React from 'react';
import { visibleTools } from './tools';
import {
  ActionIcon,
  Avatar,
  Badge,
  Box,
  Divider,
  Group,
  Indicator,
  Kbd,
  Menu,
  Stack,
  Text,
  Tooltip,
  UnstyledButton,
} from '@mantine/core';
import {
  IconActivity,
  IconBook,
  IconBriefcase,
  IconBuildingBank,
  IconChartPie,
  IconChevronRight,
  IconCompass,
  IconEye,
  IconEyeOff,
  IconLayoutSidebarLeftCollapse,
  IconLayoutSidebarLeftExpand,
  IconRobot,
  IconSearch,
  IconSettings,
  IconUser,
  IconTools,
} from '@tabler/icons-react';
import type { AuthUser } from '../auth';
import type { Diagnostic, RefreshTickData } from '../api';
import { handleLinkClick } from '../utils/navigation';
import type { ThemeAccent, ThemeScheme } from '../utils/userTheme';
import { UserMenu, formatUserName } from './sidebar/UserMenu';
import { DiagnosticsBell } from './sidebar/DiagnosticsBell';
import './sidebar/sidebar.css';

export interface SidebarProps {
  collapsed: boolean;
  mobile?: boolean;
  onToggleCollapse: () => void;
  activeTab: string;
  onNavigate: (tab: string) => void;
  onIntent: (tab: string) => void;
  agentStatus: { color: string; label: string };
  diagnostics: Diagnostic[];
  accountsCount: number;
  currentUser: AuthUser | null;
  signedInUsers: AuthUser[];
  hideBalances: boolean;
  onToggleHideBalances: () => void;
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
  refreshTick?: RefreshTickData | null;
  onToggleRefresh?: () => void;
}

export function Sidebar(props: SidebarProps) {
  const {
    collapsed,
    mobile = false,
    onToggleCollapse,
    activeTab,
    onNavigate,
    onIntent,
    agentStatus,
    diagnostics,
    hideBalances,
    onToggleHideBalances,
    accountsCount,
    currentUser,
    onOpenSearch,
    onOpenResources,
    enableBtp,
    squirrelIcon,
    squirrelBrandLogo,
    refreshTick,
    onToggleRefresh,
  } = props;
  const userName = formatUserName(currentUser);
  const userSubtitle = currentUser?.is_admin
    ? 'Admin'
    : currentUser?.email
    ? currentUser.email
    : 'Personal Portfolio';

  const intent = (key:string) => ({
    onPointerEnter: () => onIntent(key),
    onFocus: () => onIntent(key),
  });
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

  const balanceLabel = hideBalances ? 'Show balances' : 'Hide balances';
  const portfolioActions = (
    <>
      <ActionIcon variant="subtle" color="gray" size="md" radius="md" title={balanceLabel}
        aria-label={balanceLabel} onClick={onToggleHideBalances}>
        {hideBalances ? <IconEyeOff size={17} /> : <IconEye size={17} />}
      </ActionIcon>
      <DiagnosticsBell collapsed={collapsed} diagnostics={diagnostics} onNavigate={onNavigate} />
    </>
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
          {portfolioActions}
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
                  {...intent(item.key)}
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
                <Menu.Item component="a" key={key} {...intent(key)} href={`/${key}`} leftSection={<Icon size={16} />}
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

          <UserMenu {...props}>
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
          </UserMenu>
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
            {portfolioActions}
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

        {/* Continuous ETF refresh widget */}
        <Group
          justify="space-between"
          align="center"
          wrap="nowrap"
          mt={6}
          px="xs"
          py={6}
          style={{
            background: 'var(--canvas)',
            border: '1px solid var(--line)',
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
            aria-label={!refreshTick ? 'Connecting to ETF refresh' : refreshTick.enabled ? 'Disable auto-refresh' : 'Enable auto-refresh'}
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
                {...intent(item.key)}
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
                {...intent(key)} href={`/${key}`} onClick={e => handleLinkClick(e, `/${key}`, onNavigate)}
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

        <UserMenu {...props}>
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
        </UserMenu>

        <Text size="10px" c="dimmed" ta="center" style={{ letterSpacing: '0.02em' }}>
          squirrel · stash, track & grow
        </Text>
      </Stack>
    </aside>
  );
}
