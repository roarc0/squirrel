import { useState } from 'react';
import { Alert, Badge, Button, Checkbox, Group, Paper, Text, TextInput } from '@mantine/core';
import { IconExternalLink } from '@tabler/icons-react';
import { searchInstruments, importInstruments, type Instrument } from '../../api';
import { ISINBadge, ReplicationChip, TickerBadge } from '../../components/Chip';
import { DataTable, TableAction, TableActions, type DataColumn } from '../../components/DataTable';
import { percent } from '../../utils/format';

export function CatalogImport({
  reload,
  lookup,
  lookingUp,
}: {
  reload: (opts?: { refreshInstruments?: boolean }) => Promise<void>;
  lookup: (q: string) => Promise<boolean>;
  lookingUp: boolean;
}) {
  const [error, setError] = useState('');
  const [lookupQuery, setLookupQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Instrument[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [searching, setSearching] = useState(false);
  const [importing, setImporting] = useState(false);
  const search = async () => {
    if (!lookupQuery.trim() || searching || importing) return;
    setSearching(true);
    setSearchResults([]);
    setSelected([]);
    try {
      const result = await searchInstruments(lookupQuery);
      setSearchResults(result ?? []);
      setSelected((result ?? []).map((item) => item.isin));
      setError(result?.length ? '' : 'No matches on justETF.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSearching(false);
    }
  };

  const importSelected = async () => {
    if (selected.length === 0) return;
    setImporting(true);
    try {
      const { instruments, failedIsins } = await importInstruments(selected);
      if (failedIsins.length) {
        setSelected(failedIsins);
        setSearchResults((rows) => rows.filter((r) => failedIsins.includes(r.isin)));
        await reload({ refreshInstruments: true });
        setError(`Imported ${instruments.length}. Retry ${failedIsins.join(', ')}.`);
        return;
      }
      setSearchResults([]);
      setSelected([]);
      setLookupQuery('');
      setError('');
      await reload({ refreshInstruments: true });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setImporting(false);
    }
  };

  const searchColumns: DataColumn<Instrument>[] = [
    {
      key: 'select',
      width: 32,
      minWidth: 32,
      align: 'center',
      render: (item) => (
        <Checkbox
          aria-label={`Select ${item.name}`}
          checked={selected.includes(item.isin)}
          onChange={(event) =>
            setSelected(
              event.currentTarget.checked ? [...selected, item.isin] : selected.filter((isin) => isin !== item.isin),
            )
          }
        />
      ),
    },
    {
      key: 'instrument',
      label: 'Name',
      minWidth: 180,
      maxWidth: 320,
      wrap: true,
      render: (item) => (
        <>
          <Text size="xs" fw={650}>
            {item.name}
          </Text>
          <Group gap={4} mt={2}>
            {item.ticker ? <TickerBadge ticker={item.ticker} size="xs" /> : null}
            <ISINBadge isin={item.isin} size="xs" />
            {item.domicile ? (
              <Text size="xs" c="dimmed">
                {item.domicile}
              </Text>
            ) : null}
          </Group>
        </>
      ),
    },
    {
      key: 'policy',
      label: 'Policy',
      width: 60,
      minWidth: 60,
      align: 'center',
      render: (item) => {
        const isAcc = item.distribution === 'accumulating';
        return item.distribution ? (
          <Badge size="xs" variant="light" color={isAcc ? 'violet' : 'orange'}>
            {isAcc ? 'Acc' : 'Dist'}
          </Badge>
        ) : (
          <Text c="dimmed" size="xs">
            —
          </Text>
        );
      },
    },
    {
      key: 'replication',
      label: 'Replication',
      width: 92,
      minWidth: 92,
      align: 'center',
      render: (item) => <ReplicationChip value={item.replication} size="xs" />,
    },
    { key: 'ter', label: 'TER', width: 58, minWidth: 58, align: 'right', render: (item) => percent(item.ter_bps) },
    {
      key: 'size',
      label: 'Size',
      width: 70,
      minWidth: 70,
      align: 'right',
      render: (item) => `${item.fund_size_million.toLocaleString()}m`,
    },
    {
      key: 'actions',
      width: 50,
      minWidth: 50,
      align: 'right',
      render: (item) => (
        <TableActions>
          <TableAction label={`Open ${item.isin} on justETF`} href={item.source_url} disabled={!item.source_url}>
            <IconExternalLink size={14} />
          </TableAction>
        </TableActions>
      ),
    },
  ];

  return (
    <>
      {error && <Alert color="red">{error}</Alert>}
      <Paper className="metric" p="lg" radius="lg">
        <Group align="end" wrap="wrap">
          <TextInput
            style={{ flex: 1 }}
            label="Find products on justETF"
            placeholder="VWCE, SGLD, an ISIN, MSCI World…"
            value={lookupQuery}
            onChange={(event) => setLookupQuery(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void search();
            }}
          />
          <Button
            variant="light"
            loading={searching}
            disabled={importing || !lookupQuery.trim()}
            onClick={() => void search()}
          >
            Search many
          </Button>
          <Button
            loading={lookingUp}
            disabled={importing || !lookupQuery.trim()}
            onClick={() =>
              void lookup(lookupQuery).then((ok) => {
                if (ok) setLookupQuery('');
              })
            }
          >
            Load exact
          </Button>
        </Group>
      </Paper>
      {searchResults.length > 0 && (
        <DataTable
          rows={searchResults}
          columns={searchColumns}
          rowKey={(item) => item.isin}
          minWidth={720}
          compact
          toolbar={
            <Group justify="space-between" mb="sm">
              <Checkbox
                label={`Select all ${searchResults.length}`}
                checked={selected.length === searchResults.length}
                indeterminate={selected.length > 0 && selected.length < searchResults.length}
                onChange={(event) =>
                  setSelected(event.currentTarget.checked ? searchResults.map((item) => item.isin) : [])
                }
              />
              <Button
                loading={importing}
                disabled={selected.length === 0 || searching}
                onClick={() => void importSelected()}
              >
                Import {selected.length} selected
              </Button>
            </Group>
          }
        />
      )}
    </>
  );
}
