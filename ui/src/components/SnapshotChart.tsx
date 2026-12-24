import { useState } from 'react';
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
type Metric = keyof typeof metrics;
const positions: Metric[] = ['portfolio_minor', 'invested_minor'];
const wealth: Metric[] = ['total_minor', ...positions, 'cash_minor'];

export function SnapshotChart({ snapshots, defaultCurrency, investments = false }: {
  snapshots: Snapshot[];
  defaultCurrency?: string;
  investments?: boolean;
}) {
  const keys = investments ? positions : wealth;
  const [selected, setSelected] = useState(defaultCurrency);
  const [range, setRange] = useState<ChartRange>('max');
  const [visible, setVisible] = useState(keys);
  const [hovered, setHovered] = useState<number>();
  const [relative, setRelative] = useState(false);
  const { ref, width } = useElementSize();
  const currencies = [...new Set(snapshots.map(s => s.currency))].sort();
  if (!currencies.length) return null;
  const currency = selected && currencies.includes(selected) ? selected : currencies[0];
  const history = snapshots.filter(s => s.currency === currency).sort((a, b) => a.observed_on.localeCompare(b.observed_on));
  const shown = filterChartRange(history, range);
  const dates = shown.map(s => Date.parse(s.observed_on));
  const last = shown.length - 1;
  const index = Math.min(hovered ?? last, last);
  const chartWidth = Math.max(240, Math.round(width));
  const height = investments ? 158 : 260;
  const title = investments ? 'Investment history' : 'Wealth Evolution';
  const lines = keys.map(key => {
    const base = shown[0][key];
    const values = relative && base === 0 ? [] : shown.map(s => relative ? (s[key] - base) * 100 / base : s[key]);
    const amount = money(shown[index][key], currency);
    const text = relative ? (values.length ? `${values[index].toFixed(2)}% (${amount})` : 'No starting value') : amount;
    return { key, ...metrics[key], values, text };
  });
  const active = lines.filter(line => visible.includes(line.key) && line.values.length);
  const scale = active.flatMap(line => line.values);
  const series = active.map(line => ({
    ...line, ...chartGeometry(line.values, scale, !relative, chartWidth, { dates, height }),
  }));
  const axis = series[0];
  const date = shown[index].observed_on;
  const dateLabel = (i: number) => new Date(shown[i].observed_on + 'T00:00:00').toLocaleDateString();

  return (
    <Card withBorder className="section-card" radius="md">
      <div className="section-card-header">
        <div>
          <h2 className="section-card-title">{title}</h2>
          <Text size="xs" c="dimmed">All accounts · {currency} · {investments ? 'Excludes cash' : 'Includes cash'}</Text>
        </div>
        <Group gap="xs">
          {currencies.length > 1 && <NativeSelect size="xs" aria-label="History currency" value={currency} data={currencies}
            onChange={event => { setSelected(event.currentTarget.value); setHovered(undefined); }} />}
          {!investments && <SegmentedControl size="xs" value={relative ? 'pct' : 'abs'} onChange={v => setRelative(v === 'pct')}
            data={[{ label: currencySymbol(currency), value: 'abs' }, { label: '%', value: 'pct' }]} />}
          {history.length > 1 && <NativeSelect size="xs" aria-label="History range" value={range}
            data={['1w', '2w', '1m', '3m', '6m', '1y', '3y', '5y', { label: 'All dates', value: 'max' }]}
            onChange={event => { setRange(event.currentTarget.value as ChartRange); setHovered(undefined); }} />}
        </Group>
      </div>
      <Stack gap={4} ref={ref}>
        <Group gap={6} role="group" aria-label="Chart series">
          {lines.map(({ key, color, label, text }) => (
            <Button key={key} size="compact-xs" color={visible.includes(key) ? color : 'gray'}
              variant={visible.includes(key) ? 'light' : 'subtle'} aria-pressed={visible.includes(key)}
              leftSection={<Box w={10} h={2} bg={color + '.5'} />}
              onClick={() => setVisible(current => current.includes(key) ? current.filter(item => item !== key) : [...current, key])}>
              {label} {text}
            </Button>
          ))}
          <Text size="xs" c="dimmed" ml="auto">Snapshot · {date}</Text>
        </Group>
        {shown.length === 1 ? <Text size="xs" c="dimmed">{history.length === 1
          ? 'Save another snapshot to see the trend.' : 'Only one snapshot in this range.'}</Text>
        : !axis ? <Text size="xs" c="dimmed">{visible.length ? 'Percentage change requires a nonzero starting value.' : 'Enable a series to show it.'}</Text>
        : <svg className="wealth-chart" viewBox={`0 0 ${chartWidth} ${height}`}
          role="img" tabIndex={0} style={{ cursor: 'crosshair', height }}
          aria-label={`${title}, ${currency}, ${date}. ${active.map(l => l.label + ' ' + l.text).join(', ')}. Use arrow keys to inspect snapshots.`}
          onPointerMove={event => {
            const bounds = event.currentTarget.getBoundingClientRect();
            const x = (event.clientX - bounds.left) * chartWidth / bounds.width;
            setHovered(axis.points.reduce((best, point, i) => Math.abs(point.x - x) < Math.abs(axis.points[best].x - x) ? i : best, 0));
          }}
          onPointerLeave={() => setHovered(undefined)}
          onBlur={() => setHovered(undefined)}
          onKeyDown={event => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            event.preventDefault();
            setHovered(Math.min(last, Math.max(0, index + (event.key === 'ArrowLeft' ? -1 : 1))));
          }}>
          {[0, 1, 2, 3].map(i => {
            const y = 24 + i * (height - 64) / 3;
            const value = axis.high - i * (axis.high - axis.low) / 3;
            return <g key={i}>
              <line x1="74" x2={chartWidth - 20} y1={y} y2={y} stroke="currentColor" opacity="0.12" />
              <text x="66" y={y + 4} textAnchor="end">{relative ? value.toFixed(1) + '%' : compactMoney(value, currency)}</text>
            </g>;
          })}
          <line x1={axis.points[index].x} x2={axis.points[index].x} y1="24" y2={height - 40} stroke="currentColor" strokeDasharray="4 4" opacity="0.45" />
          {series.map(({ key, color, points }) => (
            <g key={key} stroke={`var(--mantine-color-${color}-5)`} strokeWidth="2">
              <polyline points={points.map(p => p.x + ',' + p.y).join(' ')} fill="none" strokeLinejoin="round"
                strokeDasharray={key === 'invested_minor' ? '6 4' : undefined} />
              {points.map((point, i) => <circle key={i} cx={point.x} cy={point.y} r={i === index ? 4 : 2} fill="var(--mantine-color-body)" />)}
            </g>
          ))}
          <text x="74" y={height - 12}>{dateLabel(0)}</text>
          <text x={chartWidth - 20} y={height - 12} textAnchor="end">{dateLabel(last)}</text>
        </svg>}
      </Stack>
    </Card>
  );
}
