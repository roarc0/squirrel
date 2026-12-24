import { useMemo, useState } from 'react';
import { notifications } from '@mantine/notifications';
import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Card,
  Checkbox,
  Collapse,
  Group,
  NumberInput,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core';
import {
  IconBan,
  IconColumns,
  IconDeviceFloppy,
  IconFilter,
  IconFolder,
  IconInfoCircle,
  IconSearch,
  IconX,
} from '@tabler/icons-react';
import { type Instrument } from '../../api';
import { SavePresetModal, ManagePresetsModal } from '../../components/FilterPresetsModal';
import { instrumentLabels, label } from '../../utils/format';
import { getProfile } from '../../hooks/useProfile';
import { FacetFilterSelect, type FacetOption } from '../../components/FacetFilterSelect';
import {
  builtInPresets,
  defaultFilters,
  loadCustomPresets,
  parseSearchTerms,
  resolveInstrumentProvider,
  saveCustomPresets,
  type FilterPreset,
  type InstrumentFilters,
} from '../../utils/rankFilters';

export type InstrumentColumn =
  | 'ticker'
  | 'isin'
  | 'type'
  | 'issuer'
  | 'assetClass'
  | 'esg'
  | 'exposure'
  | 'policy'
  | 'replication'
  | 'ter'
  | 'size'
  | 'domicile'
  | 'currency'
  | 'inception'
  | 'tracking'
  | 'enriched'
  | 'score';
const instrumentColumns: { value: InstrumentColumn; label: string }[] = [
  { value: 'ticker', label: 'Ticker' },
  { value: 'isin', label: 'ISIN' },
  { value: 'type', label: 'Type' },
  { value: 'issuer', label: 'Issuer' },
  { value: 'assetClass', label: 'Asset class' },
  { value: 'esg', label: 'ESG / SRI' },
  { value: 'exposure', label: 'Exposure' },
  { value: 'policy', label: 'Policy' },
  { value: 'replication', label: 'Replication' },
  { value: 'ter', label: 'TER' },
  { value: 'size', label: 'Size' },
  { value: 'domicile', label: 'Domicile' },
  { value: 'currency', label: 'Currency' },
  { value: 'inception', label: 'Inception' },
  { value: 'tracking', label: 'Tracking' },
  { value: 'enriched', label: 'Last refreshed' },
  { value: 'score', label: 'Score' },
];

const defaultInstrumentColumns: InstrumentColumn[] = [
  'ticker',
  'type',
  'assetClass',
  'esg',
  'policy',
  'replication',
  'ter',
  'size',
  'enriched',
  'score',
];

