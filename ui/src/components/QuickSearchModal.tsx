import { useContext, useState, useEffect, useMemo, useRef } from 'react';
import {
  Badge,
  Box,
  Group,
  Kbd,
  Modal,
  Paper,
  ScrollArea,
  Stack,
  Text,
  TextInput,
  UnstyledButton,
} from '@mantine/core';
import {
  IconBook,
  IconSearch,
  IconChartPie,
  IconColumns,
  IconEdit,
  IconBuildingBank,
  IconBriefcase,
  IconRobot,
  IconFileCertificate,
  IconSettings,
  IconEyeOff,
  IconEye,
  IconArrowRight,
  IconSparkles,
  IconRadar2,
  IconSun,
  IconMoon,
  IconPalette,
} from '@tabler/icons-react';
import { OpenResource } from './resources/Resources';
import { findTopics } from './resources/GuideContent';
import { visibleTools } from './tools';
import type { Account, Holding, Instrument, BtpBond } from '../api';
import type { ReviewScope } from '../views/investments/review/review';
import { portfolioIndex, searchPortfolio, type PortfolioCommand } from './search/portfolio';
import type { ThemeAccent, ThemeScheme } from '../utils/userTheme';
import { copyToClipboard } from '../utils/copyToClipboard';

export type QuickSearchCategory = 'Navigation' | 'Quick Actions' | 'Theme & Appearance' | 'BTP Bonds' | 'Resources' | PortfolioCommand['category'];

export type QuickSearchAction = {
  id: string;
  category: QuickSearchCategory;
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  badge?: string;
  badgeColor?: string;
  keywords?: string[];
  href?: string;
  onSelect: () => void;
};

const MAX_BTP_RESULTS = 4;
const MAX_TOTAL_RESULTS = 24;

interface IndexedBtp {
  isin: string;
  name: string;
  tier_rank: string;
  price: number;
  ytm_net: number;
  expiry_date: string;
  searchKey: string;
}

