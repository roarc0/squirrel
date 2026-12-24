import { useEffect, useState } from 'react';
import { notifications } from '@mantine/notifications';
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Collapse,
  Group,
  Loader,
  Pagination,
  Paper,
  Select,
  Stack,
  Text,
} from '@mantine/core';
import { IconCompass, IconSearch, IconStar, IconStarFilled } from '@tabler/icons-react';
import {
  lookupInstrument,
  starInstrument,
  getInstrumentAlternatives,
  deleteInstrument,
  type Instrument,
  type InstrumentAlternative,
} from '../api';
import { InstrumentModal } from '../components/InstrumentModal';
import { CompareModal } from '../components/CompareModal';
import { Empty } from '../components/Empty';
import { DataTable, TableAction, type SortDirection } from '../components/DataTable';
import { pageBounds } from '../utils/visual';
import { useConfirmDelete } from '../components/ConfirmDeleteModal';
import { useProfile, setInstrumentStarredInProfile } from '../hooks/useProfile';
import { SubnavTabs } from '../components/SubnavTabs';
import { ETFExplorer } from './explorer/ETFExplorer';
import { useQueryParam, useQueryParamInt } from '../hooks/useQueryParam';
import { ViewShell } from '../components/ViewShell';
import { SectionHeader } from '../components/SectionHeader';
import { loadSavedFilters, saveFilters, type InstrumentFilters } from '../utils/rankFilters';

import { CatalogSync } from './finder/CatalogSync';
import { CatalogImport } from './finder/CatalogImport';
import { useCatalogRows } from './finder/useCatalogRows';
import { FinderToolbar, savedInstrumentColumns, type InstrumentColumn } from './finder/FinderToolbar';
import { catalogColumns } from './finder/catalogColumns';
import './finder/finder.css';

