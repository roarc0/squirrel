import { useState } from 'react';
import { ActionIcon, Anchor, Badge, Box, Card, Group, NativeSelect, Stack, Text, Tooltip, UnstyledButton } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { IconChevronDown, IconChevronRight, IconPencil, IconPlayerPause, IconRefresh, IconTrash } from '@tabler/icons-react';
import { listAccounts, type Account, type ReferenceRate } from '../../api';
import { DataTable, type DataColumn } from '../../components/DataTable';
import { LastCheck } from '../../components/LastCheck';
import { useBackendRows } from '../../hooks/useBackendRows';
import { getHideBalancesState, money, percent } from '../../utils/format';
import { InlineAmount } from '../investments/InlineAmount';
import { saveReview } from '../investments/review/saveReview';
import { AccountDetails } from './AccountDetails';
import { cashReview, projection } from './model';
import './accounts.css';

export function AccountList({ accounts, rates, reload, edit, toggleArchived, remove }: {
  accounts: Account[];
  rates: ReferenceRate[];
  reload: () => Promise<void>;
  edit: (a: Account) => void;
  toggleArchived: (a: Account) => void;
  remove: (a: Account) => void;
}) {
  const [expanded, setExpanded] = useState<number>();
  const mobile = useMediaQuery('(max-width: 64em)', undefined, { getInitialValueInEffect: false });
  const table = useBackendRows(listAccounts, accounts, 'total', 'desc');
  const hidden = getHideBalancesState();
  const identity = (a: Account) => (
    <UnstyledButton aria-expanded={expanded === a.id} aria-label={`${expanded === a.id ? 'Collapse' : 'Expand'} ${a.name}`}
      style={{ minWidth: 0 }} onClick={() => setExpanded(current => current === a.id ? undefined : a.id)}>
      <Group gap={5} wrap="nowrap" align="start">
        {expanded === a.id ? <IconChevronDown size={16} style={{ flexShrink: 0 }} /> : <IconChevronRight size={16} style={{ flexShrink: 0 }} />}
        <Box style={{ minWidth: 0 }}>
          <Group gap={5}>
            <Text fw={700} size="sm">{a.name}</Text>
            {a.preferred && <Badge size="xs" variant="light">Default</Badge>}
            {a.archived && <Badge size="xs" color="gray">Archived</Badge>}
          </Group>
          <Text size="xs" c="dimmed">{[a.currency, a.type, a.institution].filter(Boolean).join(' · ')}</Text>
        </Box>
      </Group>
    </UnstyledButton>
  );
  const actions = (a: Account) => (
    <Group gap={4} wrap="nowrap" justify="end">
      {[
        { label: a.archived ? 'Restore' : 'Archive', icon: a.archived ? IconRefresh : IconPlayerPause, action: toggleArchived },
        { label: 'Edit', icon: IconPencil, action: edit },
        { label: 'Delete', icon: IconTrash, action: remove },
      ].map(({ label, icon: Icon, action }) => (
        <Tooltip key={label} label={label + ' ' + a.name}>
          <ActionIcon size={mobile ? 'lg' : 'sm'} variant="subtle" color={label === 'Delete' ? 'red' : 'gray'}
            aria-label={label + ' ' + a.name} onClick={() => action(a)}><Icon size={15} /></ActionIcon>
        </Tooltip>
      ))}
    </Group>
  );
  const details = (a: Account) => expanded === a.id ? <AccountDetails account={a} rates={rates} /> : null;
  const fields: DataColumn<Account>[] = [
    { key: 'cash', label: 'Cash', sortable: true, render: a => (
      <Stack gap={2} align="end">
        {a.archived || hidden ? <Text fw={650} size="sm">{money(a.balance_minor, a.currency)}</Text> :
          <InlineAmount key={a.currency + a.balance_minor} label={`cash for ${a.name}`} amount={a.balance_minor} unit={a.currency}
            onSave={async amount => { await saveReview(cashReview(a, amount)); await reload(); }} />}
        <LastCheck account={a} />
      </Stack>
    ) },
    { key: 'holdings', label: 'Investments', sortable: true, render: a => (
      <Box>
        <Text size="sm">{money(a.holdings_value_minor, a.currency)}</Text>
        {a.holding_count > 0 && !a.archived && <Anchor size="xs" href={`/investments?accounts=${a.id}`}>
          {a.holding_count} {a.holding_count === 1 ? 'position' : 'positions'}
        </Anchor>}
      </Box>
    ) },
    { key: 'total', label: 'Total assets', sortable: true, render: a => <Text fw={750} size="sm">{money(a.total_assets_minor, a.currency)}</Text> },
    { key: 'net', label: 'Net / month', sortable: true, render: a => {
      const net = projection(a);
      if (!net) return <Text c="dimmed" size="sm">—</Text>;
      return <Box>
        <Text size="sm" fw={650}>{money(net.monthly, a.currency)}</Text>
        {!hidden && net.effectiveBps !== undefined && <Text size="xs" c="dimmed">{percent(net.effectiveBps)} net p.a.</Text>}
      </Box>;
    } },
    { key: 'pac', label: 'PAC / month', sortable: true, render: a => <Text size="sm">{money(a.pac_amount_minor ?? 0, a.currency)}</Text> },
  ];
  return <div className="accounts-list">
    {table.sortError && <Text size="sm" c="red" role="alert">{table.sortError}</Text>}
    {mobile ? <Stack gap="sm">
      <NativeSelect aria-label="Sort accounts" size="xs" value={table.sort + ':' + table.direction}
        data={[{ value: 'name:asc', label: 'Account name · A–Z' },
          ...fields.map(field => ({ value: field.key + ':desc', label: field.label + ' · Highest first' }))]}
        onChange={event => {
          const [key, direction] = event.currentTarget.value.split(':');
          void table.sortRows(key, direction === 'asc' ? 'asc' : 'desc');
        }} />
      {table.rows.map(a => <Card withBorder key={a.id} radius="md" p="sm">
        <Stack gap="xs">
          <Group justify="space-between" gap={4} wrap="nowrap">{identity(a)}{actions(a)}</Group>
          <div className="account-mobile-fields">
            {fields.map(field => <Box key={field.key}>
              <Text c="dimmed" size="xs">{field.label}</Text>
              {field.render(a)}
            </Box>)}
          </div>
          {details(a)}
        </Stack>
      </Card>)}
    </Stack> : <DataTable rows={table.rows} rowKey={a => a.id} minWidth={810} compact stickyHeader
      sort={table.sort} direction={table.direction} onSort={table.sortRows} expandedRow={details}
      columns={[
        { key: 'name', pinned: true, label: 'Account', sortable: true, render: identity, wrap: true, minWidth: 155 },
        ...fields.map(field => ({ ...field, align: 'right' as const })),
        { key: 'actions', align: 'right', render: actions },
      ]} />}
  </div>;
}
