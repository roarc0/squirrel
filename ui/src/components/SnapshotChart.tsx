import { useId, useState, type PointerEvent, type ReactNode } from 'react';
import { Box, Button, Card, Group, NativeSelect, Paper, SegmentedControl, Stack, Text } from '@mantine/core';
import { useElementSize } from '@mantine/hooks';
import type { Snapshot } from '../api';
import { compactMoney, currencySymbol, money } from '../utils/format';
import { chartGeometry, filterChartRange, type ChartRange } from '../utils/visual';

const metrics = {
  total_minor: { label: 'Net worth', color: 'teal' },
  portfolio_minor: { label: 'Investments', color: 'blue' },
  invested_minor: { label: 'Invested', color: 'orange' },
  cash_minor: { label: 'Cash', color: 'cyan' },
};
type Series = { label: string; title?: string; color: string; values: (number | undefined)[]; dashed?: boolean };

export function SnapshotChart({ snapshots, children }: {
  snapshots: Snapshot[];
  children?: (shown: Snapshot[], history: Snapshot[]) => ReactNode;
}) {
  const investments = !!children;
  const [selected, setSelected] = useState<string>();
  const [range, setRange] = useState<ChartRange>('max');
  const [relative, setRelative] = useState(false);
  const currencies = [...new Set(snapshots.map(s => s.currency))].sort();
  if (!currencies.length) return null;
  const currency = selected && currencies.includes(selected) ? selected : currencies[0];
  const history = snapshots.filter(s => s.currency === currency).sort((a, b) => a.observed_on.localeCompare(b.observed_on));
  const shown = filterChartRange(history, range);
  const title = investments ? 'Investment history' : 'Wealth history';

  return (
    <Card withBorder className="section-card" radius="md">
      <div className="section-card-header">
        <div>
          <h2 className="section-card-title">{title}</h2>
          <Text size="xs" c="dimmed">{investments ? `All accounts · ${currency} · Excludes cash` : `Saved snapshots · ${currency}`}</Text>
        </div>
        <Group gap="xs">
          {currencies.length > 1 && <NativeSelect size="xs" aria-label="History currency" value={currency} data={currencies}
            onChange={event => setSelected(event.currentTarget.value)} />}
          {!investments && <SegmentedControl size="xs" value={relative ? 'pct' : 'abs'} onChange={v => setRelative(v === 'pct')}
            data={[{ label: currencySymbol(currency), value: 'abs' }, { label: '%', value: 'pct' }]} />}
          {history.length > 1 && <NativeSelect size="xs" aria-label="History range" value={range}
            data={['1w', '2w', '1m', '3m', '6m', '1y', '3y', '5y', { label: 'All dates', value: 'max' }]}
            onChange={event => setRange(event.currentTarget.value as ChartRange)} />}
        </Group>
      </div>
      {children ? children(shown, history) : (
        <SnapshotPlot title={title} rows={shown} relative={relative} emphasizeTotal
          lines={(Object.keys(metrics) as (keyof typeof metrics)[]).map(key => ({
            ...metrics[key], values: shown.map(s => key === 'invested_minor' && s.missing_basis ? undefined : s[key]), dashed: key === 'invested_minor',
          }))} />
      )}
      {shown.length === 1 && <Text mt={4} size="xs" c="dimmed">{history.length === 1
        ? 'Update balances on another day to see the trend.' : 'Only one snapshot in this range.'}</Text>}
    </Card>
  );
}

type PlotProps = {
  title: string;
  lines: Series[];
  relative?: boolean;
  percentage?: boolean;
  emphasizeTotal?: boolean;
  height?: number;
};

export function SnapshotPlot({ rows, ...plot }: PlotProps & { rows: Snapshot[] }) {
  return <SeriesPlot {...plot} currency={rows[0].currency} caption="Snapshot"
    labels={rows.map(s => s.observed_on)} dates={rows.map(s => Date.parse(s.observed_on))} />;
}