export function QuickSearchModal({
  opened,
  onClose,
  onSwitchTab,
  onToggleHideBalances,
  onUpdateCash,
  onUpdateValues,
  onOpenAccount,
  onCompare,
  accounts,
  holdings,
  hideBalances,
  instruments = [],
  enableBtp,
  btps = [],
  scheme = 'dark',
  accent = 'amber',
  onApplyTheme,
  onOpenDetail,
}: {
  opened: boolean;
  onClose: () => void;
  onSwitchTab: (tab: string) => void;
  onToggleHideBalances: () => void;
  onUpdateCash: () => void;
  onUpdateValues: (scope: ReviewScope) => void;
  onOpenAccount: (id: number) => void;
  onCompare: (isin: string) => void;
  accounts: Account[];
  holdings: Holding[];
  hideBalances: boolean;
  instruments?: Instrument[];
  enableBtp: boolean;
  btps?: BtpBond[];
  scheme?: ThemeScheme;
  accent?: ThemeAccent;
  onApplyTheme?: (scheme: ThemeScheme, accent: ThemeAccent) => void;
  onOpenDetail: (isin: string) => void;
}) {
  const openResource = useContext(OpenResource);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const selectedRef = useRef<HTMLElement | null>(null);

  // Reset query and focus input smoothly when modal opens
  useEffect(() => {
    if (opened) {
      setQuery('');
      setSelectedIndex(0);
      requestAnimationFrame(() => {
        setTimeout(() => inputRef.current?.focus(), 30);
      });
    }
  }, [opened]);

  const portfolio = useMemo(() => portfolioIndex(accounts, holdings, instruments), [accounts, holdings, instruments]);

  // Fast pre-computed index of BTPs
  const indexedBtps = useMemo<IndexedBtp[]>(() => {
    return btps.map(b => ({
      isin: b.isin,
      name: b.name,
      tier_rank: b.tier_rank,
      price: b.price,
      ytm_net: b.ytm_net,
      expiry_date: b.expiry_date,
      searchKey: `${b.name} ${b.isin} ${b.tier_rank} btp bond sovereign`.toLowerCase(),
    }));
  }, [btps]);

  // Core Command Palette Actions (Navigation, Tools, Theme)
  const coreActions = useMemo<QuickSearchAction[]>(() => {
    const actions: QuickSearchAction[] = [];

    // 1. Navigation Actions
    actions.push(
      {
        id: 'nav-overview',
        category: 'Navigation',
        title: 'Overview Dashboard',
        subtitle: 'Net worth trend, KPIs, and asset allocation breakdown',
        icon: <IconChartPie size={18} color="var(--mantine-color-teal-6)" />,
        keywords: ['overview', 'dashboard', 'summary', 'net worth', 'allocation'],
        href: '/overview',
        onSelect: () => {
          onSwitchTab('overview');
          onClose();
        },
      },
      {
        id: 'nav-accounts',
        category: 'Navigation',
        title: 'Accounts & Liquidity',
        subtitle: 'Bank accounts, cash balances, and liquidity tiers',
        icon: <IconBuildingBank size={18} color="var(--mantine-color-blue-6)" />,
        keywords: ['accounts', 'cash', 'bank', 'liquidity', 'balances'],
        href: '/accounts',
        onSelect: () => {
          onSwitchTab('accounts');
          onClose();
        },
      },
      {
        id: 'nav-investments',
        category: 'Navigation',
        title: 'Investments',
        subtitle: 'Holdings, returns and monthly PAC allocations',
        icon: <IconBriefcase size={18} color="var(--mantine-color-teal-6)" />,
        keywords: ['investments', 'holdings', 'stocks', 'etf', 'portfolio', 'allocation strategy', 'allocation', 'strategy', 'pac', 'dca', 'monthly', 'recurring', 'savings plan'],
        href: '/investments',
        onSelect: () => {
          onSwitchTab('investments');
          onClose();
        },
      },
      {
        id: 'nav-analysis',
        category: 'Navigation',
        title: 'Portfolio Analysis',
        subtitle: 'Exposure, overlap and Geo & FX Radar',
        icon: <IconRadar2 size={18} />,
        keywords: ['investments', 'overlap', 'radar', 'sectors', 'geo', 'fx', 'currency', 'geography', 'exposure', 'usd', 'eur'],
        href: '/investments/analysis',
        onSelect: () => { onSwitchTab('investments/analysis'); onClose(); },
      },
      ...[
        { key: 'performance', title: 'Investment performance', subtitle: 'Activity, cash flows and returns', keywords: ['benchmark', 'dividends', 'fees', 'history'] },
        { key: 'targets', title: 'Allocation targets', subtitle: 'Compare weights and preview contributions', keywords: ['PAC', 'drift', 'rebalance', 'plan'] },
      ].map(({ key, title, subtitle, keywords }): QuickSearchAction => ({
        id: 'nav-' + key, category: 'Navigation', title, subtitle, keywords,
        icon: <IconBriefcase size={18} />, href: '/investments/' + key,
        onSelect: () => { onSwitchTab('investments/' + key); onClose(); },
      })),
      ...visibleTools(enableBtp).map(({key, label, icon: Icon, description, keywords}): QuickSearchAction => ({
        id: `nav-${key}`,
        category: 'Navigation',
        title: label,
        subtitle: description,
        icon: <Icon size={18} color="var(--mantine-color-indigo-6)" />,
        keywords: ['tools', ...keywords],
        href: `/${key}`,
        onSelect: () => { onSwitchTab(key); onClose(); },
      })),
      {
        id: 'nav-instruments',
        category: 'Navigation',
        title: 'Instruments Catalog',
        subtitle: 'Search and compare ETFs, Stocks, Bonds, and Funds',
        icon: <IconSearch size={18} color="var(--mantine-color-cyan-6)" />,
        keywords: ['instruments', 'catalog', 'etfs', 'bonds', 'stocks', 'search'],
        href: '/instruments',
        onSelect: () => {
          onSwitchTab('instruments');
          onClose();
        },
      },
      {
        id: 'nav-resources', category: 'Navigation', title: 'Resources', subtitle: 'Search the investing guide',
        keywords: ['help', 'definitions', 'glossary'], icon: <IconBook size={18} />,
        onSelect: () => { onClose(); openResource('index'); },
      },
      {
        id: 'nav-agent',
        category: 'Navigation',
        title: 'Agent',
        subtitle: 'Interactive portfolio intelligence, allocation audits & advice',
        icon: <IconRobot size={18} color="var(--mantine-color-indigo-6)" />,
        keywords: ['portfolio advisor', 'strategist', 'ai consultant', 'intelligence', 'advice'],
        href: '/agent',
        onSelect: () => {
          onSwitchTab('agent');
          onClose();
        },
      },
      {
        id: 'nav-settings',
        category: 'Navigation',
        title: 'Settings & Preferences',
        subtitle: 'Configure currency, target allocations, and profile',
        icon: <IconSettings size={18} color="var(--mantine-color-gray-6)" />,
        keywords: ['settings', 'preferences', 'profile', 'configuration', 'admin'],
        href: '/settings',
        onSelect: () => {
          onSwitchTab('settings');
          onClose();
        },
      }
    );

    // 2. Quick Actions
    actions.push(
      {
        id: 'action-update',
        category: 'Quick Actions',
        title: 'Update cash',
        subtitle: 'Check balances across all active accounts',
        icon: <IconBuildingBank size={18} color="var(--mantine-color-teal-6)" />,
        keywords: ['cash', 'update', 'balance', 'accounts'],
        onSelect: () => {
          onClose();
          onUpdateCash();
        },
      },
      {
        id: 'action-hide-balances',
        category: 'Quick Actions',
        title: hideBalances ? 'Show Balances' : 'Hide Balances (Privacy Mode)',
        subtitle: hideBalances ? 'Unmask monetary values across dashboards' : 'Mask monetary values with asterisks',
        icon: hideBalances ? <IconEye size={18} color="var(--mantine-color-teal-6)" /> : <IconEyeOff size={18} color="var(--mantine-color-orange-6)" />,
        keywords: ['privacy', 'hide', 'show', 'mask', 'balances', 'stealth'],
        onSelect: () => {
          onToggleHideBalances();
          onClose();
        },
      }
    );

    // 3. Theme & Appearance Actions
    if (onApplyTheme) {
      actions.push(
        {
          id: 'action-theme-dark',
          category: 'Theme & Appearance',
          title: 'Switch to Dark Theme',
          subtitle: scheme === 'dark' ? 'Currently active' : 'Dark slate color theme',
          icon: <IconMoon size={18} color="var(--mantine-color-indigo-4)" />,
          keywords: ['theme', 'dark', 'night', 'mode', 'appearance', 'black', 'dark mode', 'color scheme'],
          badge: scheme === 'dark' ? 'ACTIVE' : undefined,
          badgeColor: 'teal',
          onSelect: () => {
            onApplyTheme('dark', accent);
            onClose();
          },
        },
        {
          id: 'action-theme-light',
          category: 'Theme & Appearance',
          title: 'Switch to Light Theme',
          subtitle: scheme === 'light' ? 'Currently active' : 'Crisp daylight clean theme',
          icon: <IconSun size={18} color="var(--mantine-color-yellow-6)" />,
          keywords: ['theme', 'light', 'day', 'mode', 'appearance', 'white', 'light mode', 'color scheme'],
          badge: scheme === 'light' ? 'ACTIVE' : undefined,
          badgeColor: 'teal',
          onSelect: () => {
            onApplyTheme('light', accent);
            onClose();
          },
        },
        {
          id: 'action-theme-toggle',
          category: 'Theme & Appearance',
          title: 'Toggle Theme (Light / Dark)',
          subtitle: `Toggle from ${scheme} to ${scheme === 'dark' ? 'light' : 'dark'}`,
          icon: scheme === 'dark' ? <IconSun size={18} color="var(--mantine-color-yellow-6)" /> : <IconMoon size={18} color="var(--mantine-color-indigo-4)" />,
          keywords: ['theme', 'toggle theme', 'switch theme', 'invert mode'],
          onSelect: () => {
            onApplyTheme(scheme === 'dark' ? 'light' : 'dark', accent);
            onClose();
          },
        },
        {
          id: 'action-accent-amber',
          category: 'Theme & Appearance',
          title: 'Set Accent: Orange / Amber',
          subtitle: 'Warm energetic orange highlight color',
          icon: <IconPalette size={18} color="#f97316" />,
          keywords: ['accent', 'orange', 'amber', 'color', 'theme'],
          badge: accent === 'amber' ? 'ACTIVE' : undefined,
          badgeColor: 'orange',
          onSelect: () => {
            onApplyTheme(scheme, 'amber');
            onClose();
          },
        },
        {
          id: 'action-accent-teal',
          category: 'Theme & Appearance',
          title: 'Set Accent: Teal / Mint',
          subtitle: 'Clean financial emerald teal highlight color',
          icon: <IconPalette size={18} color="#12b886" />,
          keywords: ['accent', 'teal', 'mint', 'emerald', 'green', 'color', 'theme'],
          badge: accent === 'teal' ? 'ACTIVE' : undefined,
          badgeColor: 'teal',
          onSelect: () => {
            onApplyTheme(scheme, 'teal');
            onClose();
          },
        },
        {
          id: 'action-accent-ocean',
          category: 'Theme & Appearance',
          title: 'Set Accent: Ocean Blue',
          subtitle: 'Deep modern ocean blue highlight color',
          icon: <IconPalette size={18} color="#228be6" />,
          keywords: ['accent', 'ocean', 'blue', 'color', 'theme'],
          badge: accent === 'ocean' ? 'ACTIVE' : undefined,
          badgeColor: 'blue',
          onSelect: () => {
            onApplyTheme(scheme, 'ocean');
            onClose();
          },
        },
        {
          id: 'action-accent-violet',
          category: 'Theme & Appearance',
          title: 'Set Accent: Royal Violet',
          subtitle: 'Sophisticated purple violet highlight color',
          icon: <IconPalette size={18} color="#7950f2" />,
          keywords: ['accent', 'violet', 'purple', 'color', 'theme'],
          badge: accent === 'violet' ? 'ACTIVE' : undefined,
          badgeColor: 'violet',
          onSelect: () => {
            onApplyTheme(scheme, 'violet');
            onClose();
          },
        }
      );
    }

    return actions;
  }, [enableBtp, scheme, accent, hideBalances, onSwitchTab, onClose, onUpdateCash, onToggleHideBalances, onApplyTheme, openResource]);

  // High-performance search filter:
  // When query is empty: show core actions (Navigation, Quick Actions, Theme) with ZERO instrument overhead.
  // When query is entered: search indexed instruments and BTPs with early break to keep list tiny and ultra responsive.
  const filteredActions = useMemo<QuickSearchAction[]>(() => {
    const q = query.trim().toLowerCase();

    // Default state: show top actions immediately with 0 delay
    if (!q) {
      return coreActions;
    }

    const results: QuickSearchAction[] = [];

    // 1. Search Core Actions (Navigation, Quick Actions, Theme)
    for (const a of coreActions) {
      const matchTitle = a.title.toLowerCase().includes(q);
      const matchSubtitle = a.subtitle ? a.subtitle.toLowerCase().includes(q) : false;
      const matchCategory = a.category.toLowerCase().includes(q);
      const matchKeywords = a.keywords ? a.keywords.some(k => k.toLowerCase().includes(q)) : false;

      if (matchTitle || matchSubtitle || matchCategory || matchKeywords) {
        results.push(a);
      }
    }

    for (const item of searchPortfolio(portfolio, q)) {
      const { id, category, title, subtitle, kind } = item;
      const Icon = { account: IconBuildingBank, update: IconEdit, detail: IconSearch, compare: IconColumns }[kind];
      results.push({
        id, category, title, subtitle,
        icon: <Icon size={18} color="var(--mantine-color-teal-6)" />,
        href: item.kind === 'account' ? '/investments?accounts=' + item.accountId
          : item.kind === 'detail' ? '/instruments/' + item.isin : undefined,
        onSelect: () => {
          onClose();
          switch (item.kind) {
            case 'account': onOpenAccount(item.accountId); break;
            case 'update': onUpdateValues(item.scope); break;
            case 'detail': onOpenDetail(item.isin); break;
            case 'compare': onCompare(item.isin); break;
          }
        },
      });
    }

    for (const topic of findTopics(q)) {
      results.push({
        id: 'resource-' + topic.id, category: 'Resources', title: topic.title, subtitle: topic.group,
        icon: <IconBook size={18} />,
        onSelect: () => { onClose(); openResource(topic.id); },
      });
    }

    // 3. Search BTPs with early termination (capped at MAX_BTP_RESULTS)
    let btpCount = 0;
    for (const btp of indexedBtps) {
      if (btp.searchKey.includes(q)) {
        results.push({
          id: `btp-${btp.isin}`,
          category: 'BTP Bonds',
          title: btp.name,
          subtitle: `Price: €${btp.price.toFixed(2)} · Net YTM: ${btp.ytm_net.toFixed(2)}% · Expiry: ${btp.expiry_date}`,
          icon: <IconFileCertificate size={18} color="var(--mantine-color-blue-6)" />,
          badge: `Tier ${btp.tier_rank}`,
          badgeColor: btp.tier_rank === 'S' ? 'violet' : btp.tier_rank === 'A' ? 'teal' : 'blue',
          href: '/btp',
          onSelect: () => {
            onSwitchTab('btp');
            copyToClipboard(btp.isin, 'BTP ISIN');
            onClose();
          },
        });
        btpCount++;
        if (btpCount >= MAX_BTP_RESULTS) break;
      }
    }

    return results.slice(0, MAX_TOTAL_RESULTS);
  }, [coreActions, query, portfolio, indexedBtps, onSwitchTab, onClose, onOpenDetail, onUpdateValues, onOpenAccount, onCompare, openResource]);

  useEffect(() => {
    selectedRef.current?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex, query]);

  // Handle Keyboard Arrow Navigation & Enter
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex(prev => (prev + 1) % (filteredActions.length || 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex(prev => (prev - 1 + filteredActions.length) % (filteredActions.length || 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filteredActions[selectedIndex]) {
        filteredActions[selectedIndex].onSelect();
      }
    }
  };

  // Group filtered actions by category for crisp headings
  const groupedActions = useMemo(() => {
    const groups: { category: string; items: { action: QuickSearchAction; globalIndex: number }[] }[] = [];
    let currentIndex = 0;

    const catMap = new Map<string, { action: QuickSearchAction; globalIndex: number }[]>();
    for (const action of filteredActions) {
      const list = catMap.get(action.category) ?? [];
      list.push({ action, globalIndex: currentIndex++ });
      catMap.set(action.category, list);
    }

    for (const [category, items] of catMap.entries()) {
      groups.push({ category, items });
    }
    return groups;
  }, [filteredActions]);

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      withCloseButton={false}
      size="lg"
      padding={0}
      radius="lg"
      className="quick-search-modal"
      transitionProps={{
        transition: 'pop',
        duration: 160,
        timingFunction: 'cubic-bezier(0.16, 1, 0.3, 1)',
      }}
      overlayProps={{
        backgroundOpacity: 0.45,
        blur: 4,
      }}
      styles={{
        content: {
          overflow: 'hidden',
          background: 'light-dark(#ffffff, #161b22)',
          border: '1px solid light-dark(rgba(0, 0, 0, 0.1), rgba(255, 255, 255, 0.1))',
          boxShadow: '0 24px 48px -12px rgba(0, 0, 0, 0.35)',
        },
      }}
    >
      <Box p="md" style={{ borderBottom: '1px solid light-dark(rgba(0, 0, 0, 0.08), rgba(255, 255, 255, 0.08))' }}>
        <TextInput
          ref={inputRef}
          leftSection={<IconSearch size={20} color="var(--mantine-color-teal-6)" />}
          placeholder="Search actions, accounts, holdings or resources…"
          aria-label="Search actions, accounts, holdings, instruments and resources"
          variant="unstyled"
          size="md"
          value={query}
          onChange={e => {
            setQuery(e.currentTarget.value);
            setSelectedIndex(0);
          }}
          onKeyDown={handleKeyDown}
        />
      </Box>

      <ScrollArea.Autosize mah={400} offsetScrollbars p="xs">
        {filteredActions.length === 0 ? (
          <Stack align="center" py="xl" gap="xs">
            <IconSparkles size={32} color="var(--mantine-color-dimmed)" />
            <Text fw={650} size="sm">
              No matching results found
            </Text>
            <Text size="xs" c="dimmed">
              Try an account, a ticker, or “compare” followed by an ISIN.
            </Text>
          </Stack>
        ) : (
          <Stack gap="xs">
            {groupedActions.map(group => (
              <Box key={group.category}>
                <Text
                  size="11px"
                  fw={750}
                  c="dimmed"
                  px="xs"
                  py={4}
                  style={{ letterSpacing: '0.06em', textTransform: 'uppercase' }}
                >
                  {group.category}
                </Text>
                <Stack gap={2}>
                  {group.items.map(({ action, globalIndex }) => {
                    const isSelected = globalIndex === selectedIndex;
                    return (
                      <UnstyledButton
                        key={action.id}
                        ref={isSelected ? (element: HTMLElement | null) => { selectedRef.current = element; } : undefined}
                        component={action.href ? 'a' : 'button'}
                        href={action.href}
                        onClick={(e: React.MouseEvent) => {
                          if (action.href && (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0)) {
                            onClose();
                            return;
                          }
                          if (action.href) {
                            e.preventDefault();
                          }
                          action.onSelect();
                        }}
                        style={{
                          display: 'block',
                          width: '100%',
                          padding: '8px 12px',
                          borderRadius: '8px',
                          background: isSelected
                            ? 'var(--mantine-color-teal-light)'
                            : 'transparent',
                          transition: 'all 80ms ease',
                          textDecoration: 'none',
                          color: 'inherit',
                        }}
                      >
                        <Group justify="space-between" align="center" wrap="nowrap">
                          <Group gap="sm" align="center" style={{ flex: 1, minWidth: 0 }}>
                            <Box style={{ flexShrink: 0 }}>{action.icon}</Box>
                            <Box style={{ flex: 1, minWidth: 0 }}>
                              <Text size="sm" fw={isSelected ? 750 : 600} truncate>
                                {action.title}
                              </Text>
                              {action.subtitle && (
                                <Text size="xs" c="dimmed" truncate>
                                  {action.subtitle}
                                </Text>
                              )}
                            </Box>
                          </Group>

                          <Group gap="xs" style={{ flexShrink: 0 }}>
                            {action.badge && (
                              <Badge size="xs" color={action.badgeColor || 'gray'} variant="light">
                                {action.badge}
                              </Badge>
                            )}
                            {isSelected && (
                              <IconArrowRight size={14} color="var(--mantine-color-teal-6)" />
                            )}
                          </Group>
                        </Group>
                      </UnstyledButton>
                    );
                  })}
                </Stack>
              </Box>
            ))}
          </Stack>
        )}
      </ScrollArea.Autosize>

      {/* Command Palette Footer */}
      <Paper p="xs" radius={0} style={{ background: 'light-dark(#f8fafc, #11141a)', borderTop: '1px solid light-dark(rgba(0, 0, 0, 0.06), rgba(255, 255, 255, 0.06))' }}>
        <Group justify="space-between" align="center">
          <Group gap="md">
            <Group gap={4} align="center">
              <Kbd size="xs">↑</Kbd>
              <Kbd size="xs">↓</Kbd>
              <Text size="xs" c="dimmed">
                Navigate
              </Text>
            </Group>
            <Group gap={4} align="center">
              <Kbd size="xs">↵</Kbd>
              <Text size="xs" c="dimmed">
                Select
              </Text>
            </Group>
            <Group gap={4} align="center">
              <Kbd size="xs">Esc</Kbd>
              <Text size="xs" c="dimmed">
                Close
              </Text>
            </Group>
          </Group>
          <Text size="xs" c="teal" fw={750}>
            Squirrel Palette
          </Text>
        </Group>
      </Paper>
    </Modal>
  );
}