export function savedInstrumentColumns(): InstrumentColumn[] {
  try {
    const raw =
      getProfile().instrument_columns_json ||
      (typeof localStorage !== 'undefined' ? localStorage.getItem('squirrel.instrumentColumns.v7') : null) ||
      (typeof localStorage !== 'undefined' ? localStorage.getItem('squirrel.instrumentColumns.v6') : null);
    if (!raw) return defaultInstrumentColumns;
    const saved = JSON.parse(raw) as string[];
    const valid = saved.filter((value): value is InstrumentColumn =>
      instrumentColumns.some((column) => column.value === value),
    );
    if (!valid.length) return defaultInstrumentColumns;
    if (!valid.includes('esg')) {
      const idx = valid.indexOf('assetClass');
      if (idx !== -1) valid.splice(idx + 1, 0, 'esg');
      else valid.push('esg');
    }
    return valid;
  } catch {
    return defaultInstrumentColumns;
  }
}
export function FinderToolbar({
  instruments,
  filters,
  onChange,
  visibleColumns,
  toggleColumn,
  count,
  bounds,
  avgTer,
}: {
  instruments: Instrument[];
  filters: InstrumentFilters;
  onChange: (filters: InstrumentFilters) => void;
  visibleColumns: InstrumentColumn[];
  toggleColumn: (column: InstrumentColumn) => void;
  count: number;
  bounds: { start: number; end: number };
  avgTer: number;
}) {
  const show = (column: InstrumentColumn) => visibleColumns.includes(column);
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [customPresets, setCustomPresets] = useState<FilterPreset[]>(loadCustomPresets);
  const [activePresetId, setActivePresetId] = useState<string>('');
  const [savePresetOpened, setSavePresetOpened] = useState(false);
  const [savePresetDefaultName, setSavePresetDefaultName] = useState('');
  const [managePresetsOpened, setManagePresetsOpened] = useState(false);
  const updateFiltersBatch = (patch: Partial<InstrumentFilters>) => onChange({ ...filters, ...patch });
  const updateFilter = <K extends keyof InstrumentFilters>(key: K, value: InstrumentFilters[K]) =>
    updateFiltersBatch({ [key]: value });
  const allPresets = useMemo(() => [...builtInPresets, ...customPresets], [customPresets]);
  const activePreset = allPresets.find((p) => p.id === activePresetId);
  const isPresetModified = activePreset ? JSON.stringify(activePreset.filters) !== JSON.stringify(filters) : false;

  const handleApplyPreset = (presetId: string | null) => {
    if (!presetId) {
      setActivePresetId('');
      return;
    }
    const found = allPresets.find((p) => p.id === presetId);
    if (found) {
      setActivePresetId(found.id);
      onChange(found.filters);
      notifications.show({
        color: 'teal',
        title: 'Preset applied',
        message: `Applied "${found.name}" filter preset.`,
      });
    }
  };

  const handleUpdateActivePreset = () => {
    if (!activePreset || activePreset.builtIn) return;
    const updated = customPresets.map((p) => (p.id === activePreset.id ? { ...p, filters: { ...filters } } : p));
    setCustomPresets(updated);
    saveCustomPresets(updated);
    notifications.show({
      color: 'teal',
      title: 'Preset updated',
      message: `Updated "${activePreset.name}" with current filter settings.`,
    });
  };

  const handleResetFilters = () => {
    onChange(defaultFilters);
    setActivePresetId('');
  };

  const handleSavePreset = (name: string) => {
    if (!name.trim()) return;
    const trimmed = name.trim();
    const existing = customPresets.find((p) => p.name.toLowerCase() === trimmed.toLowerCase());
    const newPreset: FilterPreset = {
      id: existing ? existing.id : `custom-${Date.now()}`,
      name: trimmed,
      builtIn: false,
      filters: { ...filters },
    };
    const updated = [...customPresets.filter((p) => p.name.toLowerCase() !== trimmed.toLowerCase()), newPreset];
    setCustomPresets(updated);
    saveCustomPresets(updated);
    setActivePresetId(newPreset.id);
    notifications.show({
      color: 'teal',
      title: 'Preset saved',
      message: `Filter preset "${trimmed}" saved.`,
    });
  };

  const handleDeleteCustomPreset = (presetId: string) => {
    const target = customPresets.find((p) => p.id === presetId);
    if (!target) return;
    const updated = customPresets.filter((p) => p.id !== presetId);
    setCustomPresets(updated);
    saveCustomPresets(updated);
    if (activePresetId === presetId) {
      setActivePresetId('');
    }
    notifications.show({
      color: 'gray',
      title: 'Preset deleted',
      message: `Filter preset "${target.name}" removed.`,
    });
  };

  const issuerOptions = useMemo(() => {
    const set = new Set<string>();
    for (const inst of instruments) {
      const p = resolveInstrumentProvider(inst);
      if (p) set.add(p);
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [instruments]);
  const domicileOptions = useMemo(
    () => [...new Set(instruments.flatMap((instrument) => (instrument.domicile ? [instrument.domicile] : [])))].sort(),
    [instruments],
  );
  const currencyOptions = useMemo(
    () => [...new Set(instruments.map((instrument) => instrument.fund_currency).filter(Boolean))].sort(),
    [instruments],
  );
  const standardAssetClasses = ['equity', 'bond', 'commodity', 'real_estate', 'monetary', 'crypto', 'mixed', 'other'];
  const assetClassOptions: FacetOption[] = useMemo(
    () =>
      Array.from(
        new Set([
          ...standardAssetClasses,
          ...instruments.flatMap((instrument) => (instrument.asset_class ? [instrument.asset_class] : [])),
        ]),
      )
        .sort()
        .map((value) => ({ value, label: label(value) })),
    [instruments],
  );

  const replicationOptions: FacetOption[] = [
    { value: 'physical_full', label: 'Physical full' },
    { value: 'physical_sampling', label: 'Physical sampling' },
    { value: 'synthetic', label: 'Synthetic' },
  ];
  const distributionOptions: FacetOption[] = [
    { value: 'accumulating', label: 'Accumulating' },
    { value: 'distributing', label: 'Distributing' },
  ];
  const strategyOptions: FacetOption[] = [
    { value: 'broad', label: 'Broad / Core' },
    { value: 'active', label: 'Active' },
    { value: 'esg', label: 'ESG / Screened' },
    { value: 'dividend', label: 'Dividend' },
    { value: 'factor', label: 'Factor' },
  ];

  const presetSelectOptions = [
    {
      group: 'Built-in Presets',
      items: builtInPresets.map((p) => ({ value: p.id, label: p.name })),
    },
    ...(customPresets.length > 0
      ? [
          {
            group: 'My Custom Presets',
            items: customPresets.map((p) => ({ value: p.id, label: p.name })),
          },
        ]
      : []),
  ];

  const activeBadges: { key: string; label: string; color: string; onRemove: () => void }[] = [];
  const { includes: searchIncludes, excludes: searchExcludes } = parseSearchTerms(filters.query, filters.excludeQuery);
  if (searchIncludes.length > 0) {
    activeBadges.push({
      key: 'search-includes',
      label: `Search: "${searchIncludes.join(' ')}"`,
      color: 'blue',
      onRemove: () => {
        const negTerms = filters.query
          .trim()
          .split(/\s+/)
          .filter((t) => (t.startsWith('-') || t.startsWith('!')) && t.length > 1);
        updateFilter('query', negTerms.join(' '));
      },
    });
  }
  if (searchExcludes.length > 0) {
    activeBadges.push({
      key: 'search-excludes',
      label: `Excl words: "${searchExcludes.join(', ')}"`,
      color: 'red',
      onRemove: () => {
        const posTerms = filters.query
          .trim()
          .split(/\s+/)
          .filter((t) => !(t.startsWith('-') || t.startsWith('!')));
        updateFiltersBatch({
          query: posTerms.join(' '),
          excludeQuery: '',
        });
      },
    });
  }

  const facets = [
    {
      key: 'assetClasses',
      exclude: 'excludeAssetClasses',
      title: 'Asset class',
      placeholder: 'All classes',
      options: assetClassOptions,
      searchable: true,
    },
    {
      key: 'distributions',
      exclude: 'excludeDistributions',
      title: 'Distribution policy',
      placeholder: 'Any (Acc & Dist)',
      options: distributionOptions,
      searchable: false,
    },
    {
      key: 'replications',
      exclude: 'excludeReplications',
      title: 'Replication',
      placeholder: 'Any method',
      options: replicationOptions,
      searchable: false,
    },
    {
      key: 'strategies',
      exclude: 'excludeStrategies',
      title: 'Strategy',
      placeholder: 'Any strategy',
      options: strategyOptions,
      searchable: false,
    },
    {
      key: 'issuers',
      exclude: 'excludeIssuers',
      title: 'Issuer / Provider',
      placeholder: 'All issuers',
      options: issuerOptions.map((i) => ({ value: i, label: i })),
      searchable: true,
    },
    {
      key: 'domiciles',
      exclude: 'excludeDomiciles',
      title: 'Domicile',
      placeholder: 'All domiciles',
      options: domicileOptions.map((d) => ({ value: d, label: d })),
      searchable: true,
    },
    {
      key: 'currencies',
      exclude: 'excludeCurrencies',
      title: 'Fund currency',
      placeholder: 'All currencies',
      options: currencyOptions.map((c) => ({ value: c, label: c })),
      searchable: true,
    },
    {
      key: 'types',
      exclude: 'excludeTypes',
      title: 'Instrument type',
      placeholder: 'All types',
      options: Object.entries(instrumentLabels).map(([val, itemLabel]) => ({ value: val, label: itemLabel })),
      searchable: false,
    },
  ] as const;
  const limits = [
    { key: 'minAge', title: 'Min age (years)', step: 1 },
    { key: 'maxTER', title: 'Max TER (%)', step: 0.05 },
    { key: 'minSize', title: 'Min size (€m)', step: 50 },
    { key: 'maxTrackingDiff', title: 'Max tracking diff (%)', step: 0.05 },
    { key: 'maxTrackingError', title: 'Max tracking error (%)', step: 0.05 },
  ] as const;
  for (const facet of facets)
    for (const key of [facet.key, facet.exclude]) {
      const values = filters[key];
      if (!values.length) continue;
      const excluded = key === facet.exclude;
      const names = values.map((v) => facet.options.find((o) => o.value === v)?.label ?? v);
      activeBadges.push({
        key,
        label: (excluded ? 'Exclude ' : '') + facet.title + ' · ' + names.join(', '),
        color: excluded ? 'red' : 'teal',
        onRemove: () => updateFilter(key, []),
      });
    }
  for (const { key, title } of limits)
    if (filters[key] !== '')
      activeBadges.push({
        key,
        label: title + ' · ' + filters[key],
        color: 'blue',
        onRemove: () => updateFilter(key, ''),
      });
  if (filters.esg) {
    activeBadges.push({
      key: 'esg',
      label: filters.esg === 'esg' ? 'ESG / SRI only' : 'Exclude ESG',
      color: 'green',
      onRemove: () => updateFilter('esg', ''),
    });
  }
  if (filters.ucits) {
    activeBadges.push({
      key: 'ucits',
      label: filters.ucits === 'true' ? 'UCITS only' : 'Non-UCITS only',
      color: 'green',
      onRemove: () => updateFilter('ucits', ''),
    });
  }
  if (filters.currencyHedged) {
    activeBadges.push({
      key: 'hedged',
      label: filters.currencyHedged === 'hedged' ? 'Hedged only' : 'Unhedged only',
      color: 'violet',
      onRemove: () => updateFilter('currencyHedged', ''),
    });
  }

  const activeFilterCount = activeBadges.length;
  return (
    <>
      <Stack gap="xs" mb="sm">
        <Group justify="space-between" align="center" wrap="wrap" gap="sm">
          <Group gap="xs" style={{ flex: 1, minWidth: 208 }}>
            <TextInput
              style={{ flex: 1, minWidth: 180 }}
              size="xs"
              aria-label="Search catalog"
              placeholder="Find by name, ticker or ISIN"
              value={filters.query}
              onChange={(e) => updateFilter('query', e.currentTarget.value)}
              leftSection={<IconSearch size={14} style={{ opacity: 0.6 }} />}
              rightSection={
                filters.query ? (
                  <ActionIcon
                    size="xs"
                    variant="subtle"
                    color="gray"
                    onClick={() => updateFilter('query', '')}
                    aria-label="Clear search"
                  >
                    <IconX size={11} />
                  </ActionIcon>
                ) : (
                  <Tooltip label='Tip: Type "-word" to exclude words, e.g. "msci -usa"' withArrow>
                    <Box style={{ cursor: 'help', display: 'flex', alignItems: 'center', opacity: 0.4 }}>
                      <IconInfoCircle size={12} />
                    </Box>
                  </Tooltip>
                )
              }
            />
          </Group>
          <Group gap="xs" align="center" wrap="wrap">
            <Select
              size="xs"
              w={138}
              aria-label="Load preset"
              placeholder="Load preset…"
              data={presetSelectOptions}
              value={activePresetId || null}
              onChange={handleApplyPreset}
              clearable
            />

            <Button
              size="xs"
              variant={filtersOpen ? 'filled' : 'light'}
              leftSection={<IconFilter size={14} />}
              aria-expanded={filtersOpen}
              onClick={() => setFiltersOpen((v) => !v)}
            >
              Filters{activeFilterCount ? ` (${activeFilterCount})` : ''}
            </Button>
            <Button
              size="xs"
              variant={columnsOpen ? 'filled' : 'light'}
              leftSection={<IconColumns size={14} />}
              aria-expanded={columnsOpen}
              onClick={() => setColumnsOpen((v) => !v)}
            >
              Columns
            </Button>
          </Group>
        </Group>

        {activeBadges.length > 0 && (
          <Group gap="xs" align="center" wrap="wrap">
            {activeBadges.map((badge) => (
              <Badge
                component="button"
                type="button"
                aria-label={'Remove ' + badge.label}
                key={badge.key}
                size="sm"
                variant="light"
                color={badge.color}
                style={{ cursor: 'pointer' }}
                rightSection="✕"
                onClick={badge.onRemove}
              >
                {badge.label}
              </Badge>
            ))}
            <Button size="compact-xs" variant="subtle" color="gray" onClick={handleResetFilters}>
              Clear all
            </Button>
          </Group>
        )}

        <Collapse expanded={filtersOpen}>
          <Card withBorder padding="sm" radius="md">
            <Group gap="xs" mb="xs">
              {' '}
              {activePreset && !activePreset.builtIn && isPresetModified ? (
                <Group gap={4}>
                  <Button
                    size="xs"
                    color="teal"
                    variant="filled"
                    leftSection={<IconDeviceFloppy size={14} />}
                    onClick={handleUpdateActivePreset}
                  >
                    Update preset
                  </Button>
                  <Button
                    size="xs"
                    variant="default"
                    onClick={() => {
                      setSavePresetDefaultName(`${activePreset.name} (Copy)`);
                      setSavePresetOpened(true);
                    }}
                  >
                    Save copy
                  </Button>
                </Group>
              ) : (
                <Button
                  size="xs"
                  variant="light"
                  leftSection={<IconDeviceFloppy size={14} />}
                  onClick={() => {
                    setSavePresetDefaultName(activePreset ? `${activePreset.name} (Copy)` : '');
                    setSavePresetOpened(true);
                  }}
                >
                  Save preset
                </Button>
              )}
              <Button
                size="xs"
                variant="subtle"
                color="gray"
                leftSection={<IconFolder size={14} />}
                onClick={() => setManagePresetsOpened(true)}
              >
                Presets ({customPresets.length})
              </Button>
            </Group>
            <SimpleGrid cols={{ base: 1, sm: 2, md: 3, lg: 4 }} spacing="xs" verticalSpacing="xs">
              <TextInput
                label="Exclude words"
                size="xs"
                placeholder="Exclude words (e.g. usa)…"
                value={filters.excludeQuery || ''}
                onChange={(e) => updateFilter('excludeQuery', e.currentTarget.value)}
                leftSection={<IconBan size={13} color="var(--mantine-color-red-6)" />}
                rightSection={
                  filters.excludeQuery ? (
                    <ActionIcon
                      size="xs"
                      variant="subtle"
                      color="gray"
                      onClick={() => updateFilter('excludeQuery', '')}
                      aria-label="Clear excluded words"
                    >
                      <IconX size={11} />
                    </ActionIcon>
                  ) : null
                }
              />

              {facets.map((f) => (
                <FacetFilterSelect
                  key={f.key}
                  label={f.title}
                  placeholder={f.placeholder}
                  options={f.options}
                  include={filters[f.key]}
                  exclude={filters[f.exclude]}
                  searchable={f.searchable}
                  onChange={(inc, exc) => updateFiltersBatch({ [f.key]: inc, [f.exclude]: exc })}
                />
              ))}
              <Select
                size="xs"
                label="ESG screening"
                placeholder="Any"
                clearable
                data={[
                  { value: 'esg', label: 'ESG / SRI only' },
                  { value: 'non_esg', label: 'Exclude ESG (Traditional)' },
                ]}
                value={filters.esg || null}
                onChange={(val) => updateFilter('esg', val ?? '')}
              />
              <Select
                size="xs"
                label="Currency hedged"
                placeholder="Any"
                clearable
                data={[
                  { value: 'hedged', label: 'Hedged only' },
                  { value: 'unhedged', label: 'Unhedged only' },
                ]}
                value={filters.currencyHedged || null}
                onChange={(val) => updateFilter('currencyHedged', val ?? '')}
              />
              <Select
                size="xs"
                label="UCITS status"
                placeholder="Any status"
                clearable
                data={[
                  { value: 'true', label: 'UCITS only' },
                  { value: 'false', label: 'Non-UCITS only' },
                ]}
                value={filters.ucits || null}
                onChange={(val) => updateFilter('ucits', val ?? '')}
              />
              {limits.map(({ key, title, step }) => (
                <NumberInput
                  key={key}
                  size="xs"
                  label={title}
                  placeholder="Any"
                  min={0}
                  step={step}
                  decimalScale={step < 1 ? 2 : undefined}
                  value={filters[key]}
                  onChange={(v) => updateFilter(key, v)}
                />
              ))}
            </SimpleGrid>
          </Card>
        </Collapse>

        {columnsOpen && (
          <Card withBorder padding="sm">
            <Group gap="lg">
              {instrumentColumns.map((column) => (
                <Checkbox
                  key={column.value}
                  label={column.label}
                  checked={show(column.value)}
                  onChange={() => toggleColumn(column.value)}
                />
              ))}
            </Group>
          </Card>
        )}

        <Group justify="space-between" align="center" mt={2}>
          <Text size="xs" c="dimmed">
            Showing {count ? bounds.start + 1 : 0}–{bounds.end} of {count} instruments
            {avgTer > 0 ? ` · Avg TER ${avgTer.toFixed(2)}%` : ''}
          </Text>
          {activePreset && (
            <Badge size="xs" variant="outline" color={isPresetModified ? 'yellow' : 'blue'}>
              Preset: {activePreset.name} {isPresetModified ? '(modified)' : ''}
            </Badge>
          )}
        </Group>
      </Stack>{' '}
      <SavePresetModal
        opened={savePresetOpened}
        onClose={() => setSavePresetOpened(false)}
        initialName={savePresetDefaultName}
        matchingCount={count}
        onSave={handleSavePreset}
      />
      <ManagePresetsModal
        opened={managePresetsOpened}
        onClose={() => setManagePresetsOpened(false)}
        customPresets={customPresets}
        activePresetId={activePresetId}
        currentFilters={filters}
        onApplyPreset={handleApplyPreset}
        onUpdatePreset={(updated) => {
          setCustomPresets(updated);
          saveCustomPresets(updated);
        }}
        onDeletePreset={handleDeleteCustomPreset}
      />
    </>
  );
}