export function SeriesPlot({ title, labels, dates, currency, caption, lines, relative = false, percentage = false,
  emphasizeTotal = false, height: fixedHeight, onInspect, selected }: PlotProps & {
  labels: string[];
  dates?: number[];
  currency: string;
  caption: string;
  selected?: number;
  onInspect?: (index: number) => void;
}) {
  const gradient = useId();
  const tooltipId = useId();
  const [hidden, setHidden] = useState<string[]>([]);
  const [hovered, setHovered] = useState<string>();
  const { ref, width } = useElementSize();
  const height = fixedHeight ?? (width < 490 ? 174 : 232);
  const last = labels.length - 1;
  const hit = hovered ? labels.indexOf(hovered) : -1;
  const index = hit < 0 ? selected ?? last : hit;
  const date = labels[index];
  const dateLabel = (i: number) => dates ? new Date(labels[i] + 'T00:00:00').toLocaleDateString() : labels[i];
  const inspectIndex = (i: number) => {
    setHovered(labels[i]);
    onInspect?.(i);
  };
  const chartWidth = Math.max(240, Math.round(width));
  const legend = lines.map(line => {
    const base = line.values[0];
    const values = relative ? line.values.map(n => base && n !== undefined ? (n - base) * 100 / base : undefined) : line.values;
    const value = values[index];
    const amount = money(line.values[index], currency);
    const text = value === undefined ? (relative && !base ? 'No starting value' : '—')
      : relative ? `${value.toFixed(2)}% (${amount})` : percentage ? `${value.toFixed(1)}%` : amount;
    return { ...line, values, text };
  });
  const active = legend.filter(l => !hidden.includes(l.label));
  const scale = active.flatMap(l => l.values).filter(v => v !== undefined);
  const floorAtZero = !relative && scale.every(n => n >= 0);
  const series = scale.length ? active.map(line => ({
    ...line, ...chartGeometry(line.values.map(v => v ?? 0), scale, floorAtZero, chartWidth, { dates, height, max: percentage ? 100 : undefined }),
  })) : [];
  const axis = series[0];
  const inspect = (event: PointerEvent<SVGSVGElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - bounds.left) * chartWidth / bounds.width;
    const nearest = axis.points.reduce((best, point, i) =>
      Math.abs(point.x - x) < Math.abs(axis.points[best].x - x) ? i : best, 0);
    inspectIndex(nearest);
  };
  const anchor = axis?.points[index].x ?? 0;
  const tooltipPosition = anchor > chartWidth / 2
    ? (chartWidth < 560 ? { left: 0 } : { right: chartWidth - anchor + 14 })
    : (chartWidth < 560 ? { right: 0 } : { left: anchor + 14 });
  const total = emphasizeTotal && !relative && series.find(line => line.label === metrics.total_minor.label);
  return (
    <Stack gap={4} ref={ref}>
      <Group gap={6} style={{ order: emphasizeTotal ? 1 : undefined }} role="group" aria-label="Chart series">
        {legend.map(({ color, label, text, title }) => (
          <Button key={label} title={title} size="compact-xs" color={hidden.includes(label) ? 'gray' : color}
            variant={hidden.includes(label) ? 'subtle' : 'light'} aria-pressed={!hidden.includes(label)}
            leftSection={<Box w={10} h={2} bg={color + '.5'} />}
            onClick={() => setHidden(current => current.includes(label) ? current.filter(item => item !== label) : [...current, label])}>
            {label}{(!emphasizeTotal || labels.length === 1) && ` ${text}`}
          </Button>
        ))}
        <Text size="xs" c="dimmed" ml="auto">{caption} · {date}</Text>
      </Group>
      {labels.length < 2 ? null : !axis ? <Text size="xs" c="dimmed">{!active.length && lines.length ? 'Enable a series to show it.'
        : relative ? 'Percentage change requires a nonzero starting value.' : 'No recorded values for this series.'}</Text>
        : <Box pos="relative">
          <svg className="wealth-chart" viewBox={`0 0 ${chartWidth} ${height}`}
            role="img" tabIndex={0} style={{ cursor: 'crosshair', height, display: 'block' }}
            aria-label={`${title}, ${currency}, ${date}. ${active.map(l => l.label + ' ' + l.text).join(', ')}. Use arrow keys to inspect points.`}
            aria-describedby={hit >= 0 ? tooltipId : undefined}
            onPointerMove={inspect}
            onPointerDown={inspect}
            onFocus={() => setHovered(current => current ?? date)}
            onPointerLeave={event => { if (event.pointerType !== 'touch') setHovered(undefined); }}
            onBlur={() => setHovered(undefined)}
            onKeyDown={event => {
              if (event.key === 'Escape') setHovered(undefined);
              if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
              event.preventDefault();
              inspectIndex(Math.min(last, Math.max(0, index + (event.key === 'ArrowLeft' ? -1 : 1))));
            }}>
            {total && <>
              <defs>
                <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="var(--mantine-color-teal-5)" stopOpacity={0.28} />
                  <stop offset="100%" stopColor="var(--mantine-color-teal-5)" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <polygon points={`74,${height - 40} ${total.points.map(p => p.x + ',' + p.y).join(' ')} ${chartWidth - 20},${height - 40}`}
                fill={`url(#${gradient})`} />
            </>}
            {(floorAtZero && scale.every(v => v === 0) ? [3] : [0, 1, 2, 3]).map(i => {
              const y = 24 + i * (height - 64) / 3;
              const value = axis.high - i * (axis.high - axis.low) / 3;
              return <g key={i}>
                <line x1="74" x2={chartWidth - 20} y1={y} y2={y} stroke="currentColor" opacity="0.12" />
                <text x="66" y={y + 4} textAnchor="end">{relative || percentage ? value.toFixed(1) + '%' : compactMoney(value, currency)}</text>
              </g>;
            })}
            <line x1={anchor} x2={anchor} y1="24" y2={height - 40} stroke="currentColor" strokeDasharray="4 4" opacity="0.45" />
            {series.map(({ label, color, points, values, dashed }) => (
              <g key={label} stroke={`var(--mantine-color-${color}-5)`} strokeWidth="2">
                <path d={points.map((p, i) => values[i] === undefined ? '' :
                  `${values[i - 1] === undefined ? 'M' : 'L'}${p.x},${p.y}`).join(' ')} fill="none" strokeLinejoin="round"
                  strokeDasharray={dashed ? '6 4' : undefined} />
                {points.map((point, i) => values[i] !== undefined && <circle key={i} cx={point.x} cy={point.y} r={i === index ? 4 : labels.length > 40 ? 0 : 2} fill="var(--mantine-color-body)" />)}
              </g>
            ))}
            <text x="74" y={height - 12}>{dateLabel(0)}</text>
            <text x={chartWidth - 20} y={height - 12} textAnchor="end">{dateLabel(last)}</text>
          </svg>
          {hit >= 0 && (
            <Paper role="tooltip" id={tooltipId} withBorder radius="md" shadow="md" p="xs"
              style={{
                position: 'absolute', top: 4, pointerEvents: 'none', zIndex: 1, fontVariantNumeric: 'tabular-nums',
                width: 'max-content', maxWidth: 'min(100%, 266px)',
                ...tooltipPosition,
              }}>
              <Text size="xs" fw={650} mb={4}>{date} · {currency}</Text>
              {active.map(line => (
                <Group key={line.label} gap={6} wrap="nowrap" mt={3}>
                  <Box w={8} h={8} bg={line.color + '.5'} style={{ borderRadius: '50%', flexShrink: 0 }} />
                  <Text size="xs" mr="sm">{line.label}</Text>
                  <Text size="xs" ml="auto" ta="right" fw={650}>{line.text}</Text>
                </Group>
              ))}
            </Paper>
          )}
        </Box>}
    </Stack>
  );
}
