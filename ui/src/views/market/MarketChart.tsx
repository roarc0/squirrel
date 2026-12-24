import { useMemo, useState } from 'react';
import { Badge, Group, Paper, SegmentedControl, Text } from '@mantine/core';
import { useElementSize } from '@mantine/hooks';

import type { InflationRange, MarketObservation } from './api';
import { chartGeometry, chartTickIndexes, filterChartRange, nearestChartIndex, type ChartRange } from '../../utils/visual';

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
  const [hovered, setHovered] = useState<number>();

  const relevantObservations = useMemo(() => {
    const codes = new Set(definitions.map(d => d.code));
    return observations.filter(obs => codes.has(obs.code));
  }, [definitions, observations]);

  const filteredObservations = useMemo(() => {
    return filterChartRange(relevantObservations, range as ChartRange);
  }, [relevantObservations, range]);

  const scaleValues = useMemo(() => {
    const vals = filteredObservations.map(obs => obs.value);
    return showZeroBaseline ? [...vals, 0] : vals;
  }, [filteredObservations, showZeroBaseline]);

  const { ref: containerRef, width: containerWidth } = useElementSize();
  const chartWidth = Math.max(600, Math.round(containerWidth || 760));
  const plotWidth = chartWidth - 94;

  if (scaleValues.length === 0) return null;

  const scale = chartGeometry(scaleValues, scaleValues, false, chartWidth);
  const dates = [...new Set(filteredObservations.map(obs => obs.observed_on))].sort();
  if (dates.length === 0) return null;

  const getX = (index: number) => (dates.length === 1 ? 74 + plotWidth / 2 : 74 + (index * plotWidth) / (dates.length - 1));
  const getY = (value: number) => 24 + ((scale.high - value) / (scale.high - scale.low)) * 196;

  const xPoints = dates.map((_, index) => ({ x: getX(index), y: 0 }));

  const series = definitions.map(definition => {
    const itemsMap = new Map(
      filteredObservations
        .filter(obs => obs.code === definition.code)
        .map(obs => [obs.observed_on, obs.value])
    );

    const points = dates
      .map((date, index) => {
        const value = itemsMap.get(date);
        if (value === undefined) return null;
        return { date, value, x: getX(index), y: getY(value) };
      })
      .filter((point): point is { date: string; value: number; x: number; y: number } => point !== null);

    return {
      ...definition,
      itemsMap,
      points,
    };
  });

  const hoverIndex = hovered === undefined ? undefined : Math.min(hovered, dates.length - 1);
  const hoverX = hoverIndex === undefined ? 0 : xPoints[hoverIndex].x;
  const hoverDate = hoverIndex === undefined ? undefined : dates[hoverIndex];
  const ticks = chartTickIndexes(dates.length);

  const formatDate = (date: string, full = false) => {
    const iso = date.length === 7 ? `${date}-01T00:00:00Z` : date.endsWith('Z') ? date : `${date}T00:00:00Z`;
    const parsed = new Date(iso);
    if (isNaN(parsed.getTime())) return date;
    return parsed.toLocaleDateString(undefined, full ? { month: 'long', year: 'numeric', timeZone: 'UTC' } : range === 'max' ? { year: 'numeric', timeZone: 'UTC' } : { month: 'short', year: '2-digit', timeZone: 'UTC' });
  };

  const zeroY = showZeroBaseline ? getY(0) : null;

  const formatValue = (val: number, unit = valueUnit) => {
    if (unit === 'bps') return `${val.toFixed(1)} bps`;
    if (unit === 'pt') return val.toLocaleString(undefined, { maximumFractionDigits: 1 });
    return `${val.toFixed(2)}${unit}`;
  };

  return (
    <Paper withBorder radius="lg" p="lg" ref={containerRef}>
      <Group justify="space-between" mb="sm">
        <Text fw={700}>{title}</Text>
        <SegmentedControl
          size="xs"
          value={range}
          onChange={val => setRange(val as InflationRange)}
          data={[{ label: '1Y', value: '1y' }, { label: '3Y', value: '3y' }, { label: '5Y', value: '5y' }, { label: 'Max', value: 'max' }]}
        />
      </Group>
      <Group gap="md" mb="xs" role="group" aria-label="Chart series">
        {definitions.map(item => (
          <Group gap={6} key={item.code}>
            <Badge circle color={item.color} size="xs" aria-hidden="true"> </Badge>
            <Text size="sm">{item.label}</Text>
          </Group>
        ))}
      </Group>
      <svg
        className="wealth-chart"
        viewBox={`0 0 ${chartWidth} 260`}
        role="img"
        tabIndex={0}
        aria-label={hoverDate ? `${formatDate(hoverDate, true)}: ${series.map(item => `${item.label} ${item.itemsMap.has(hoverDate) ? formatValue(item.itemsMap.get(hoverDate)!, item.unit) : 'N/A'}`).join(', ')}` : `${title} from ${formatDate(dates[0], true)} to ${formatDate(dates.at(-1)!, true)}.`}
        style={{ width: '100%', height: 260, display: 'block', cursor: 'crosshair' }}
        onPointerMove={event => {
          const bounds = event.currentTarget.getBoundingClientRect();
          setHovered(nearestChartIndex(((event.clientX - bounds.left) / bounds.width) * chartWidth, dates.length, chartWidth));
        }}
        onPointerLeave={() => setHovered(undefined)}
        onFocus={() => setHovered(current => current ?? dates.length - 1)}
        onBlur={() => setHovered(undefined)}
        onKeyDown={event => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
          event.preventDefault();
          setHovered(current => Math.min(dates.length - 1, Math.max(0, (current ?? dates.length - 1) + (event.key === 'ArrowLeft' ? -1 : 1))));
        }}
      >
        {/* Shaded Deflation Zone (< 0%) if zero baseline is active */}
        {showZeroBaseline && zeroY !== null && zeroY < 220 && (
          <rect x="74" y={zeroY} width={plotWidth} height={Math.max(0, Math.min(220 - zeroY, 196))} fill="var(--mantine-color-red-filled)" opacity="0.06" />
        )}
        {[0, 1, 2, 3, 4].map(index => {
          const ratio = index / 4;
          const y = 24 + ratio * 196;
          const value = scale.high - ratio * (scale.high - scale.low);
          if (showZeroBaseline && zeroY !== null && Math.abs(y - zeroY) < 8) return null;
          return (
            <g key={index}>
              <line x1="74" x2={chartWidth - 20} y1={y} y2={y} stroke="currentColor" opacity="0.12" />
              <text x="66" y={y + 4} textAnchor="end">{formatValue(value)}</text>
            </g>
          );
        })}
        {/* Explicit 0.0% Line & Axis Label */}
        {showZeroBaseline && zeroY !== null && zeroY >= 24 && zeroY <= 220 && (
          <g>
            <line x1="74" x2={chartWidth - 20} y1={zeroY} y2={zeroY} stroke="var(--mantine-color-red-6)" strokeDasharray="4 4" strokeWidth="1.5" opacity="0.75" />
            <text x="66" y={zeroY + 4} textAnchor="end" fill="var(--mantine-color-red-6)" style={{ fontWeight: 700 }}>0.0%</text>
          </g>
        )}
        {ticks.map(index => (
          <line key={index} x1={xPoints[index].x} x2={xPoints[index].x} y1="24" y2="220" stroke="currentColor" opacity="0.06" />
        ))}
        {series.map(item => {
          const polylinePoints = item.points.map(point => `${point.x},${point.y}`).join(' ');
          return (
            <g key={item.code}>
              <polyline points={polylinePoints} fill="none" stroke={`var(--mantine-color-${item.color}-5)`} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              {item.points.length <= 60 && item.points.map(point => (
                <circle key={point.date} cx={point.x} cy={point.y} r="2.5" fill="var(--mantine-color-body)" stroke={`var(--mantine-color-${item.color}-5)`} strokeWidth="1.5" />
              ))}
            </g>
          );
        })}
        {ticks.map(index => (
          <text key={index} x={xPoints[index].x} y="248" textAnchor={index === 0 ? 'start' : index === dates.length - 1 ? 'end' : 'middle'}>
            {formatDate(dates[index])}
          </text>
        ))}
        {hoverDate && (
          <>
            <line x1={hoverX} x2={hoverX} y1="24" y2="220" stroke="currentColor" strokeDasharray="4 4" opacity="0.5" />
            {series.map(item => {
              const val = item.itemsMap.get(hoverDate);
              if (val === undefined) return null;
              const y = getY(val);
              return <circle key={item.code} cx={hoverX} cy={y} r="5" fill="var(--mantine-color-body)" stroke={`var(--mantine-color-${item.color}-5)`} strokeWidth="2" />;
            })}
            <g transform={`translate(${hoverX > chartWidth - 220 ? hoverX - 202 : hoverX + 12}, 32)`} style={{ pointerEvents: 'none' }}>
              <rect width="190" height={24 + series.length * 22} rx="8" fill="var(--mantine-color-body)" stroke="currentColor" strokeOpacity="0.25" />
              <text x="12" y="20" style={{ fontWeight: 700 }}>{formatDate(hoverDate, true)}</text>
              {series.map((item, index) => {
                const val = item.itemsMap.get(hoverDate);
                return (
                  <g key={item.code}>
                    <line x1="12" x2="24" y1={42 + index * 20} y2={42 + index * 20} stroke={`var(--mantine-color-${item.color}-5)`} strokeWidth="2" />
                    <text x="30" y={46 + index * 20}>{item.label}: {val !== undefined ? formatValue(val, item.unit) : 'N/A'}</text>
                  </g>
                );
              })}
            </g>
          </>
        )}
      </svg>
    </Paper>
  );
}
