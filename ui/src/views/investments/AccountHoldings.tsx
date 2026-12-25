import { useState } from 'react';
import { PositionDetails } from './PositionDetails';
import { ActionIcon, Badge, Box, Button, Card, Divider, Group, Progress, SimpleGrid, Stack, Text, UnstyledButton } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { IconChevronDown, IconChevronRight, IconPencil, IconRefresh, IconTrash } from '@tabler/icons-react';
import { accountClient, updateHolding, type Account, type Holding, type Instrument, type Snapshot } from '../../api';
import { Chip, ISINBadge, TickerBadge } from '../../components/Chip';
import { DataTable, TableAction, type DataColumn, type SortDirection } from '../../components/DataTable';
import { LastCheck } from '../../components/LastCheck';
import { getHideBalancesState, instrumentLabels, label, money, percent, signedMoney, signedPercent, changeColor } from '../../utils/format';
import { holdingClass } from './filters';
import { allocationLabels } from './dashboard';
import { reviewPortfolio, startReview } from './review/review';
import { saveReview } from './review/saveReview';
import { InlineAmount } from './InlineAmount';
import type { accountPlan } from './pac';

export function AccountHoldings({
  account, plan, positions, rows, instruments, snapshots, details, columns, sort, direction, onSort,
  refreshing, onRefresh, openDetail, edit, remove, reload, quickEntry,
}: {
  account: Account;
  plan: ReturnType<typeof accountPlan>;
  positions: Holding[];
  rows: Holding[];
  instruments: Map<number, Instrument>;
  snapshots: Snapshot[];
  details: boolean;
  columns: string[];
  sort?: string;
  direction?: SortDirection;
  onSort: (key: string, direction: SortDirection) => void;
  refreshing: boolean;
  onRefresh: (isin: string) => void;
  openDetail: (isin: string) => void;
  edit: (h: Holding) => void;
  remove: (h: Holding) => void;
  reload: () => Promise<void>;
  quickEntry: () => void;
}) {
  const [expanded, setExpanded] = useState<number>();
  const mobile = useMediaQuery('(max-width: 48em)', undefined, { getInitialValueInEffect: false });
  const { currency } = account;
  const total = positions.reduce((sum, h) => sum + h.value_minor, 0);
  const budgetStatus = plan.remaining === undefined ? 'Non-monthly schedule · check amounts'
    : !plan.budget ? 'No budget set'
    : plan.remaining < 0 ? money(-plan.remaining, currency) + ' over budget'
    : plan.remaining ? money(plan.remaining, currency) + ' unallocated' : '';
  const setBudget = async (amount: number) => {
    await accountClient.updatePacBudget({ accountId: BigInt(account.id), amountMinor: BigInt(amount) });
    await reload();
  };
  const editor = (h: Holding, field: 'pac_bps' | 'value_minor' | 'invested_minor', title: string) => (
    field !== 'pac_bps' && getHideBalancesState() ? money(h[field], currency) :
    <InlineAmount label={`${title} for ${h.instrument_name || h.instrument_isin} in ${account.name}`}
      amount={h[field] ?? 0} unit={field === 'pac_bps' ? '%' : currency}
      onSave={async amount => {
        if (field === 'pac_bps') await updateHolding(h.id, {pac_bps:amount});
        else {
          const [draft] = startReview([account],[h]);
          draft.positions[0][field === 'value_minor' ? 'value' : 'invested'] = amount / 100;
          await saveReview(reviewPortfolio([draft]));
        }
        await reload();
      }} />
  );

  const expandedRow = (h: Holding) => {
    if (expanded !== h.id) return null;
    const item = instruments.get(h.instrument_id);
    const isin = h.instrument_isin || item?.isin;
    return isin ? <PositionDetails isin={isin} valueMinor={h.value_minor} instrument={item} account={account}
      snapshots={snapshots} openDetail={openDetail} /> : null;
  };

  const asset = (h: Holding) => <Chip size="xs">{label(holdingClass(h))}</Chip>;
  const instrument = (h: Holding) => {
    const isin = h.instrument_isin || instruments.get(h.instrument_id)?.isin;
    const name = h.instrument_name || isin || `Instrument ${h.instrument_id}`;
    return (
      <Stack gap={3} className="holding-identity">
        <Group align="start" gap={4} wrap="nowrap">
          {isin && <ActionIcon size="sm" variant="subtle" aria-expanded={expanded === h.id}
            aria-label={`${expanded === h.id ? 'Collapse' : 'Expand'} ${name} in ${account.name}`}
            onClick={() => setExpanded(current => current === h.id ? undefined : h.id)}>
            {expanded === h.id ? <IconChevronDown size={16} /> : <IconChevronRight size={16} />}
          </ActionIcon>}
          {isin ? <UnstyledButton fw={650} fz="sm" lh={1.3} onClick={() => openDetail(isin)} title="View instrument details">{name}</UnstyledButton>
            : <Text fw={650} size="sm">{name}</Text>}
        </Group>
        <Group gap={4}>
          {!columns.includes('asset_class') && asset(h)}
          {h.instrument_ticker && <TickerBadge ticker={h.instrument_ticker} />}
          {isin && <ISINBadge isin={isin} />}
        </Group>
        <LastCheck holding={h} />
        {h.notes && !getHideBalancesState() && <Text size="xs" c="dimmed" fs="italic">{h.notes}</Text>}
      </Stack>
    );
  };
  const actions = (h: Holding) => {
    const isin = h.instrument_isin || instruments.get(h.instrument_id)?.isin;
    const name = `${h.instrument_name || isin} in ${account.name}`;
    return (
      <Group gap={3} wrap="nowrap" justify="end">
        {isin && <TableAction variant="subtle" label={`Refresh justETF data for ${name}`} disabled={refreshing} onClick={() => onRefresh(isin)}><IconRefresh size={14} /></TableAction>}
        <TableAction variant="subtle" label={`Edit ${name}`} onClick={() => edit(h)}><IconPencil size={14} /></TableAction>
        <TableAction variant="subtle" label={`Delete ${name}`} color="red" onClick={() => remove(h)}><IconTrash size={14} /></TableAction>
      </Group>
    );
  };

  const fields: DataColumn<Holding>[] = [
    { key: 'value', label: 'Current value', sortable: true, render: h => editor(h, 'value_minor', 'Current value') },
    { key: 'invested', label: 'Invested', sortable: true, render: h =>
      <Box c="var(--secondary)">{editor(h, 'invested_minor', 'Invested amount')}</Box> },
    { key: 'profit', label: 'Gain / loss', sortable: true, render: h => {
      if (!h.invested_minor) return <Text size="xs" c="dimmed">{h.value_minor ? 'No cost basis' : '—'}</Text>;
      const gain = h.value_minor - h.invested_minor;
      return <Box c={changeColor(gain)}>
        <Text size="sm" fw={650}>{signedMoney(gain, currency)}</Text>
        <Text size="xs">{signedPercent(gain / h.invested_minor * 100)}</Text>
      </Box>;
    } },
    { key: 'weight', label: 'Account %', render: h => {
      const weights = allocationLabels(h.value_minor, total, h.target_bps);
      return <Box title="Drift is current account weight minus target in percentage points">
        <Text size="sm" fw={650}>{weights.actual}</Text>
        <Text size="xs" c="dimmed">Target {weights.target}</Text>
        {h.target_bps !== undefined && <Text size="xs">Drift {weights.drift}</Text>}
      </Box>;
    } },
    { key: 'pac', label: 'PAC share', sortable: true, render: h => {
      const amount = plan.amounts.get(h.id);
      return <Box>
        {editor(h, 'pac_bps', 'PAC share')}
        <Text size="xs" c={amount === undefined ? 'orange' : 'dimmed'}>
          {amount === undefined ? h.pac_frequency : `${money(amount, currency)}/mo`}
        </Text>
      </Box>;
    } },
    { key: 'actual', label: `All ${currency} %`, sortable: true, render: h => percent(h.actual_bps) },
    { key: 'type', label: 'Type', sortable: true, render: h => instrumentLabels[h.instrument_type ?? 'other'] },
    { key: 'asset_class', label: 'Asset class', sortable: true, render: asset },
    { key: 'ter', label: 'TER', sortable: true, render: h => percent(h.ter_bps) },
    { key: 'aum', label: 'Fund size', render: h => {
      const size = instruments.get(h.instrument_id)?.fund_size_million;
      return size ? `€${size.toLocaleString()}m` : '—';
    } },
    { key: 'tax', label: 'Tax', render: h => percent(h.tax_bps) },
  ];
  const visible = fields.filter(f => f.key === 'value' || columns.includes(f.key));

  return (
    <Card component="section" aria-label={'Holdings in ' + account.name} withBorder radius="md" p="md" className="section-card holdings-card">
      <div className="holdings-header">
        <Box>
          <Text component="h3" fw={700} size="md">{account.name}</Text>
          <Group gap={6} mt={3}>
            <Badge size="xs" variant="light" color="gray">{currency}</Badge>
            <Text size="xs" c="dimmed">{rows.length !== positions.length ? `${rows.length} of ` : ''}{positions.length} {positions.length === 1 ? 'position' : 'positions'}</Text>
          </Group>
        </Box>
        <Box>
          <Text size="xs" c="dimmed">Market value</Text>
          <Text fw={750} size="lg">{money(total, currency)}</Text>
        </Box>
        <Box className="holdings-budget">
          <Text size="xs" c="dimmed" title="Set a PAC share to zero to stop contributions and keep the position.">Monthly PAC budget</Text>
          {getHideBalancesState() ? money(plan.budget, currency) : <InlineAmount label={`Monthly budget for ${account.name}`} amount={plan.budget} unit={currency} onSave={setBudget} />}
        </Box>
        <Stack gap={6} className="holdings-assigned">
          <Group justify="space-between" gap={4}>
            <Text size="xs" fw={600}>{plan.share ? `${percent(plan.share)} assigned` : 'No shares assigned'}</Text>
            {budgetStatus && <Text size="xs" c={plan.share > 10000 ? 'red' : plan.budget || plan.share ? 'orange' : 'dimmed'}>
              {budgetStatus}
            </Text>}
          </Group>
          <Progress value={Math.min(plan.share / 100, 100)} size={5} color={plan.share > 10000 ? 'red' : !plan.budget || plan.remaining === undefined ? 'gray' : 'teal'} aria-label={`PAC assigned in ${account.name}`} />
        </Stack>
        <Button size="xs" variant="light" onClick={quickEntry}
          aria-label={'Quick entry for ' + account.name}>Quick entry</Button>
      </div>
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
            <SimpleGrid cols={2} spacing="xs" className="investment-mobile-fields">
              {visible.map(field => <Box key={field.key}>
                <Text size="xs" c="dimmed">{field.label}</Text>
                {field.render(h)}
              </Box>)}
            </SimpleGrid>
            {expandedRow(h)}
          </Stack>
        )) : (
          <DataTable rows={rows} rowKey={h => h.id} compact minWidth={Math.min(810, 315 + visible.length * 100)} stickyHeader
            expandedRow={expandedRow}
            sort={sort} direction={direction} onSort={onSort}
            columns={[
              { key: 'name', pinned: true, label: 'Instrument', sortable: true, render: instrument, wrap: true, minWidth: 180 },
              ...visible.map(field => ({ ...field, align: 'right' as const })),
              { key: 'actions', align: 'right', render: actions },
            ]} />
        )}
    </Card>
  );
}
