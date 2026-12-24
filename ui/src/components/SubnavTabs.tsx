import React from 'react';
import { Box, Group, Text, Badge, UnstyledButton } from '@mantine/core';

export type SubnavTabItem<T extends string = string> = {
  value: T;
  label: string;
  icon?: React.ReactNode;
  badge?: string | number;
  badgeColor?: string;
};

export type SubnavTabsProps<T extends string = string> = {
  value: T;
  onChange: (value: T) => void;
  tabs: SubnavTabItem<T>[];
  rightSection?: React.ReactNode;
  size?: 'sm' | 'md';
};

export function SubnavTabs<T extends string = string>({
  value,
  onChange,
  tabs,
  rightSection,
  size = 'md',
}: SubnavTabsProps<T>) {
  return (
    <Group justify="space-between" align="center" wrap="wrap" gap="sm" mb="md">
      <Box
        className="subnav-tabs-container"
        role="tablist"
      >
        {tabs.map((tab) => {
          const isActive = tab.value === value;
          return (
            <UnstyledButton
              key={tab.value}
              role="tab"
              aria-selected={isActive}
              onClick={() => onChange(tab.value)}
              px={size === 'sm' ? 10 : 14}
              py={size === 'sm' ? 5 : 7}
              tabIndex={isActive ? 0 : -1}
              onKeyDown={event => {
                const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
                if (!keys.includes(event.key)) return;
                event.preventDefault();
                const index = tabs.indexOf(tab);
                const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
                  : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
                event.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
                onChange(tabs[next].value);
              }}
            >
              {tab.icon}
              <Text size={size === 'sm' ? 'xs' : 'sm'} fw="inherit" c="inherit">
                {tab.label}
              </Text>
              {tab.badge !== undefined && (
                <Badge
                  size="xs"
                  variant={isActive ? 'filled' : 'light'}
                  color={tab.badgeColor ?? (isActive ? 'teal' : 'gray')}
                  style={{ pointerEvents: 'none', height: 18, padding: '0 6px' }}
                >
                  {tab.badge}
                </Badge>
              )}
            </UnstyledButton>
          );
        })}
      </Box>

      {rightSection && <Box>{rightSection}</Box>}
    </Group>
  );
}
