import { useId, useMemo, useState, type PointerEvent } from 'react';
import { Box, Button, Group, Paper, Stack, Text } from '@mantine/core';
import { useElementSize } from '@mantine/hooks';
import { chartGeometry, chartTickIndexes, nearestChartIndex } from '../utils/visual';

export type PlotLine = {
  name: string;
  title?: string;
  tone?: string;
  legendValue?: (index: number) => string;
  color: string;
  values: (number | undefined)[];
  dashed?: boolean;
  fill?: boolean;
  format?: (value: number, index: number) => string;
};

export type ChartZoom = { range?: [number,number]; change:(next?:[number,number]) => void };

type Props = {
  zoomControl?: ChartZoom;
  title: string;
  labels: string[];
  dates?: number[];
  lines: PlotLine[];
  format: (value: number) => string;
  legend?: { caption: string; below: boolean };
  caption?: string;
  height?: number;
  floor?: boolean;
  max?: number;
  shadeNegative?: boolean;
  selected?: number;
  onInspect?: (index: number) => void;
  interval?: { start: number; end: number };
  empty?: string;
};

function Swatch({ line }: { line: PlotLine }) {
  return <Box w={14} style={{ borderTop: `2px ${line.dashed ? 'dashed' : 'solid'} ${line.color}`, flexShrink: 0 }} />;
}

// Zoom only crops the display. Keep returns, contribution dates and selected indices on the original timeline.
export function LineChart(props: Props) {
  const { labels, interval } = props;
  const [hidden, setHidden] = useState<string[]>([]);
  return (
    <Plot
      key={[labels[0], labels.at(-1), labels.length, interval?.start, interval?.end].join('/')}
      {...props}
      hidden={hidden}
      toggle={name => setHidden(current => current.includes(name)
        ? current.filter(item => item !== name) : [...current, name])}
    />
  );
}

