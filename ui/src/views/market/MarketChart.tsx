import { useMemo, useState } from 'react';
import { Group, Paper, SegmentedControl, Text } from '@mantine/core';
import { LineChart } from '../../components/LineChart';

import type { InflationRange, MarketObservation } from './api';
import { seriesColor } from '../../utils/userTheme';
import { filterChartRange, type ChartRange } from '../../utils/visual';

type SeriesDefinition = {
  code: string;
  label: string;
  color: string;
  unit?: string;
};

export function MarketChart({
  title,
  definitions,
  observations,
  showZeroBaseline = false,
  valueUnit = '%',
  defaultRange = 'max',
  chartKey,
}: {
  title: string;
  definitions: SeriesDefinition[];
  observations: MarketObservation[];
  showZeroBaseline?: boolean;
  valueUnit?: string;
  defaultRange?: InflationRange;
  chartKey?: string;
}) {
  const key = `squirrel.marketChartRange.${chartKey || title.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
  const [range, setRangeState] = useState<InflationRange>(() => {
    if (typeof localStorage !== 'undefined') {
      try {
        const stored = localStorage.getItem(key);
        if (stored && ['1y', '3y', '5y', 'max'].includes(stored)) {
          return stored as InflationRange;
        }
      } catch {}
    }
    return defaultRange;
  });

  const setRange = (val: InflationRange) => {
    setRangeState(val);
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(key, val);
      } catch {}
    }
  };

  const relevantObservations = useMemo(() => {
    const codes = new Set(definitions.map((d) => d.code));
    return observations.filter((obs) => codes.has(obs.code));
  }, [definitions, observations]);

  const filteredObservations = useMemo(() => {
    return filterChartRange(relevantObservations, range as ChartRange);
  }, [relevantObservations, range]);

  const dates = [...new Set(filteredObservations.map((obs) => obs.observed_on))].sort();
  if (!dates.length) return null;

  const formatValue = (val: number, unit = valueUnit) => {
    if (unit === 'bps') return `${val.toFixed(1)} bps`;
    if (unit === 'pt') return val.toLocaleString(undefined, { maximumFractionDigits: 1 });
    return `${val.toFixed(2)}${unit}`;
  };

  return (
    <Paper withBorder className="section-card" p="md">
      <Group justify="space-between" mb="sm">
        <Text fw={700}>{title}</Text>
        <SegmentedControl
          size="xs"
          value={range}
          onChange={(val) => setRange(val as InflationRange)}
          data={[
            { label: '1Y', value: '1y' },
            { label: '3Y', value: '3y' },
            { label: '5Y', value: '5y' },
            { label: 'Max', value: 'max' },
          ]}
        />
      </Group>
      <LineChart
        title={title}
        labels={dates}
        dates={dates.map(Date.parse)}
        format={formatValue}
        shadeNegative={showZeroBaseline}
        lines={definitions.map((item) => {
          const values = new Map(
            filteredObservations.filter((obs) => obs.code === item.code).map((obs) => [obs.observed_on, obs.value]),
          );
          return {
            name: item.label,
            color: seriesColor(item.color),
            values: dates.map((d) => values.get(d)),
            format: (value: number) => formatValue(value, item.unit),
          };
        })}
      />
    </Paper>
  );
}
