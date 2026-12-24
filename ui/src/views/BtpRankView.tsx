import { useState, useEffect, useMemo, useRef } from 'react';
import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Alert,
  Anchor,
  Group,
  Pagination,
  Paper,
  SegmentedControl,
  Select,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core';
import {
  IconRefresh,
  IconSearch,
  IconStar,
  IconStarFilled,
  IconEye,
  IconDownload,
} from '@tabler/icons-react';

import { listBtps, refreshBtps, toggleStarBtp, type BtpBond } from '../api';
import { setBtpStarredInProfile } from '../hooks/useProfile';
import { Chip, ISINBadge } from '../components/Chip';
import { DataTable, type DataColumn } from '../components/DataTable';
import { SectionHeader } from '../components/SectionHeader';
import { ViewShell } from '../components/ViewShell';
import { BtpTimeline } from './BtpTimeline';
import { annualCoupon, couponLabel, matchesForTarget, position, priceLabel, ranked, recentSnapshot, timestamp, withinTarget, type Target } from './btpRank';
import { BtpDetailModal } from './BtpDetailModal';
import { exportToCSV } from '../utils/exportCsv';


const BOND_TYPE_OPTIONS = [
  { value: '', label: 'All types' },
  { value: 'Fixed', label: 'Fixed (TF, FX and Green)' },
  { value: 'ZeroCoupon', label: 'Zero Coupon (CTZ / Strip)' },
  { value: 'Più', label: 'BTP Più' },
  { value: 'Valore', label: 'BTP Valore (Step-Up Retail)' },
  { value: 'Valore Insieme', label: 'Valore Insieme (single coupon)' },
  { value: 'Other', label: 'Other / unverified' },
  { value: 'Italia', label: 'BTP Italia (Italian inflation)' },
  { value: 'Inflation', label: 'BTP€i (euro area inflation)' },
  { value: 'Floating', label: 'Floating (CCT / Variabile)' },
  { value: 'Futura', label: 'BTP Futura' },
];

function sortValue(b: BtpBond, key: string) {
  switch (key) {
    case 'bond': return b.name;
    case 'type': return b.bond_type;
    case 'expiry': return b.expiry_date.split('/').reverse().join('');
    case 'coupon': return annualCoupon(b);
    case 'price': return b.price || undefined;
    case 'duration': return b.analytics_available ? b.duration_mod : undefined;
    case 'total_return': return b.analytics_available ? b.total_return_net : undefined;
    case 'ytm_net': return b.analytics_available ? b.ytm_net : undefined;
    case 'score': return ranked(b) ? b.score : undefined;
  }
}

function tierColor(tier: string): string {
  switch (tier) {
    case 'S':
      return 'teal';
    case 'A':
      return 'green';
    case 'B':
      return 'blue';
    case 'C':
      return 'yellow';
    case 'D':
      return 'orange';
    default:
      return 'red';
  }
}