function Plot({
  title,
  labels,
  dates,
  lines: series,
  hidden,
  toggle,
  format,
  legend,
  caption,
  height,
  floor,
  max,
  shadeNegative,
  selected,
  zoomControl,
  onInspect,
  interval,
  empty,
}: Props & { hidden: string[]; toggle: (name: string) => void }) {
  const id = useId();
  const { ref, width } = useElementSize();
  const w = Math.max(230, Math.round(width || 600));
  const h = height ?? (w < 490 ? 190 : 252);
  const lines = useMemo(() => series.filter(line => !hidden.includes(line.name)), [series, hidden]);
  const [hover, setHover] = useState<number>();
  const [drag, setDrag] = useState<{ index: number; x: number }>();
  const [localZoom, setLocalZoom] = useState<[number, number]>();
  const zoom = zoomControl ? zoomControl.range : localZoom;
  const setZoom = zoomControl?.change ?? setLocalZoom;
  const [start, end] = zoom ?? [0, labels.length - 1];
  const index = Math.max(start, Math.min(end, hover ?? selected ?? end));
  const local = index - start;
  const plots = useMemo(() => {
    const visible = lines.map((line) => ({ ...line, values: line.values.slice(start, end + 1) }));
    let minValue = Infinity,
      maxValue = -Infinity;
    for (const line of visible)
      for (const v of line.values)
        if (v !== undefined) {
          minValue = Math.min(minValue, v);
          maxValue = Math.max(maxValue, v);
        }
    if (!Number.isFinite(minValue)) return [];
    const scale = shadeNegative ? [minValue, maxValue, 0] : [minValue, maxValue];
    const times = dates?.slice(start, end + 1);
    return visible.map((line) => {
      const geo = chartGeometry(
        line.values.map((v) => v ?? 0),
        scale,
        !!floor && minValue >= 0,
        w,
        { dates: times, height: h, max },
      );
      const path = geo.points
        .map((p, i) =>
          line.values[i] === undefined ? '' : (line.values[i - 1] === undefined ? 'M' : 'L') + p.x + ',' + p.y,
        )
        .join(' ');
      return { ...line, ...geo, path };
    });
  }, [lines, dates, start, end, w, h, floor, max, shadeNegative]);
  const axis = plots[0];
  const anchor = axis?.points[local]?.x ?? 0;
  const active = hover !== undefined;
  const valueText = lines.map((line) => {
    const v = line.values[index];
    return v === undefined ? '—' : (line.format?.(v, index) ?? format(v));
  });
  const locate = (event: PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) * w) / rect.width;
    if (!dates) return start + nearestChartIndex(x, end - start + 1, w);
    return (
      start +
      axis.points.reduce((best, p, i) => (Math.abs(p.x - x) < Math.abs(axis.points[best].x - x) ? i : best), 0)
    );
  };
  const inspect = (i: number) => {
    setHover(i);
    onInspect?.(i);
  };
  const clear = () => {
    setHover(undefined);
    setDrag(undefined);
  };
  const reset = () => {
    clear();
    setZoom(undefined);
  };
  const x = (i: number) => axis.points[Math.max(0, Math.min(end - start, i - start))].x;
  const zero = axis ? 24 + ((h - 64) * axis.high) / (axis.high - axis.low) : 0;
  const grid = axis
    ? Array.from({ length: h < 220 ? 4 : 5 }, (_, i) => {
        const ratio = i / (h < 220 ? 3 : 4);
        return { y: 24 + ratio * (h - 64), label: format(axis.high - ratio * (axis.high - axis.low)) };
      })
    : [];
  const ticks = chartTickIndexes(axis?.points ?? [], w < 380 ? 2 : w < 560 ? 3 : 5);
  const band = drag && active ? { start: Math.min(drag.index, index), end: Math.max(drag.index, index) } : interval;
  return (
    <Stack gap={4} ref={ref}>
      <Group gap={6} justify={legend ? 'start' : 'center'} style={{ order: legend?.below ? 1 : undefined }}
        role="group" aria-label="Chart series">
        {series.map((line) => {
          const visible = !hidden.includes(line.name);
          const value = line.legendValue?.(index);
          return (
            <Button
              key={line.name}
              title={line.title}
              size="compact-xs"
              color={visible ? line.tone ?? 'gray' : 'gray'}
              variant={visible ? 'light' : 'subtle'}
              aria-pressed={visible}
              leftSection={<Swatch line={line} />}
              styles={{
                root: { maxWidth: '100%', height: 'auto', minHeight: 24 },
                label: { whiteSpace: 'normal', overflowWrap: 'anywhere' },
              }}
              onClick={() => toggle(line.name)}
            >
              {line.name}{value && ' ' + value}
            </Button>
          );
        })}
        {legend && <Text size="xs" c="dimmed" ml="auto">{legend.caption} · {labels[index]}</Text>}
      </Group>
      {zoom && (
        <Group justify="space-between">
          <Text size="xs">
            {labels[start]} → {labels[end]}
          </Text>
          <Button size="compact-xs" variant="light" onClick={reset}>
            Reset zoom
          </Button>
        </Group>
      )}
      {labels.length < 2 && legend ? null : !axis ? (
        <Text size="xs" c="dimmed">
          {series.length && !lines.length ? 'Enable a series to show it.' : empty ?? 'No recorded values for this range.'}
        </Text>
      ) : (
        <Box pos="relative">
          <svg
            className="wealth-chart"
            viewBox={`0 0 ${w} ${h}`}
            preserveAspectRatio="none"
            style={{ height: h, display: 'block', touchAction: 'pan-y', userSelect: 'none', cursor: 'crosshair' }}
            role="img"
            tabIndex={0}
            aria-label={`${title}, ${labels[index]}. ${lines.map((l, i) => l.name + ' ' + valueText[i]).join(', ')}. Use arrow keys to inspect points, Home or End for the first or last. Drag to zoom, double-click or Escape to reset.`}
            aria-describedby={active ? id : undefined}
            onPointerDown={(event) => {
              if (event.button !== 0 || !event.isPrimary) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              const i = locate(event);
              setDrag({ index: i, x: event.clientX });
              inspect(i);
            }}
            onPointerMove={(event) => {
              if (event.isPrimary) inspect(locate(event));
            }}
            onPointerUp={(event) => {
              if (!drag || !event.isPrimary) return;
              const i = locate(event);
              if (Math.abs(event.clientX - drag.x) > 10 && i !== drag.index) {
                setZoom([Math.min(i, drag.index), Math.max(i, drag.index)]);
                clear();
              } else setDrag(undefined);
            }}
            onPointerCancel={clear}
            onPointerLeave={(event) => {
              if (event.pointerType !== 'touch' && !drag) clear();
            }}
            onDoubleClick={reset}
            onFocus={() => setHover((current) => current ?? index)}
            onBlur={clear}
            onKeyDown={(event) => {
              if (event.key === 'Escape') reset();
              if (event.key === 'Home' || event.key === 'End') {
                event.preventDefault();
                inspect(event.key === 'Home' ? start : end);
              }
              if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                event.preventDefault();
                inspect(Math.max(start, Math.min(end, index + (event.key === 'ArrowLeft' ? -1 : 1))));
              }
            }}
          >
            {shadeNegative && zero < h - 40 && (
              <rect
                x={74}
                y={zero}
                width={w - 94}
                height={h - 40 - zero}
                fill="var(--mantine-color-red-filled)"
                opacity={0.06}
              />
            )}
            {grid.map(({ y, label }, i) => (
              <g key={i}>
                <line x1={74} x2={w - 20} y1={y} y2={y} stroke="currentColor" opacity={0.12} />
                {label !== grid[i + 1]?.label && (
                  <text x={66} y={y + 4} textAnchor="end">
                    {label}
                  </text>
                )}
              </g>
            ))}
            {zero > 24 && zero < h - 40 && (
              <line
                x1={74}
                x2={w - 20}
                y1={zero}
                y2={zero}
                stroke="currentColor"
                strokeDasharray="4 4"
                opacity={0.5}
              />
            )}
            {band && band.start <= end && band.end >= start && (
              <rect
                x={x(band.start)}
                width={Math.max(2, x(band.end) - x(band.start))}
                y={24}
                height={h - 64}
                fill="var(--mantine-primary-color-filled)"
                opacity={0.24}
              />
            )}
            {plots.map((line, j) => (
              <g key={j}>
                {line.fill && line.values.every((v) => v !== undefined) && (
                  <>
                    <defs>
                      <linearGradient id={id + 'fill' + j} x1="0" x2="0" y1="0" y2="1">
                        <stop offset="0%" stopColor={line.color} stopOpacity={0.27} />
                        <stop offset="100%" stopColor={line.color} stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <path
                      d={line.path + ' L' + x(end) + ',' + (h - 40) + ' L' + x(start) + ',' + (h - 40) + ' Z'}
                      fill={'url(#' + id + 'fill' + j + ')'}
                    />
                  </>
                )}
                <path
                  d={line.path}
                  stroke={line.color}
                  strokeWidth={2}
                  fill="none"
                  strokeLinejoin="round"
                  strokeDasharray={line.dashed ? '6 4' : undefined}
                />
                {line.points.length <= 40 &&
                  line.points.map(
                    (p, i) =>
                      line.values[i] !== undefined && <circle key={i} cx={p.x} cy={p.y} r={2} fill={line.color} />,
                  )}
                {(active || legend) && line.values[local] !== undefined && (
                  <circle
                    cx={anchor}
                    cy={line.points[local].y}
                    r={4}
                    stroke={line.color}
                    strokeWidth={2}
                    fill="var(--mantine-color-body)"
                  />
                )}
              </g>
            ))}
            {(active || legend) && (
              <line
                x1={anchor}
                x2={anchor}
                y1={24}
                y2={h - 40}
                stroke="currentColor"
                strokeDasharray="4 4"
                opacity={0.5}
              />
            )}
            {ticks.map((i) => (
              <text
                key={i}
                x={x(start + i)}
                y={h - 13}
                textAnchor={i === 0 && w >= 260 ? 'start' : i === end - start ? 'end' : 'middle'}
              >
                {labels[start + i]}
              </text>
            ))}
          </svg>
          {active && (
            <Paper
              role="tooltip"
              id={id}
              withBorder
              radius="md"
              shadow="md"
              p="xs"
              style={{
                position: 'absolute',
                top: 3,
                pointerEvents: 'none',
                zIndex: 1,
                fontVariantNumeric: 'tabular-nums',
                width: 'max-content',
                maxWidth: 'min(100%, 266px)',
                ...(anchor > w / 2 ? { left: 0 } : { right: 0 }),
              }}
            >
              <Text size="xs" fw={650}>
                {labels[index]}
                {caption && ' · ' + caption}
              </Text>
              {lines.map((line, i) => (
                <Group key={i} gap={6} wrap="nowrap" mt={3}>
                  <Swatch line={line} />
                  <Text size="xs" style={{ display: 'flex', flex: 1, gap: 6, overflowWrap: 'anywhere' }}>
                    {line.name} · <b style={{ marginLeft: 'auto', textAlign: 'right' }}>{valueText[i]}</b>
                  </Text>
                </Group>
              ))}
            </Paper>
          )}
        </Box>
      )}
    </Stack>
  );
}
