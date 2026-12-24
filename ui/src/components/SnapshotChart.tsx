import { useState, type ReactNode } from 'react';
import { Box, Button, Card, Group, NativeSelect, SegmentedControl, Stack, Text } from '@mantine/core';
import { useElementSize } from '@mantine/hooks';
import type { Snapshot } from '../api';
import { compactMoney, currencySymbol, money } from '../utils/format';
import { chartGeometry, filterChartRange, type ChartRange } from '../utils/visual';

const metrics = {
  total_minor: { label: 'Total', color: 'teal' },
  portfolio_minor: { label: 'Investment value', color: 'blue' },
  invested_minor: { label: 'Invested', color: 'orange' },
  cash_minor: { label: 'Cash', color: 'cyan' },
};
type Series = { label: string; title?: string; color: string; values: (number | undefined)[]; dashed?: boolean };

export function SnapshotChart({ snapshots, defaultCurrency, children }: {
  snapshots: Snapshot[];
  defaultCurrency?: string;
  children?: (shown: Snapshot[], history: Snapshot[]) => ReactNode;
}) {
  const investments = !!children;
  const [selected, setSelected] = useState(defaultCurrency);
  const [range, setRange] = useState<ChartRange>('max');
  const [relative, setRelative] = useState(false);
  const currencies = [...new Set(snapshots.map(s => s.currency))].sort();
  if (!currencies.length) return null;
  const currency = selected && currencies.includes(selected) ? selected : currencies[0];
  const history = snapshots.filter(s => s.currency === currency).sort((a, b) => a.observed_on.localeCompare(b.observed_on));
  const shown = filterChartRange(history, range);
  const title = investments ? 'Investment history' : 'Wealth Evolution';

  return (
    <Card withBorder className="section-card" radius="md">
      <div className="section-card-header">
        <div>
          <h2 className="section-card-title">{title}</h2>
          <Text size="xs" c="dimmed">All accounts · {currency} · {investments ? 'Excludes cash' : 'Includes cash'}</Text>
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
        <SnapshotPlot title={title} rows={shown} relative={relative}
          lines={(Object.keys(metrics) as (keyof typeof metrics)[]).map(key => ({
            ...metrics[key], values: shown.map(s => s[key]), dashed: key === 'invested_minor',
          }))} />
      )}
      {shown.length === 1 && <Text mt={4} size="xs" c="dimmed">{history.length === 1
        ? 'Save another snapshot to see the trend.' : 'Only one snapshot in this range.'}</Text>}
    </Card>
  );
}

export function SnapshotPlot({ title, rows, lines, relative = false, percentage = false, height = 260 }: {
  title: string;
  rows: Snapshot[];
  lines: Series[];
  relative?: boolean;
  percentage?: boolean;
  height?: number;
}) {
  const [hidden, setHidden] = useState<string[]>([]);
  const [hovered, setHovered] = useState<string>();
  const { ref, width } = useElementSize();
  const currency = rows[0].currency;
  const dates = rows.map(s => Date.parse(s.observed_on));
  const last = rows.length - 1;
  const hit = rows.findIndex(s => s.observed_on === hovered);
  const index = hit < 0 ? last : hit;
  const date = rows[index].observed_on;
  const dateLabel = (i: number) => new Date(rows[i].observed_on + 'T00:00:00').toLocaleDateString();
  const chartWidth = Math.max(240, Math.round(width));
  const legend = lines.map(line => {
    const base = line.values[0];
    const values = relative ? line.values.map(n => base && n !== undefined ? (n - base) * 100 / base : undefined) : line.values;
    const value = values[index];
    const amount = money(line.values[index], currency);
    const text = value === undefined ? (relative ? 'No starting value' : '—')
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
  return (
    <Stack gap={4} ref={ref}>
      <Group gap={6} role="group" aria-label="Chart series">
        {legend.map(({ color, label, text, title }) => (
          <Button key={label} title={title} size="compact-xs" color={hidden.includes(label) ? 'gray' : color}
            variant={hidden.includes(label) ? 'subtle' : 'light'} aria-pressed={!hidden.includes(label)}
            leftSection={<Box w={10} h={2} bg={color + '.5'} />}
            onClick={() => setHidden(current => current.includes(label) ? current.filter(item => item !== label) : [...current, label])}>
            {label} {text}
          </Button>
        ))}
        <Text size="xs" c="dimmed" ml="auto">Snapshot · {date}</Text>
      </Group>
      {rows.length < 2 ? null : !axis ? <Text size="xs" c="dimmed">{!active.length && lines.length ? 'Enable a series to show it.'
        : relative ? 'Percentage change requires a nonzero starting value.' : 'No recorded values for this series.'}</Text>
        : <svg className="wealth-chart" viewBox={`0 0 ${chartWidth} ${height}`}
          role="img" tabIndex={0} style={{ cursor: 'crosshair', height }}
          aria-label={`${title}, ${currency}, ${date}. ${active.map(l => l.label + ' ' + l.text).join(', ')}. Use arrow keys to inspect snapshots.`}
          onPointerMove={event => {
            const bounds = event.currentTarget.getBoundingClientRect();
            const x = (event.clientX - bounds.left) * chartWidth / bounds.width;
            setHovered(rows[axis.points.reduce((best, point, i) => Math.abs(point.x - x) < Math.abs(axis.points[best].x - x) ? i : best, 0)].observed_on);
          }}
          onPointerLeave={() => setHovered(undefined)}
          onBlur={() => setHovered(undefined)}
          onKeyDown={event => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            event.preventDefault();
            setHovered(rows[Math.min(last, Math.max(0, index + (event.key === 'ArrowLeft' ? -1 : 1)))].observed_on);
          }}>
          {[0, 1, 2, 3].map(i => {
            const y = 24 + i * (height - 64) / 3;
            const value = axis.high - i * (axis.high - axis.low) / 3;
            return <g key={i}>
              <line x1="74" x2={chartWidth - 20} y1={y} y2={y} stroke="currentColor" opacity="0.12" />
              <text x="66" y={y + 4} textAnchor="end">{relative || percentage ? value.toFixed(1) + '%' : compactMoney(value, currency)}</text>
            </g>;
          })}
          <line x1={axis.points[index].x} x2={axis.points[index].x} y1="24" y2={height - 40} stroke="currentColor" strokeDasharray="4 4" opacity="0.45" />
          {series.map(({ label, color, points, values, dashed }) => (
            <g key={label} stroke={`var(--mantine-color-${color}-5)`} strokeWidth="2">
              <path d={points.map((p, i) => values[i] === undefined ? '' :
                `${values[i - 1] === undefined ? 'M' : 'L'}${p.x},${p.y}`).join(' ')} fill="none" strokeLinejoin="round"
                strokeDasharray={dashed ? '6 4' : undefined} />
              {points.map((point, i) => values[i] !== undefined && <circle key={i} cx={point.x} cy={point.y} r={i === index ? 4 : 2} fill="var(--mantine-color-body)" />)}
            </g>
          ))}
          <text x="74" y={height - 12}>{dateLabel(0)}</text>
          <text x={chartWidth - 20} y={height - 12} textAnchor="end">{dateLabel(last)}</text>
        </svg>}
    </Stack>
  );
}
