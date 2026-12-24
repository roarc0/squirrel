import type { ReactNode } from 'react';
import { Badge, Group, Stack, Text, Tooltip } from '@mantine/core';
import { IconArrowsExchange, IconExternalLink, IconPencil, IconRefresh, IconTrash } from '@tabler/icons-react';
import type { Instrument } from '../../api';
import { Chip, ISINBadge, ReplicationChip, TickerBadge, chipColor } from '../../components/Chip';
import { TableAction, TableActions, type DataColumn } from '../../components/DataTable';
import { instrumentLabels, label, percent, relativeDate } from '../../utils/format';
import { isESG, resolveInstrumentProvider } from '../../utils/rankFilters';
import type { InstrumentColumn } from './FinderToolbar';
import type { CatalogRow } from './useCatalogRows';

export function catalogColumns({
  visibleColumns,
  similarity,
  onOpenDetail,
  compareCheckbox,
  starButton,
  lookingUp,
  lookup,
  showAlternatives,
  open,
  remove,
}: {
  visibleColumns: InstrumentColumn[];
  similarity: string;
  onOpenDetail: (isin: string) => void;
  compareCheckbox: (fund: Instrument) => ReactNode;
  starButton: (fund: Instrument) => ReactNode;
  lookingUp: boolean;
  lookup: (isin: string) => void;
  showAlternatives: (fund: Instrument) => void;
  open: (fund: Instrument) => void;
  remove: (fund: Instrument) => void;
}) {
  const show = (column: InstrumentColumn) => visibleColumns.includes(column);
  const columns: (DataColumn<CatalogRow> & { visible?: boolean })[] = [
    {
      key: 'select_compare',
      width: 32,
      minWidth: 32,
      align: 'center',
      render: (item) => compareCheckbox(item.instrument),
    },
    {
      key: 'starred',
      label: <span aria-label="Starred">★</span>,
      width: 34,
      minWidth: 34,
      align: 'center',
      sortable: true,
      render: (item) => starButton(item.instrument),
    },
    {
      key: 'name', pinned: true,
      label: 'Name',
      width: 250,
      minWidth: 160,
      maxWidth: 300,
      wrap: true,
      sortable: true,
      render: (item) => (
        <Tooltip label={item.instrument.name} openDelay={400} multiline w={320} withArrow>
          <Text
            size="xs"
            fw={600}
            component="button"
            type="button"
            className="finder-name"
            lineClamp={2}
            lh={1.3}
            style={{
              cursor: 'pointer',
              textDecoration: 'underline',
              textDecorationStyle: 'dotted',
              textUnderlineOffset: 2,
            }}
            onClick={() => onOpenDetail(item.instrument.isin)}
          >
            {item.instrument.name}
          </Text>
        </Tooltip>
      ),
    },
    {
      visible: !!similarity,
      key: 'similarity',
      label: 'Peer Group Analysis',
      minWidth: 180,
      maxWidth: 260,
      wrap: true,
      sortable: true,
      render: (item) =>
        item.similarity ? (
          <Stack gap={3}>
            <Group gap={4}>
              {item.similarity.better && (
                <Badge color="teal" size="xs" variant="filled">
                  Strictly better
                </Badge>
              )}
              <Badge color={item.similarity.match === 'exact_index' ? 'blue' : 'gray'} size="xs" variant="light">
                {item.similarity.match === 'exact_index' ? 'Same index' : 'Same exposure'}
              </Badge>
            </Group>
            <Stack gap={1} mt={1}>
              {item.similarity.reasons.map((reason, idx) => (
                <Text
                  key={idx}
                  size="xs"
                  c={reason.startsWith('Saves') ? 'teal' : reason.startsWith('Higher TER') ? 'red' : 'dimmed'}
                  fw={reason.startsWith('Saves') ? 600 : 400}
                >
                  • {reason}
                </Text>
              ))}
            </Stack>
          </Stack>
        ) : (
          '—'
        ),
    },
    {
      visible: show('ticker'),
      key: 'ticker',
      label: 'Ticker',
      width: 68,
      minWidth: 68,
      align: 'center',
      sortable: true,
      render: (item) => <TickerBadge ticker={item.instrument.ticker} size="xs" />,
    },
    {
      visible: show('isin'),
      key: 'isin',
      label: 'ISIN',
      width: 125,
      minWidth: 125,
      align: 'center',
      sortable: true,
      render: (item) => <ISINBadge isin={item.instrument.isin} size="xs" />,
    },
    {
      visible: show('type'),
      key: 'type',
      label: 'Type',
      width: 58,
      minWidth: 58,
      align: 'center',
      sortable: true,
      render: (item) => {
        const type = item.instrument.instrument_type;
        return (
          <Badge size="xs" variant={type === 'etf' ? 'subtle' : 'light'} color={chipColor(type)}>
            {instrumentLabels[type] || type.toUpperCase()}
          </Badge>
        );
      },
    },
    {
      visible: show('issuer'),
      key: 'issuer',
      label: 'Issuer',
      width: 110,
      minWidth: 90,
      maxWidth: 140,
      wrap: true,
      sortable: true,
      render: (item) => resolveInstrumentProvider(item.instrument) || '—',
    },
    {
      visible: show('assetClass'),
      key: 'asset_class',
      label: 'Asset class',
      width: 80,
      minWidth: 80,
      align: 'center',
      sortable: true,
      render: (item) => {
        const val = item.instrument.asset_class;
        if (!val)
          return (
            <Text c="dimmed" size="xs">
              —
            </Text>
          );
        return (
          <Chip size="xs" colorKey={val}>
            {label(val)}
          </Chip>
        );
      },
    },
    {
      visible: show('esg'),
      key: 'esg',
      label: 'ESG',
      width: 52,
      minWidth: 52,
      align: 'center',
      sortable: true,
      render: (item) =>
        isESG(item.instrument) ? (
          <Chip size="xs" colorKey="esg">
            ESG
          </Chip>
        ) : (
          <Text c="dimmed" size="xs">
            —
          </Text>
        ),
    },
    {
      visible: show('exposure'),
      key: 'exposure',
      label: 'Exposure',
      minWidth: 180,
      maxWidth: 260,
      wrap: true,
      sortable: true,
      render: (item) => (
        <>
          <Text size="xs">
            {item.instrument.index_name ||
              item.instrument.investment_focus ||
              (item.instrument.data_status === 'enriched' ? 'Exposure details unavailable' : 'Profile not refreshed')}
          </Text>
          <Group gap={4} mt={3}>
            <Chip size="xs">{item.instrument.data_status === 'enriched' ? 'Refreshed' : 'Awaiting refresh'}</Chip>
            {item.instrument.currency_hedged && <Chip size="xs">Hedged</Chip>}
          </Group>
        </>
      ),
    },
    {
      visible: show('policy'),
      key: 'policy',
      label: 'Policy',
      width: 60,
      minWidth: 60,
      align: 'center',
      sortable: true,
      render: (item) => {
        const val = item.instrument.distribution;
        if (!val)
          return (
            <Text c="dimmed" size="xs">
              —
            </Text>
          );
        const isAcc = val === 'accumulating';
        return (
          <Badge size="xs" variant="light" color={isAcc ? 'violet' : 'orange'}>
            {isAcc ? 'Acc' : 'Dist'}
          </Badge>
        );
      },
    },
    {
      visible: show('replication'),
      key: 'replication',
      label: 'Replication',
      width: 92,
      minWidth: 92,
      align: 'center',
      sortable: true,
      render: (item) => {
        const val = item.instrument.replication;
        if (!val)
          return (
            <Text c="dimmed" size="xs">
              —
            </Text>
          );
        return <ReplicationChip value={val} size="xs" />;
      },
    },
    {
      visible: show('ter'),
      key: 'ter',
      label: 'TER',
      width: 58,
      minWidth: 58,
      align: 'right',
      sortable: true,
      render: (item) => percent(item.instrument.ter_bps),
    },
    {
      visible: show('size'),
      key: 'size',
      label: 'Size',
      width: 70,
      minWidth: 70,
      align: 'right',
      sortable: true,
      render: (item) => `${item.instrument.fund_size_million.toLocaleString()}m`,
    },
    {
      visible: show('domicile'),
      key: 'domicile',
      label: 'Domicile',
      width: 60,
      minWidth: 60,
      align: 'center',
      sortable: true,
      render: (item) => item.instrument.domicile || '—',
    },
    {
      visible: show('currency'),
      key: 'currency',
      label: 'Currency',
      width: 60,
      minWidth: 60,
      align: 'center',
      sortable: true,
      render: (item) => item.instrument.fund_currency || '—',
    },
    {
      visible: show('inception'),
      key: 'inception',
      label: 'Inception',
      width: 95,
      minWidth: 95,
      align: 'center',
      sortable: true,
      render: (item) =>
        item.instrument.inception_date ? (
          <Tooltip
            label={`Inception: ${new Date(item.instrument.inception_date).toLocaleDateString(undefined, { dateStyle: 'long' })} (${item.instrument.inception_date})`}
            withArrow
          >
            <Text size="xs">{relativeDate(item.instrument.inception_date)}</Text>
          </Tooltip>
        ) : (
          <Text c="dimmed" size="xs">
            —
          </Text>
        ),
    },
    {
      visible: show('tracking'),
      key: 'tracking',
      label: 'Tracking',
      width: 95,
      minWidth: 95,
      align: 'right',
      sortable: true,
      render: (item) =>
        item.instrument.tracking_difference_bps === null && item.instrument.tracking_error_bps === null ? (
          <Text c="dimmed" size="xs">
            —
          </Text>
        ) : (
          <Stack gap={1}>
            <Text size="xs">
              Diff{' '}
              {item.instrument.tracking_difference_bps === null
                ? '—'
                : percent(item.instrument.tracking_difference_bps)}
            </Text>
            <Text size="xs" c="dimmed">
              Error {item.instrument.tracking_error_bps === null ? '—' : percent(item.instrument.tracking_error_bps)}
            </Text>
          </Stack>
        ),
    },
    {
      visible: show('enriched'),
      key: 'enriched',
      label: 'Last refreshed',
      width: 95,
      minWidth: 95,
      align: 'center',
      sortable: true,
      render: (item) =>
        item.instrument.data_status === 'enriched' && item.instrument.refreshed_at ? (
          <Tooltip label={`Refreshed: ${new Date(item.instrument.refreshed_at).toLocaleString()}`} withArrow>
            <Text size="xs">{relativeDate(item.instrument.refreshed_at)}</Text>
          </Tooltip>
        ) : (
          <Text size="xs" c="dimmed">
            —
          </Text>
        ),
    },
    {
      visible: show('score'),
      key: 'score',
      label: 'Score',
      width: 65,
      minWidth: 65,
      align: 'center',
      sortable: true,
      render: (item) =>
        item.score !== null ? (
          <Tooltip
            label={`Composite ETF score: ${item.score.toFixed(1)} / 100 · based on cost, tracking diff, size, and age`}
          >
            <Chip size="xs" variant="filled" colorKey="Score">
              {item.score.toFixed(1)}
            </Chip>
          </Tooltip>
        ) : (
          <Text c="dimmed" size="xs">
            —
          </Text>
        ),
    },
    {
      key: 'actions',
      width: 125,
      minWidth: 125,
      align: 'right',
      render: (item) => (
        <TableActions>
          <TableAction
            label={`Open ${item.instrument.isin} on justETF`}
            href={item.instrument.source_url}
            disabled={!item.instrument.source_url}
          >
            <IconExternalLink size={13} />
          </TableAction>
          <TableAction
            label={
              item.instrument.ucits && item.instrument.instrument_type === 'etf'
                ? `Find alternatives for ${item.instrument.isin}`
                : 'Alternatives are limited to comparable UCITS ETFs'
            }
            disabled={
              item.instrument.instrument_type !== 'etf' ||
              item.instrument.data_status !== 'enriched' ||
              !item.instrument.ucits ||
              item.instrument.asset_class === 'other'
            }
            onClick={() => showAlternatives(item.instrument)}
          >
            <IconArrowsExchange size={13} />
          </TableAction>
          <TableAction
            label={`Refresh ${item.instrument.isin}`}
            disabled={lookingUp}
            onClick={() => void lookup(item.instrument.isin)}
          >
            <IconRefresh size={13} />
          </TableAction>
          <TableAction label={`Edit ${item.instrument.isin}`} onClick={() => open(item.instrument)}>
            <IconPencil size={13} />
          </TableAction>
          <TableAction
            label={`Delete ${item.instrument.isin}`}
            color="red"
            onClick={() => void remove(item.instrument)}
          >
            <IconTrash size={13} />
          </TableAction>
        </TableActions>
      ),
    },
  ];

  return columns.filter((c) => c.visible !== false);
}
