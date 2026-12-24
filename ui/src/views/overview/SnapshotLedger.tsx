import { useMemo, useState } from 'react';
import { Alert, Badge, Button, Card, Group, Modal, NumberInput, SimpleGrid, Stack, Text, TextInput } from '@mantine/core';
import { IconPencil, IconTrash } from '@tabler/icons-react';
import { createSnapshot, deleteSnapshot, listSnapshots, updateSnapshot, type Snapshot } from '../../api';
import { useConfirmDelete } from '../../components/ConfirmDeleteModal';
import { DataTable, TableAction, TableActions, type DataColumn } from '../../components/DataTable';
import { Empty } from '../../components/Empty';
import { useBackendRows } from '../../hooks/useBackendRows';
import { localDateISO, minor, money } from '../../utils/format';
import { confirmReplacement } from '../../utils/snapshot';

export function SnapshotLedger({ snapshots, reload }: { snapshots: Snapshot[]; reload: () => Promise<void> }) {
  const [observedOn, setObservedOn] = useState(localDateISO);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<Snapshot>();
  const [error, setError] = useState('');
  const { confirmDelete, modal: confirmDeleteModal } = useConfirmDelete();
  const table = useBackendRows(listSnapshots, snapshots, 'date', 'desc');

  const displayRows = useMemo(() => {
    const rows = [...table.rows];
    if (!table.sort || (table.sort === 'date' && table.direction === 'desc')) {
      return rows.sort((a, b) => b.observed_on.localeCompare(a.observed_on));
    }
    if (table.sort === 'date' && table.direction === 'asc') {
      return rows.sort((a, b) => a.observed_on.localeCompare(b.observed_on));
    }
    return rows;
  }, [table.rows, table.sort, table.direction]);

  const deltaMap = useMemo(() => {
    const map = new Map<string, { diff: number; pct?: number }>();
    const byCurrency = new Map<string, Snapshot[]>();
    for (const s of snapshots) {
      const list = byCurrency.get(s.currency) || [];
      list.push(s);
      byCurrency.set(s.currency, list);
    }
    for (const [, list] of byCurrency) {
      list.sort((a, b) => a.observed_on.localeCompare(b.observed_on));
      for (let i = 1; i < list.length; i++) {
        const prev = list[i - 1];
        const diff = list[i].total_minor - prev.total_minor;
        const pct = prev.total_minor > 0 ? diff / prev.total_minor * 100 : undefined;
        map.set(`${list[i].id}-${list[i].currency}`, { diff, pct });
      }
    }
    return map;
  }, [snapshots]);

  const removeSnapshot = (item: Snapshot) => {
    const currencies = snapshots.filter(row => row.id === item.id).map(row => row.currency);
    confirmDelete('snapshot', item.observed_on, async () => {
      await deleteSnapshot(item.id, currencies.length > 1);
      await reload();
    }, `This removes every entry for this date across ${currencies.join(', ')}.`);
  };

  const columns: DataColumn<Snapshot>[] = [
    { key: 'date', label: 'Date', sortable: true, render: item => new Date(`${item.observed_on}T00:00:00`).toLocaleDateString() },
    { key: 'currency', label: 'Currency', sortable: true, render: item => <Badge variant="light" color="teal" size="xs">{item.currency}</Badge> },
    { key: 'cash', label: 'Cash', sortable: true, align: 'right', render: item => <span style={{ fontFamily: 'ui-monospace, monospace' }}>{money(item.cash_minor, item.currency)}</span> },
    { key: 'portfolio', label: 'Investments', sortable: true, align: 'right', render: item => <span style={{ fontFamily: 'ui-monospace, monospace' }}>{money(item.portfolio_minor, item.currency)}</span> },
    { key: 'total', label: 'Total', sortable: true, align: 'right', render: item => <Text fw={750} style={{ fontFamily: 'ui-monospace, monospace' }}>{money(item.total_minor, item.currency)}</Text> },
    {
      key: 'change',
      label: 'Change',
      sortable: false,
      align: 'right',
      render: item => {
        const delta = deltaMap.get(`${item.id}-${item.currency}`);
        if (!delta) {
          return <Text size="xs" c="dimmed">—</Text>;
        }
        if (!delta.diff) return <Text size="xs" c="dimmed">Unchanged</Text>;
        const isPositive = delta.diff > 0;
        return (
          <Group gap={6} justify="flex-end" wrap="nowrap">
            <Text
              size="xs"
              fw={700}
              c={isPositive ? 'teal' : 'red'}
              style={{ fontFamily: 'ui-monospace, monospace' }}
            >
              {isPositive ? '+' : ''}{money(delta.diff, item.currency)}
            </Text>
            {delta.pct !== undefined && <Badge
              size="xs"
              variant="light"
              color={isPositive ? 'teal' : 'red'}
              style={{ fontFamily: 'ui-monospace, monospace' }}
            >
              {isPositive ? '+' : ''}{delta.pct.toFixed(1)}%
            </Badge>}
          </Group>
        );
      },
    },
    {
      key: 'actions',
      align: 'right',
      render: item => (
        <TableActions>
          <TableAction label="Edit snapshot" onClick={() => setEditing(item)}>
            <IconPencil size={14} />
          </TableAction>
          <TableAction label="Delete snapshot" color="red" onClick={() => removeSnapshot(item)}>
            <IconTrash size={14} />
          </TableAction>
        </TableActions>
      ),
    },
  ];

  const save = async () => {
    setSaving(true);
    try {
      const replaceId = confirmReplacement(snapshots, observedOn);
      if (replaceId === null) return;
      await createSnapshot(observedOn, replaceId);
      setError('');
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Stack gap="lg">
      <Card id="snapshots" withBorder className="section-card" p="md" radius="md">
        <div className="section-card-header">
          <div>
            <h2 className="section-card-title">Snapshots</h2>
            <p className="section-card-meta">
              All currencies · Each date includes all active accounts
            </p>
          </div>
          <Group align="end">
            <TextInput
              type="date"
              size="xs"
              label="Snapshot date"
              value={observedOn}
              onChange={event => setObservedOn(event.currentTarget.value)}
            />
            <Button size="xs" disabled={!observedOn} loading={saving} onClick={() => void save()}>
              Save snapshot
            </Button>
          </Group>
        </div>

        {(error || table.sortError) && <Alert color="red" mb="sm">{error || table.sortError}</Alert>}

        {snapshots.length === 0 ? (
          <Empty title="No snapshots yet" text="Update your balances and holdings, then save the current situation." />
        ) : (
          <DataTable
            rows={displayRows}
            columns={columns}
            rowKey={item => `${item.id}-${item.currency}`}
            minWidth={820}
            sort={table.sort}
            direction={table.direction}
            onSort={(key, direction) => void table.sortRows(key, direction)}
            compact
            stickyHeader
          />
        )}
      </Card>

      <SnapshotModal
        key={editing ? `${editing.id}-${editing.currency}` : 'closed'}
        snapshot={editing}
        close={() => setEditing(undefined)}
        saved={async () => {
          setEditing(undefined);
          await reload();
        }}
      />
      {confirmDeleteModal}
    </Stack>
  );
}

function SnapshotModal({ snapshot, close, saved }: { snapshot?: Snapshot; close: () => void; saved: () => Promise<void> }) {
  type Amount = number | string;
  const [form, setForm] = useState<{ date: string; cash: Amount; invested: Amount; portfolio: Amount }>({
    date: snapshot?.observed_on ?? '',
    cash: (snapshot?.cash_minor ?? 0) / 100,
    invested: (snapshot?.invested_minor ?? 0) / 100,
    portfolio: (snapshot?.portfolio_minor ?? 0) / 100,
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (!snapshot || saving) return;
    setSaving(true);
    try {
      await updateSnapshot(snapshot.id, { observed_on: form.date, currency: snapshot.currency,
        cash_minor: minor(form.cash), invested_minor: minor(form.invested), portfolio_minor: minor(form.portfolio) });
      await saved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setSaving(false);
    }
  };
  return (
    <Modal opened={!!snapshot} onClose={close} title="Correct snapshot" closeOnClickOutside={!saving} closeOnEscape={!saving} withCloseButton={!saving}>
      <Stack gap="sm" inert={saving}>
        {error && <Alert color="red">{error}</Alert>}
        <SimpleGrid cols={2}>
          <TextInput type="date" label="Date" value={form.date} onChange={event => setForm({ ...form, date: event.currentTarget.value })} />
          <TextInput readOnly label="Currency" value={snapshot?.currency ?? ''} />
          <NumberInput min={0} decimalScale={2} label="Cash" value={form.cash} onChange={cash => setForm({ ...form, cash })} />
          <NumberInput min={0} decimalScale={2} label="Amount invested" value={form.invested} onChange={invested => setForm({ ...form, invested })} />
          <NumberInput min={0} decimalScale={2} label="Investments" value={form.portfolio} onChange={portfolio => setForm({ ...form, portfolio })} />
        </SimpleGrid>
        <Group justify="space-between">
          <Text size="sm" c="dimmed">Corrected total</Text>
          <Text fw={700}>{money(minor(form.cash) + minor(form.portfolio), snapshot?.currency ?? 'EUR')}</Text>
        </Group>
        <Text size="xs" c="dimmed">The date applies to every currency in this snapshot. Changing amounts replaces the breakdown for this currency with corrected totals.</Text>
        <Group justify="end">
          <Button variant="subtle" onClick={close}>Cancel</Button>
          <Button loading={saving} disabled={Object.values(form).includes('')} onClick={save}>Save correction</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
