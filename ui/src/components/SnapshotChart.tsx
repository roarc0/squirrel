import { useState, type ReactNode } from 'react';
import { Box, Button, Card, Group, NativeSelect, SegmentedControl, Text } from '@mantine/core';
import { LineChart, type ChartZoom } from './LineChart';
import { SnapshotComparison } from './SnapshotComparison';
import type { Snapshot } from '../api';
import { compactMoney, currencySymbol, money } from '../utils/format';
import { seriesColor } from '../utils/userTheme';
import { filterChartRange, type ChartRange } from '../utils/visual';

const metrics = {
  total_minor: { label: 'Net worth', color: 'teal' },
  portfolio_minor: { label: 'Investments', color: 'blue' },
  invested_minor: { label: 'Invested', color: 'orange' },
  cash_minor: { label: 'Cash', color: 'cyan' },
};
type Series = { label: string; title?: string; color: string; values: (number | undefined)[]; dashed?: boolean };

export function SnapshotChart({
  snapshots,
  children,
}: {
  snapshots: Snapshot[];
  children?: (shown: Snapshot[], history: Snapshot[]) => ReactNode;
}) {
  const investments = !!children;
  const [selected, setSelected] = useState<string>();
  const [range, setRange] = useState<ChartRange>('max');
  const [relative, setRelative] = useState(false);
  const currencies = [...new Set(snapshots.map((s) => s.currency))].sort();
  if (!currencies.length) return null;
  const currency = selected && currencies.includes(selected) ? selected : currencies[0];
  const history = snapshots
    .filter((s) => s.currency === currency)
    .sort((a, b) => a.observed_on.localeCompare(b.observed_on));
  const shown = filterChartRange(history, range);
  const title = investments ? 'Investment history' : 'Wealth history';

  return (
    <Card withBorder className="section-card" radius="md">
      <div className="section-card-header">
        <div>
          <h2 className="section-card-title">{title}</h2>
          <Text size="xs" c="dimmed">
            {investments ? `All accounts · ${currency} · Excludes cash` : `Saved snapshots · ${currency}`}
          </Text>
        </div>
        <Group gap="xs">
          {currencies.length > 1 && (
            <NativeSelect
              size="xs"
              aria-label="History currency"
              value={currency}
              data={currencies}
              onChange={(event) => setSelected(event.currentTarget.value)}
            />
          )}
          {!investments && (
            <SegmentedControl
              size="xs"
              value={relative ? 'pct' : 'abs'}
              onChange={(v) => setRelative(v === 'pct')}
              data={[
                { label: currencySymbol(currency), value: 'abs' },
                { label: '%', value: 'pct' },
              ]}
            />
          )}
          {history.length > 1 && (
            <NativeSelect
              size="xs"
              aria-label="History range"
              value={range}
              data={['1w', '2w', '1m', '3m', '6m', '1y', '3y', '5y', { label: 'All dates', value: 'max' }]}
              onChange={(event) => setRange(event.currentTarget.value as ChartRange)}
            />
          )}
        </Group>
      </div>
      {children ? (
        children(shown, history)
      ) : (
        <SnapshotPlot
          title={title}
          rows={shown}
          relative={relative}
          emphasizeTotal
          compare="wealth"
          lines={(Object.keys(metrics) as (keyof typeof metrics)[]).map((key) => ({
            ...metrics[key],
            values: shown.map((s) => (key === 'invested_minor' && s.missing_basis ? undefined : s[key])),
            dashed: key === 'invested_minor',
          }))}
        />
      )}
      {shown.length === 1 && (
        <Text mt={4} size="xs" c="dimmed">
          {history.length === 1
            ? 'Update balances on another day to see the trend.'
            : 'Only one snapshot in this range.'}
        </Text>
      )}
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

export function SnapshotPlot({ rows, compare, isin, ...plot }: PlotProps & {
  rows: Snapshot[]; compare?:'wealth'|'investments'; isin?:string;
}) {
  const chart = (zoomControl?:ChartZoom) => <SeriesPlot
    {...plot}
    zoomControl={zoomControl}
    currency={rows[0].currency}
    caption="Snapshot"
    labels={rows.map(s => s.observed_on)}
    dates={rows.map(s => Date.parse(s.observed_on))}
  />;
  if (!compare) return chart();
  return <SnapshotComparison rows={rows} wealth={compare === 'wealth'} isin={isin}>
    {chart}
  </SnapshotComparison>;
}

export function SeriesPlot({
  title,
  labels,
  dates,
  currency,
  caption,
  lines,
  relative = false,
  percentage = false,
  emphasizeTotal = false,
  height: fixedHeight,
  onInspect,
  zoomControl,
  selected,
}: PlotProps & {
  labels: string[];
  dates?: number[];
  currency: string;
  caption: string;
  zoomControl?: ChartZoom;
  selected?: number;
  onInspect?: (index: number) => void;
}) {
  const [hidden, setHidden] = useState<string[]>([]);
  const legend = lines.map((line) => {
    const base = line.values[zoomControl?.range?.[0] ?? 0];
    const values = relative
      ? line.values.map((n) => (base && n !== undefined ? ((n - base) * 100) / base : undefined))
      : line.values;
    const format = (value: number, index: number) => {
      const amount = money(line.values[index], currency);
      return relative ? `${value.toFixed(2)}% (${amount})` : percentage ? `${value.toFixed(1)}%` : amount;
    };
    return {
      name: line.label,
      title: line.title,
      dashed: line.dashed,
      tone: line.color,
      color: seriesColor(line.color),
      values,
      format,
      fill: emphasizeTotal && !relative && line.label === metrics.total_minor.label,
    };
  });
  const active = legend.filter((l) => !hidden.includes(l.name));
  return (
    <LineChart
      title={title + ', ' + currency}
      caption={currency}
      labels={labels}
      dates={dates}
      lines={active}
      floor={!relative}
      height={fixedHeight}
      max={percentage ? 100 : undefined}
      zoomControl={zoomControl}
      onInspect={onInspect}
      selected={selected}
      format={(value) => (relative || percentage ? value.toFixed(1) + '%' : compactMoney(value, currency))}
      tick={(l) => (dates ? new Date(l + 'T00:00:00').toLocaleDateString() : l)}
      empty={
        !active.length && lines.length
          ? 'Enable a series to show it.'
          : relative
            ? 'Percentage change requires a nonzero starting value.'
            : undefined
      }
      legend={(index) => (
        <Group gap={6} style={{ order: emphasizeTotal ? 1 : undefined }} role="group" aria-label="Chart series">
          {legend.map(({ name, color, tone, title, values, format }) => (
            <Button
              key={name}
              title={title}
              size="compact-xs"
              color={hidden.includes(name) ? 'gray' : tone}
              variant={hidden.includes(name) ? 'subtle' : 'light'}
              aria-pressed={!hidden.includes(name)}
              leftSection={<Box w={10} h={2} bg={color} />}
              onClick={() =>
                setHidden((current) =>
                  current.includes(name) ? current.filter((item) => item !== name) : [...current, name],
                )
              }
            >
              {name}
              {(!emphasizeTotal || labels.length === 1) &&
                ' ' +
                  (values[index] === undefined
                    ? relative && !values[0]
                      ? 'No starting value'
                      : '—'
                    : format(values[index], index))}
            </Button>
          ))}
          <Text size="xs" c="dimmed" ml="auto">
            {caption} · {labels[index]}
          </Text>
        </Group>
      )}
    />
  );
}
