import { Badge, Box, Card, Divider, Group, Progress, SimpleGrid, Stack, Text, UnstyledButton } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { IconPencil, IconRefresh, IconTrash } from '@tabler/icons-react';
import { accountClient, updateHolding, type Account, type Holding, type Instrument } from '../../api';
import { ISINBadge, TickerBadge } from '../../components/Chip';
import { DataTable, TableAction, type DataColumn, type SortDirection } from '../../components/DataTable';
import { LastEdit } from '../../components/LastEdit';
import { instrumentLabels, label, money, percent } from '../../utils/format';
import { InlineAmount } from './InlineAmount';
import type { accountPlan } from './pac';

export function AccountHoldings({
  account, plan, positions, rows, instruments, details, sort, direction, onSort,
  refreshing, onRefresh, openDetail, edit, remove, reload,
}: {
  account: Account;
  plan: ReturnType<typeof accountPlan>;
  positions: Holding[];
  rows: Holding[];
  instruments: Map<number, Instrument>;
  details: boolean;
  sort?: string;
  direction?: SortDirection;
  onSort: (key: string, direction: SortDirection) => void;
  refreshing: boolean;
  onRefresh: (isin: string) => void;
  openDetail: (isin: string) => void;
  edit: (h: Holding) => void;
  remove: (h: Holding) => void;
  reload: () => Promise<void>;
}) {
  const mobile = useMediaQuery('(max-width: 48em)');
  const { currency } = account;
  const total = positions.reduce((sum, h) => sum + h.value_minor, 0);
  const setBudget = async (amount: number) => {
    await accountClient.updatePacBudget({ accountId: BigInt(account.id), amountMinor: BigInt(amount) });
    await reload();
  };
  const editor = (h: Holding, field: 'pac_bps' | 'value_minor' | 'invested_minor', title: string) => (
    <InlineAmount label={`${title} for ${h.instrument_name || h.instrument_isin} in ${account.name}`}
      amount={h[field] ?? 0} unit={field === 'pac_bps' ? '%' : currency}
      onSave={async amount => { await updateHolding(h.id, { [field]: amount }); await reload(); }} />
  );

  const instrument = (h: Holding) => {
    const isin = h.instrument_isin || instruments.get(h.instrument_id)?.isin;
    const name = h.instrument_name || isin || `Instrument ${h.instrument_id}`;
    return (
      <Stack gap={3}>
        {isin ? <UnstyledButton fw={650} fz="sm" lh={1.3} onClick={() => openDetail(isin)} title="View instrument details">{name}</UnstyledButton>
          : <Text fw={650} size="sm">{name}</Text>}
        <Group gap={5}>
          {h.instrument_ticker && <TickerBadge ticker={h.instrument_ticker} />}
          {isin && <ISINBadge isin={isin} />}
        </Group>
        <LastEdit at={h.updated_at} />
        {h.notes && <Text size="xs" c="dimmed" fs="italic">{h.notes}</Text>}
      </Stack>
    );
  };
  const actions = (h: Holding) => {
    const isin = h.instrument_isin || instruments.get(h.instrument_id)?.isin;
    const name = `${h.instrument_name || isin} in ${account.name}`;
    return (
      <Group gap={5} wrap="nowrap">
        {isin && <TableAction label={`Refresh justETF data for ${name}`} disabled={refreshing} onClick={() => onRefresh(isin)}><IconRefresh size={14} /></TableAction>}
        <TableAction label={`Edit ${name}`} onClick={() => edit(h)}><IconPencil size={14} /></TableAction>
        <TableAction label={`Delete ${name}`} color="red" onClick={() => remove(h)}><IconTrash size={14} /></TableAction>
      </Group>
    );
  };

  const fields: DataColumn<Holding>[] = [
    { key: 'value', label: 'Current value', sortable: true, render: h => editor(h, 'value_minor', 'Current value') },
    { key: 'invested', label: 'Invested', sortable: true, render: h => editor(h, 'invested_minor', 'Invested amount') },
    { key: 'profit', label: 'Gain / loss', sortable: true, render: h => {
      if (!h.invested_minor) return <Text size="xs" c="dimmed">{h.value_minor ? 'No cost basis' : '—'}</Text>;
      const gain = h.value_minor - h.invested_minor;
      return <Box c={gain > 0 ? 'teal' : gain < 0 ? 'red' : 'dimmed'}>
        <Text size="sm" fw={650}>{money(gain, currency)}</Text>
        <Text size="xs">{(gain / h.invested_minor * 100).toFixed(2)}%</Text>
      </Box>;
    } },
    { key: 'weight', label: 'Account %', render: h => <Text size="sm">{total ? percent(h.value_minor / total * 10000) : '—'}</Text> },
    { key: 'pac', label: 'PAC share', sortable: true, render: h => {
      const amount = plan.amounts.get(h.id);
      return <Box>
        {editor(h, 'pac_bps', 'PAC share')}
        <Text size="xs" c={amount === undefined ? 'orange' : 'dimmed'}>
          {amount === undefined ? h.pac_frequency : `${money(amount, currency)}/mo`}
        </Text>
      </Box>;
    } },
  ];
  if (details) fields.push(
    { key: 'actual', label: `All ${currency} %`, sortable: true, render: h => percent(h.actual_bps) },
    { key: 'type', label: 'Type', sortable: true, render: h => instrumentLabels[h.instrument_type ?? 'other'] },
    { key: 'asset_class', label: 'Asset class', sortable: true, render: h => label(h.asset_class || 'other') },
    { key: 'ter', label: 'TER', sortable: true, render: h => percent(h.ter_bps) },
    { key: 'aum', label: 'Fund size', render: h => {
      const size = instruments.get(h.instrument_id)?.fund_size_million;
      return size ? `€${size.toLocaleString()}m` : '—';
    } },
    { key: 'tax', label: 'Tax', render: h => percent(h.tax_bps) },
  );

  return (
    <Card withBorder radius="md" p="md" className="section-card">
      <Group justify="space-between" gap="xs">
        <Group gap="xs">
          <Text component="h3" fw={700} size="md">{account.name}</Text>
          <Badge size="xs" variant="light" color="gray">{currency}</Badge>
          <Text size="xs" c="dimmed">{rows.length !== positions.length ? `${rows.length} of ` : ''}{positions.length} {positions.length === 1 ? 'position' : 'positions'}</Text>
        </Group>
        <Text fw={750}>{money(total, currency)}</Text>
      </Group>
      <Group my="sm" gap="md" align="center">
        <Box>
          <Text size="xs" c="dimmed">Monthly PAC budget</Text>
          <InlineAmount label={`Monthly budget for ${account.name}`} amount={plan.budget} unit={currency} onSave={setBudget} />
        </Box>
        <Stack gap={5} style={{ flex: '1 1 255px' }}>
          <Group justify="space-between" gap={4}>
            <Text size="xs" fw={600}>{plan.share ? `${percent(plan.share)} assigned` : 'No shares assigned'}</Text>
            <Text size="xs" c={plan.share > 10000 ? 'red' : plan.remaining || (plan.share && !plan.budget) ? 'orange' : 'dimmed'}>
              {plan.remaining === undefined ? 'Non-monthly schedule · check amounts' :
                !plan.budget ? 'No budget set' : plan.remaining < 0 ? `${money(-plan.remaining, currency)} over budget` :
                plan.remaining ? `${money(plan.remaining, currency)} unallocated` : 'Fully allocated'}
            </Text>
          </Group>
          <Progress value={Math.min(plan.share / 100, 100)} size="sm" color={plan.share > 10000 ? 'red' : !plan.budget || plan.remaining === undefined ? 'gray' : 'teal'} aria-label={`PAC assigned in ${account.name}`} />
        </Stack>
      </Group>
      {details && plan.remaining !== undefined && plan.budget > 0 && (
        <Text size="xs" c="dimmed" mb="sm">
          Annual budget {money(plan.budget * 12, currency)} · Five years {money(plan.budget * 60, currency)}
          {plan.allocated > 0 && ` · PAC TER ${percent(plan.weightedTER)} · Annual cost on one year of contributions ${money(plan.annualFees, currency)}`}
        </Text>
      )}
      {!rows.length ? <Text size="sm" c="dimmed">No positions yet. This account has a PAC budget.</Text> :
        mobile ? rows.map(h => (
          <Stack key={h.id} gap="sm" py="xs">
            <Divider />
            <Group justify="space-between" align="start" wrap="nowrap">
              {instrument(h)}{actions(h)}
            </Group>
            <SimpleGrid cols={2} spacing="xs">
              {fields.map(field => <Box key={field.key}>
                <Text size="xs" c="dimmed">{field.label}</Text>
                {field.render(h)}
              </Box>)}
            </SimpleGrid>
          </Stack>
        )) : (
          <DataTable rows={rows} rowKey={h => h.id} compact minWidth={810} stickyHeader
            sort={sort} direction={direction} onSort={onSort}
            columns={[
              { key: 'name', label: 'Instrument', sortable: true, render: instrument, wrap: true, minWidth: 180 },
              ...fields.map(field => ({ ...field, align: 'right' as const })),
              { key: 'actions', align: 'right', render: actions },
            ]} />
        )}
    </Card>
  );
}
