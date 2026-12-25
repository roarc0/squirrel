import { useMemo, useState } from 'react';
import {
  ActionIcon,
  Button,
  Group,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { chartCutoff } from '../../utils/visual';
import { LineChart } from '../../components/LineChart';
import { IconX } from '@tabler/icons-react';
import { InstrumentRiskMetrics } from '../../components/InstrumentRiskMetrics';
import { signedPercent, changeColor } from '../../utils/format';

export type PerfPoint = { date: string; change_bps: number };
const periods = ['1m', '3m', '6m', 'ytd', '1y', '3y', '5y', 'max'] as const;
type PeriodKey = typeof periods[number];

function returnSince(start: PerfPoint, end: PerfPoint) {
  const base = 10000 + start.change_bps;
  return base === 0 ? 0 : (end.change_bps - start.change_bps) / base * 100;
}

export function PerformanceChart({ points, isin, fetchedAt }: { points: PerfPoint[]; isin: string; fetchedAt: string }) {
  const [period, setPeriod] = useState<PeriodKey>('max');
  const [customDate, setCustomDate] = useState('');
  // ISO dates are ordered. A weekend selection uses the preceding close.
  const ranges = useMemo(() => {
    const today = new Date();
    return periods.map(key => {
      const cutoff = key === 'max' ? '' : chartCutoff(key, today).toISOString().slice(0, 10);
      const start = key === 'max' ? 0 : points.findLastIndex(point => point.date <= cutoff);
      const change = points[start] ? returnSince(points[start], points[points.length - 1]) : undefined;
      return { key, start, change };
    });
  }, [points]);
  const startIdx = customDate
    ? points.findLastIndex(point => point.date <= customDate)
    : ranges.find(p => p.key === period)!.start;
  const slice = useMemo(() => points.slice(Math.max(startIdx, 0)), [points, startIdx]);
  const values = useMemo(() => slice.map(point => returnSince(slice[0], point)), [slice]);
  const minDate = points.length > 0 ? points[0].date : '';
  const maxDate = points.length > 0 ? points[points.length - 1].date : '';

  return (
    <Stack gap="sm">
      {/* Period buttons with return % underneath */}
      <Group gap={6} align="flex-end" wrap="wrap">
        {ranges.map(p => {
          const isActive = !customDate && period === p.key;
          return (
            <Stack key={p.key} gap={2} align="center" style={{ minWidth: 0 }}>
              <Button
                size="compact-xs"
                variant={isActive ? 'filled' : 'subtle'}
                color={isActive ? 'teal' : 'gray'}
                aria-pressed={isActive}
                disabled={p.change === undefined}
                onClick={() => { setPeriod(p.key); setCustomDate(''); }}
                px={8}
              >
                {p.key.toUpperCase()}
              </Button>
              <Text
                size="xs"
                fw={600}
                c={changeColor(p.change ?? 0)}
                style={{ lineHeight: 1, fontSize: 10 }}
              >
                {signedPercent(p.change, 1)}
              </Text>
            </Stack>
          );
        })}
        <Stack gap={2} align="center" style={{ marginLeft: 'auto' }}>
          <Group gap={4} wrap="nowrap">
            <TextInput
              size="xs"
              type="date"
              aria-label="Chart start date"
              value={customDate}
              min={minDate}
              max={maxDate}
              onChange={e => setCustomDate(e.currentTarget.value)}
              placeholder="From date"
              styles={{ input: { width: 130, fontSize: 11, height: 24, minHeight: 24, padding: '0 6px' } }}
            />
            {customDate && (
              <ActionIcon size="xs" variant="subtle" color="gray" aria-label="Clear chart start date" onClick={() => setCustomDate('')}>
                <IconX size={12} />
              </ActionIcon>
            )}
          </Group>
          <Text size="xs" c="dimmed" style={{ fontSize: 10, lineHeight: 1 }}>
            {customDate ? signedPercent(values.at(-1), 1) : 'custom'}
          </Text>
        </Stack>
      </Group>

      {/* SVG chart */}
      {slice.length === 0 ? (
        <Text c="dimmed" size="sm" ta="center" py="xl">No data for this period</Text>
      ) : (
        <LineChart title={isin+' performance'} labels={slice.map(p=>p.date)}
          lines={[{name:'Return',color:'var(--mantine-color-teal-5)',values,fill:true}]}
          format={signedPercent}/>
      )}
      {slice.length > 0 && (
        <InstrumentRiskMetrics
          key={`${isin}:${slice[0].date}:${maxDate}:${fetchedAt}`}
          isin={isin}
          startDate={slice[0].date}
          endDate={maxDate}
        />
      )}
    </Stack>
  );
}
