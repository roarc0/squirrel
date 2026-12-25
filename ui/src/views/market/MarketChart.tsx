import { useMemo } from 'react';
import { useLocalStorage } from '@mantine/hooks';
import { Group, Paper, SegmentedControl, Text } from '@mantine/core';
import { LineChart } from '../../components/LineChart';

import type { MarketObservation } from './api';
import { seriesColor } from '../../utils/userTheme';
import { filterChartRange } from '../../utils/visual';

const ranges = ['1y', '3y', '5y', 'max'] as const;
const rangeOptions = ranges.map(value => ({ value, label: value === 'max' ? 'Max' : value.toUpperCase() }));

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
}: {
  title: string;
  definitions: SeriesDefinition[];
  observations: MarketObservation[];
  showZeroBaseline?: boolean;
  valueUnit?: string;
}) {
  const [stored, setRange] = useLocalStorage({
    key: `squirrel.marketChartRange.${title.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
    defaultValue: 'max', getInitialValueInEffect: false,
    serialize: value => value, deserialize: value => value ?? 'max',
  });
  const range = ranges.find(value => value === stored) ?? 'max';

  const relevantObservations = useMemo(() => {
    const codes = new Set(definitions.map((d) => d.code));
    return observations.filter((obs) => codes.has(obs.code));
  }, [definitions, observations]);

  const filteredObservations = useMemo(() => {
    return filterChartRange(relevantObservations, range);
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
          aria-label={title + ' range'}
          onChange={setRange}
          data={rangeOptions}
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