export function BtpRankView({ canRefresh }: { canRefresh: boolean }) {
  const [btps, setBtps] = useState<BtpBond[]>([]);
  const [refreshing, setRefreshing] = useState(true);
  const loading = useRef(false);
  const [error, setError] = useState('');
  const [lastUpdated, setLastUpdated] = useState('');

  const [selectedIsin, setSelectedIsin] = useState('');
  const openBond = (b: BtpBond) => setSelectedIsin(b.isin);

  // Filters & Sorting
  const [search, setSearch] = useState('');
  const [bondType, setBondType] = useState<string>('');
  const [viewTab, setViewTab] = useState<'all' | 'starred'>('all');
  const [target, setTarget] = useState<Target>({ axis: 'years', value: 5 });
  const [limit, setLimit] = useState(true);

  const [sortKey, setSortKey] = useState<string>('');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // Reset pagination on filter or sort change
  useEffect(() => {
    setPage(1);
  }, [search, bondType, viewTab, target, limit, sortKey, sortDir]);

  async function load(refresh: boolean) {
    if (loading.current) return;
    loading.current = true;
    setRefreshing(true);
    setError('');
    try {
      if (refresh) await refreshBtps();
      let res = await listBtps();
      if (!refresh && canRefresh && !res.btps.some(b => b.snapshot_at)) {
        setBtps(res.btps);
        setLastUpdated(res.lastUpdated);
        await refreshBtps();
        res = await listBtps();
      }
      setBtps(res.btps);
      setLastUpdated(res.lastUpdated);
      setPage(1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      loading.current = false;
      setRefreshing(false);
    }
  }

  useEffect(() => { void load(false); }, []);

  const handleToggleStar = async (isin: string, currentStarred: boolean) => {
    try {
      const nextStarred = await toggleStarBtp(isin, !currentStarred);
      setBtpStarredInProfile(isin, nextStarred);
      setBtps(prev =>
        prev.map(b => (b.isin === isin ? { ...b, is_starred: nextStarred } : b))
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  const selection = useMemo(() => {
    const query = search.trim().toLowerCase();
    return btps.filter(b => (!bondType || b.bond_type === bondType) && (viewTab === 'all' || b.is_starred) &&
      (!query || b.isin.toLowerCase().includes(query) || b.name.toLowerCase().includes(query)));
  }, [btps, search, bondType, viewTab]);
  const comparable = selection.filter(ranked);
  const filtered = limit ? selection.filter(b => withinTarget(b, target)) : selection;
  const snapshot = btps.find(b => b.snapshot_at)?.snapshot_at ?? '';
  const now = Date.now();
  const stale = !recentSnapshot(snapshot, now);
  const matches = matchesForTarget(filtered, target, now);
  // The slider must keep its full range even when the cutoff hides later bonds.
  const furthest = Math.max(0, ...btps.map(b => position(b, target.axis)).filter(Number.isFinite));
  const maxTarget = target.axis === 'maturity' ? Math.max(new Date().getFullYear() + 10, furthest)
    : Math.ceil(Math.max(10, furthest) / 5) * 5;
  const sortedBtps = sortKey ? filtered.toSorted((a, b) => {
    const left = sortValue(a, sortKey), right = sortValue(b, sortKey);
    if (left == null || right == null) return Number(left == null) - Number(right == null);
    const cmp = typeof left === 'string' ? left.localeCompare(String(right)) : left - Number(right);
    return sortDir === 'asc' ? cmp : -cmp;
  }) : [...matches, ...filtered.filter(b => !matches.includes(b))];

  const totalPages = Math.ceil(sortedBtps.length / pageSize) || 1;
  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * pageSize;
  const paginatedBtps = sortedBtps.slice(startIndex, startIndex + pageSize);
  const starredCount = btps.filter(b => b.is_starred).length;

  const columns: DataColumn<BtpBond>[] = [
    {
      key: 'star',
      label: '',
      render: btp => (
        <Tooltip
          label={btp.is_starred ? 'Remove from starred' : 'Star this BTP'}
          withArrow
        >
          <ActionIcon
            variant="subtle" disabled={refreshing}
            color={btp.is_starred ? 'yellow' : 'gray'}
            aria-label={btp.is_starred ? 'Remove from starred' : 'Star this BTP'}
            onClick={() => void handleToggleStar(btp.isin, btp.is_starred)}
          >
            {btp.is_starred ? (
              <IconStarFilled size={16} />
            ) : (
              <IconStar size={16} />
            )}
          </ActionIcon>
        </Tooltip>
      ),
    },
    {
      key: 'bond',
      label: 'Bond & ISIN',
      sortable: true,
      render: btp => (
        <Stack gap={2}>
          <Anchor component="button" ta="left" fw={700} size="sm" onClick={() => openBond(btp)}>
            {btp.name}
          </Anchor>
          <Group gap={6} align="center">
            <ISINBadge isin={btp.isin} />
            {matches.includes(btp) && <Badge size="xs" color="teal">Match #{matches.indexOf(btp) + 1}</Badge>}
            {btp.is_starred && (
              <Badge size="xs" color="yellow" variant="light">
                Starred
              </Badge>
            )}
          </Group>
        </Stack>
      ),
    },
    {
      key: 'type',
      label: 'Type',
      sortable: true,
      render: btp => <Chip>{btp.bond_type}</Chip>,
    },
    {
      key: 'price',
      label: 'Price / 100',
      sortable: true,
      align: 'right',
      render: btp => (
        <Stack gap={0}><Text fw={650}>{priceLabel(btp)}</Text>
          {btp.price > 0 && !btp.snapshot_at && <Text size="xs" c="dimmed">Undated</Text>}</Stack>
      ),
    },
    {
      key: 'coupon',
      label: 'Current coupon',
      sortable: true,
      align: 'right',
      render: btp => (
        <Text size="sm">{couponLabel(btp)}</Text>
      ),
    },
    {
      key: 'expiry',
      label: 'Maturity',
      sortable: true,
      align: 'right',
      render: btp => (
        <Stack gap={1} align="flex-end">
          <Text size="sm" fw={600}>
            {btp.expiry_date}
          </Text>
          <Text size="xs" c="dimmed">
            {btp.maturity_years.toFixed(1)} yrs
          </Text>
        </Stack>
      ),
    },
    {
      key: 'duration',
      label: 'Mod. Duration',
      sortable: true,
      align: 'right',
      render: btp => !btp.analytics_available ? <Text size="xs" c="dimmed" title={btp.analytics_note}>Unavailable</Text> : (
        <Stack gap={1} align="flex-end">
          <Text size="sm">{btp.duration_mod.toFixed(2)}</Text>
          <Text size="xs" c="dimmed">
            {btp.rate_hike_impact.toFixed(1)}% / +1 pp
          </Text>
        </Stack>
      ),
    },
    {
      key: 'ytm_net',
      label: 'Net YTM',
      sortable: true,
      align: 'right',
      render: btp => !btp.analytics_available ? <Text size="xs" c="dimmed" title={btp.analytics_note}>Unavailable</Text> : (
        <Stack gap={1} align="flex-end">
          <Text fw={750} c="teal" size="sm">
            {btp.ytm_net.toFixed(2)}%
          </Text>
          <Text size="xs" c="dimmed">
            Gross {btp.ytm_gross.toFixed(2)}%
          </Text>
        </Stack>
      ),
    },
    {
      key: 'total_return',
      label: 'Total Net Return',
      sortable: true,
      align: 'right',
      render: btp => btp.analytics_available
        ? <Text size="sm" fw={600}>{btp.total_return_net.toFixed(1)}%</Text>
        : <Text size="xs" c="dimmed" title={btp.analytics_note}>Unavailable</Text>,
    },
    {
      key: 'score',
      label: 'Market score',
      sortable: true,
      align: 'right',
      render: btp => !ranked(btp) ? <Text size="xs" c="dimmed">Unranked</Text> : (
        <Group gap={6} justify="end" align="center">
          <Badge color={tierColor(btp.tier_rank)} variant="filled" size="md">
            Tier {btp.tier_rank}
          </Badge>
          <Text fw={800} size="sm">
            {btp.score.toFixed(1)}
          </Text>
        </Group>
      ),
    },
    {
      key: 'action',
      label: '',
      align: 'right',
      render: btp => (
        <Tooltip label="Inspect bond details" withArrow>
          <ActionIcon aria-label="Inspect bond details" color="blue" variant="light" onClick={() => openBond(btp)}>
            <IconEye size={16} />
          </ActionIcon>
        </Tooltip>
      ),
    },
  ];

  return (
    <ViewShell error={error} onCloseError={() => setError('')}>
      <SectionHeader
        title="BTP Rank"
        subtitle={btps.length ? `${btps.length} listings · ${btps.filter(b => b.price > 0).length} priced · ${btps.filter(b => b.snapshot_at).length} dated · ${btps.filter(ranked).length} ranked` : 'Italian government bonds on MOT'}
        actions={
          <Group gap="xs">
            <Button
              disabled={!sortedBtps.length} leftSection={<IconDownload size={16} />}
              variant="light"
              color="gray"
              onClick={() =>
                exportToCSV('btp_rank_catalog', sortedBtps, [
                  { key: 'isin', label: 'ISIN' },
                  { key: 'name', label: 'Bond Name' },
                  { key: 'bond_type', label: 'Type' },
                  { key: 'price', label: 'Price per 100', getValue: b => b.price || '' },
                  { key: 'snapshot_at', label: 'Price snapshot' },
                  { key: 'scraped_at', label: 'Fetched' },
                  { key: 'period_coupon', label: 'MOT period coupon %' },
                  { key: 'match', label: `Rank for ${target.axis} ${target.value}`, getValue: b => matches.indexOf(b) + 1 || '' },
                  { key: 'coupon', label: 'Current annual coupon % (real for indexed)', getValue: annualCoupon },
                  { key: 'expiry_date', label: 'Maturity Date' },
                  { key: 'maturity_years', label: 'Maturity (Years)' },
                  { key: 'duration_mod', label: 'Mod Duration', getValue: b => b.analytics_available ? b.duration_mod : '' },
                  { key: 'duration_mac', label: 'Macaulay duration', getValue: b => b.analytics_available ? b.duration_mac : '' },
                  { key: 'rate_hike_impact', label: 'Price change % for +1 pp', getValue: b => b.analytics_available ? b.rate_hike_impact : '' },
                  { key: 'ytm_gross', label: 'Gross YTM %', getValue: b => b.analytics_available ? b.ytm_gross : '' },
                  { key: 'total_return_gross', label: 'Total Gross Return %', getValue: b => b.analytics_available ? b.total_return_gross : '' },
                  { key: 'ytm_net', label: 'Net YTM %', getValue: b => b.analytics_available ? b.ytm_net : '' },
                  { key: 'total_return_net', label: 'Total Net Return %', getValue: b => b.analytics_available ? b.total_return_net : '' },
                  { key: 'score', label: 'Market score v2', getValue: b => ranked(b) ? b.score : '' },
                  { key: 'tier_rank', label: 'Tier' },
                  { key: 'analytics_note', label: 'Calculation assumptions / availability' },
                ])
              }
            >
              Export CSV
            </Button>
            {canRefresh && <Button
              leftSection={<IconRefresh size={16} />}
              color="blue"
              loading={refreshing}
              onClick={() => void load(true)}
            >
              {refreshing ? 'Loading BTPs…' : 'Refresh BTPs'}
            </Button>}
          </Group>
        }
      />

      {lastUpdated && <Group gap={4} mt={-16}>
        <Text size="xs" c="dimmed"><Anchor size="xs" href="https://www.rendimenti.it/btp" target="_blank" rel="noreferrer">Price snapshot</Anchor> {timestamp(snapshot)}.</Text>
        <Text size="xs" c="dimmed"><Anchor size="xs" href="https://www.borsaitaliana.it/borsa/obbligazioni/mot/btp/lista.html?lang=it" target="_blank" rel="noreferrer">MOT listings</Anchor> fetched {timestamp(lastUpdated)}. Individual trades may be older.</Text>
      </Group>}
      {btps.length > 0 && stale && <Alert color="orange">Prices are undated or over 96 hours old. Suggestions are paused until a recent snapshot is available.</Alert>}
      {!btps.length && <Text c="dimmed">{refreshing ? 'Loading bond listings and prices…' : canRefresh ? 'Refresh BTPs to load the catalog.' : 'An administrator needs to refresh the catalog.'}</Text>}
      {btps.length > 0 && <>
        <Paper p="xs" radius="lg" withBorder>
          <Group justify="space-between" align="center" wrap="wrap" gap="xs">
            <Group gap="xs" wrap="nowrap" style={{ flex: '1 1 300px' }}>
              <TextInput
                aria-label="Search bonds" placeholder="Name or ISIN"
                leftSection={<IconSearch size={16} />}
                value={search}
                onChange={e => setSearch(e.currentTarget.value)}
                w={{ base: '50%', sm: 240 }}
              />
              <Select
                aria-label="Bond type" data={BOND_TYPE_OPTIONS}
                value={bondType}
                onChange={val => setBondType(val ?? '')}
                w={{ base: '45%', sm: 220 }}
                placeholder="Bond Type"
              />
            </Group>

            <SegmentedControl
              value={viewTab}
              onChange={val => setViewTab(val as 'all' | 'starred')}
              data={[
                { label: `All BTPs (${btps.length})`, value: 'all' },
                { label: `Starred (${starredCount})`, value: 'starred' },
              ]}
            />
          </Group>
        </Paper>

        <BtpTimeline bonds={comparable} matches={matches} target={target} stale={stale}
          max={maxTarget} limit={limit} onLimitChange={setLimit} onOpen={openBond}
          onChange={next => { setTarget(next); setSortKey(''); }} />

        <Box>
          <Group justify="space-between" mb="xs">
            <Text fw={700}>Bond catalog · {filtered.length}</Text>
            {sortKey ? <Button size="xs" variant="subtle" onClick={() => setSortKey('')}>Show matches first</Button>
              : <Text size="xs" c="dimmed">Matches first, then market score</Text>}
          </Group>
          <details style={{ marginBottom: 12 }}>
            <summary style={{ cursor: 'pointer', fontSize: 'var(--mantine-font-size-sm)' }}>How ranking works</summary>
            <Text size="sm" c="dimmed" mt="xs">Matches are within half a year of the target or in the selected calendar year. The cutoff hides bonds above target from the table, suggestions and CSV. They stay on the chart in gray. The highest estimated annual net yield at the snapshot price wins. Ties favor the closest match, then ISIN. A dated price, known payments, positive net yield and duration, and more than 0.1 years to maturity are required.</Text>
            <Text size="sm" c="dimmed" mt={4}>Estimates use the settlement date, accrued interest and 12.5% tax on coupons and positive gains. Retail schedules exclude loyalty bonuses and early redemption rights. Open a bond for its payment terms. Inflation-linked issues stay outside the nominal ranking.</Text>
            <Text size="sm" c="dimmed" mt={4}>The price snapshot records when the provider read the market. Check the bid, ask and last trade on MOT, especially for strips. No trade volume or spread adjustment is included.</Text>
            <Text size="sm" c="dimmed" mt={4}>Market score v2 compares the whole catalog independently of your target. Weights out of 90 are net yield 40, yield above the fitted curve 25, duration 10, maturity and type 10, and price relative to par 5. The result is scaled to 100. Missing curve data gets neutral points. This score does not measure trading volume or credit quality.</Text>
          </details>
          {!filtered.length && <Text c="dimmed">No bonds match these filters.</Text>}
          <DataTable
            rows={paginatedBtps}
            columns={columns}
            rowKey={b => b.isin}
            minWidth={1100}
            compact
            stickyHeader
            sort={sortKey}
            direction={sortDir}
            onSort={(key, dir) => {
              setSortKey(key);
              setSortDir(dir);
            }}
          />
          <Group justify="space-between" mt="md" align="center">
            <Group gap="xs">
              <Text size="sm" c="dimmed">Rows per page</Text>
              <Select
                size="xs"
                w={82}
                aria-label="Rows per page"
                value={String(pageSize)}
                data={['10', '20', '50', '100']}
                onChange={val => {
                  setPageSize(Number(val ?? 20));
                  setPage(1);
                }}
              />
              <Text size="sm" c="dimmed">
                Showing {sortedBtps.length > 0 ? startIndex + 1 : 0}–{Math.min(startIndex + pageSize, sortedBtps.length)} of {sortedBtps.length} BTPs
              </Text>
            </Group>
            {totalPages > 1 && (
              <Pagination size="sm" total={totalPages} value={currentPage} onChange={setPage} />
            )}
          </Group>
        </Box>

      </>}
      <BtpDetailModal
        btp={btps.find(b => b.isin === selectedIsin) ?? null}
        onClose={() => setSelectedIsin('')}
      />
    </ViewShell>
  );
}