export function InstrumentFinderView({
  instruments,
  reload,
  onOpenDetail,
}: {
  instruments: Instrument[];
  reload: (opts?: { refreshInstruments?: boolean }) => Promise<void>;
  onOpenDetail: (isin: string) => void;
}) {
  const [opened, setOpened] = useState(false);
  const [editing, setEditing] = useState<Instrument>();
  const [error, setError] = useState('');
  const { confirmDelete, modal: confirmDeleteModal } = useConfirmDelete();
  const [lookingUp, setLookingUp] = useState(false);
  const [visibleColumns, setVisibleColumns] = useState<InstrumentColumn[]>(savedInstrumentColumns);
  const [filters, setFilters] = useState<InstrumentFilters>(loadSavedFilters);
  const [starVersion, setStarVersion] = useState(0);

  const [finder, setFinder] = useQueryParam('finder', 'all');
  const [similarity, setSimilarity] = useState(() =>
    (new URLSearchParams(window.location.search).get('similarity') ?? '').toUpperCase(),
  );
  const discovering = !similarity && finder === 'discover';
  const [alternatives, setAlternatives] = useState<InstrumentAlternative[]>([]);
  const [loadingAlternatives, setLoadingAlternatives] = useState(false);

  const [page, setPage] = useQueryParamInt('page', 1);
  const [pageSize, setPageSize] = useQueryParamInt('pageSize', 50);
  const [localSortKey, setLocalSortKey] = useState<string>('');
  const [localSortDir, setLocalSortDir] = useState<SortDirection>('asc');

  const setSimilarityFilter = (isin = '') => {
    const params = new URLSearchParams(window.location.search);
    if (isin) params.set('similarity', isin);
    else params.delete('similarity');
    window.history.pushState(
      null,
      '',
      `${window.location.pathname}${params.size ? `?${params}` : ''}${window.location.hash}`,
    );
    setSimilarity(isin);
    setPage(1);
  };

  const lookup = async (query: string) => {
    if (!query.trim()) return false;
    setLookingUp(true);
    try {
      const inst = await lookupInstrument(query);

      setError('');
      await reload({ refreshInstruments: true });
      notifications.show({ color: 'teal', title: 'Profile refreshed', message: inst?.name ?? query });
      return true;
    } catch (cause) {
      notifications.show({
        color: 'red',
        title: 'Refresh failed',
        message: cause instanceof Error ? cause.message : String(cause),
      });
      return false;
    } finally {
      setLookingUp(false);
    }
  };

  const showAlternatives = (instrument: Instrument) => setSimilarityFilter(instrument.isin);

  const star = async (instrument: Instrument) => {
    const nextStarred = !instrument.starred;
    const found = instruments.find((i) => i.id === instrument.id);
    if (found) {
      found.starred = nextStarred;
    }
    setStarVersion((v) => v + 1);
    setInstrumentStarredInProfile(instrument.isin, nextStarred);

    try {
      await starInstrument(instrument.isin, nextStarred);
    } catch (cause) {
      if (found) {
        found.starred = !nextStarred;
      }
      setStarVersion((v) => v + 1);
      setInstrumentStarredInProfile(instrument.isin, !nextStarred);
      notifications.show({
        color: 'red',
        title: 'Failed to update star',
        message: cause instanceof Error ? cause.message : String(cause),
      });
    }
  };

  const remove = (instrument: Instrument) => {
    confirmDelete(
      'instrument',
      `${instrument.ticker || instrument.name} · ${instrument.isin}`,
      async () => {
        try {
          await deleteInstrument(instrument.id);
          await reload({ refreshInstruments: true });
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : String(cause));
        }
      },
      'Remove its holdings first if this instrument is currently owned.',
    );
  };

  const open = (instrument?: Instrument) => {
    setEditing(instrument);
    setOpened(true);
  };

  const similarTo = instruments.find((instrument) => instrument.isin === similarity);

  const { rows, matchingRows, sortedRows, avgTer } = useCatalogRows(
    instruments,
    alternatives,
    similarity,
    filters,
    localSortKey,
    localSortDir,
    starVersion,
  );
  const bounds = pageBounds(sortedRows.length, page, pageSize);
  const visibleRows = sortedRows.slice(bounds.start, bounds.end);

  const [selectedCompareISINs, setSelectedCompareISINs] = useState<string[]>([]);
  const [compareModalOpened, setCompareModalOpened] = useState(false);
  const selectedCompareInstruments = instruments.filter((i) => selectedCompareISINs.includes(i.isin));

  const toggleColumn = (column: InstrumentColumn) => {
    const next = visibleColumns.includes(column)
      ? visibleColumns.filter((c) => c !== column)
      : [...visibleColumns, column];
    setVisibleColumns(next);
    const json = JSON.stringify(next);
    try {
      localStorage.setItem('squirrel.instrumentColumns.v7', json);
    } catch {}
    setProfileField({ instrument_columns_json: json });
  };
  const compareCheckbox = ({ isin }: Instrument, label?: string) => (
    <Checkbox
      label={label}
      aria-label={`Select ${isin} for comparison`}
      checked={selectedCompareISINs.includes(isin)}
      disabled={selectedCompareISINs.length >= 5 && !selectedCompareISINs.includes(isin)}
      onChange={(event) => {
        const checked = event.currentTarget.checked;
        setSelectedCompareISINs((curr) => (checked ? [...curr, isin] : curr.filter((i) => i !== isin)));
      }}
    />
  );
  const starButton = (instrument: Instrument) => (
    <TableAction
      label={`${instrument.starred ? 'Unstar' : 'Star'} ${instrument.isin}`}
      color="yellow"
      variant={instrument.starred ? 'light' : 'subtle'}
      onClick={() => void star(instrument)}
    >
      {instrument.starred ? <IconStarFilled size={14} /> : <IconStar size={14} />}
    </TableAction>
  );

  const [, setProfileField] = useProfile();
  useEffect(() => {
    if (!similarity) {
      setAlternatives([]);
      setLoadingAlternatives(false);
      return;
    }
    if (!similarTo) {
      setAlternatives([]);
      setLoadingAlternatives(false);
      setError(`Similarity instrument ${similarity} is not in the local catalog`);
      return;
    }
    let active = true;
    setLoadingAlternatives(true);
    void getInstrumentAlternatives(similarTo.id)
      .then((result) => {
        if (active) {
          setAlternatives(result ?? []);
          setError('');
        }
      })
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : String(cause));
      })
      .finally(() => {
        if (active) setLoadingAlternatives(false);
      });
    return () => {
      active = false;
    };
  }, [similarity, similarTo?.id]);

  const [catalogToolsOpen, setCatalogToolsOpen] = useState(false);

  return (
    <ViewShell error={error} onCloseError={() => setError('')}>
      <SectionHeader
        title="Instrument finder"
        subtitle={instruments.length.toLocaleString() + ' instruments in the local catalog'}
        actions={
          <Group gap="sm">
            <Button
              size="xs"
              variant="default"
              aria-expanded={catalogToolsOpen}
              onClick={() => setCatalogToolsOpen((v) => !v)}
            >
              Import & sync
            </Button>
            {!discovering && (
              <Button size="xs" onClick={() => open()}>
                Add instrument
              </Button>
            )}
          </Group>
        }
      />
      <Collapse expanded={catalogToolsOpen}>
        <Stack gap="sm" mb="sm">
          <CatalogImport reload={reload} lookingUp={lookingUp} lookup={lookup} />
          <CatalogSync instruments={instruments} reload={reload} />
        </Stack>
      </Collapse>
      {similarity && (
        <Alert
          color="blue"
          title={similarTo ? `Similar to ${similarTo.ticker || similarTo.name}` : `Similarity filter: ${similarity}`}
          withCloseButton
          onClose={() => setSimilarityFilter()}
          mb="sm"
        >
          {loadingAlternatives
            ? 'Loading comparable instruments…'
            : `${alternatives.length} comparable instruments · remove this filter to return to the full catalog.`}
        </Alert>
      )}

      {!similarity && (
        <SubnavTabs
          value={finder}
          onChange={setFinder}
          tabs={[
            { value: 'all', label: 'All instruments', icon: <IconSearch size={16} /> },
            { value: 'discover', label: 'Discover', icon: <IconCompass size={16} /> },
          ]}
        />
      )}
      {selectedCompareISINs.length > 0 && (
        <Paper p="sm" radius="lg" className="metric">
          <Group justify="space-between" align="center">
            <Group gap="xs">
              <Badge color="teal" size="md" variant="filled">
                {selectedCompareISINs.length} Selected
              </Badge>
              <Text fw={600} size="sm">
                Select 2 to 5 instruments to compare side-by-side
              </Text>
            </Group>
            <Group gap="xs">
              <Button
                size="xs"
                color="teal"
                disabled={selectedCompareISINs.length < 2 || selectedCompareISINs.length > 5}
                onClick={() => setCompareModalOpened(true)}
              >
                Compare {selectedCompareISINs.length} Selected Side-by-Side
              </Button>
              <Button size="xs" variant="default" onClick={() => setSelectedCompareISINs([])}>
                Clear Selection
              </Button>
            </Group>
          </Group>
        </Paper>
      )}
      {discovering ? (
        <ETFExplorer
          rows={rows}
          onOpenDetail={onOpenDetail}
          actions={(fund) => (
            <Group gap="xs">
              {compareCheckbox(fund, 'Compare')}
              {starButton(fund)}
            </Group>
          )}
        />
      ) : loadingAlternatives ? (
        <Group justify="center" p="xl">
          <Loader />
        </Group>
      ) : rows.length === 0 ? (
        <Empty
          title={similarity ? 'No comparable instruments' : 'No instrument data'}
          text={
            similarity
              ? 'Refresh more comparable profiles, then retry.'
              : 'Sync the justETF catalog, load one by ticker or ISIN, or add one manually.'
          }
        />
      ) : (
        <Stack gap="sm">
          <div className="finder-table">
            <DataTable
              rows={visibleRows}
              columns={catalogColumns({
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
              })}
              rowKey={(item) => item.instrument.id}
              minWidth={880}
              compact
              stickyHeader
              sort={localSortKey}
              direction={localSortDir}
              onSort={(key, direction) => {
                setLocalSortKey(key);
                setLocalSortDir(direction);
              }}
              toolbar={
                <FinderToolbar
                  instruments={instruments}
                  filters={filters}
                  onChange={(next) => {
                    setFilters(next);
                    saveFilters(next);
                    setPage(1);
                  }}
                  visibleColumns={visibleColumns}
                  toggleColumn={toggleColumn}
                  count={matchingRows.length}
                  bounds={bounds}
                  avgTer={avgTer}
                />
              }
            />
          </div>

          <Group justify="space-between">
            <Group gap="xs">
              <Text size="sm" c="dimmed">
                Rows per page
              </Text>
              <Select
                size="xs"
                w={82}
                aria-label="Rows per page"
                value={String(pageSize)}
                data={['10', '25', '50', '100']}
                onChange={(value) => setPageSize(Number(value ?? 50))}
              />
            </Group>
            {bounds.pages > 1 && (
              <Pagination size="sm" total={bounds.pages} value={bounds.current} onChange={setPage} />
            )}
          </Group>
        </Stack>
      )}

      <InstrumentModal
        key={editing?.id ?? 'new'}
        opened={opened}
        close={() => setOpened(false)}
        instrument={editing}
        saved={async () => {
          setOpened(false);
          await reload({ refreshInstruments: true });
        }}
      />
      <CompareModal
        opened={compareModalOpened}
        onClose={() => setCompareModalOpened(false)}
        instruments={selectedCompareInstruments}
        onShowAlternatives={showAlternatives}
        onOpenDetail={onOpenDetail}
      />
      {confirmDeleteModal}
    </ViewShell>
  );
}
