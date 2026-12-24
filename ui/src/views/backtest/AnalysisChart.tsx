import { Anchor, Stack, Text } from '@mantine/core';
import { LineChart } from '../../components/LineChart';
import type { MonthDetail } from './month';
import { eur } from './format';

export type ChartLine = { name: string; color: string; values: number[]; dashed?: boolean };

// Display only: all returns, drawdowns and rolling analyses arrive from Go.
export function AnalysisChart({
  dates,
  lines,
  title,
  money = false,
  id,
  interval,
  startWindow,
}: {
  dates: string[];
  lines: ChartLine[];
  title: string;
  money?: boolean;
  id?: string;
  interval?: Pick<MonthDetail, 'start' | 'end'>;
  startWindow?: boolean;
}) {
  if (dates.length === 0 || lines.length === 0)
    return (
      <Text c="dimmed" size="sm" py="xl" ta="center">
        Not enough shared history for this analysis.
      </Text>
    );
  return (
    <Stack gap="xs" id={id} style={{ scrollMarginTop: 80 }}>
      {interval && (
        <Anchor size="xs" ta="center" href={startWindow ? '#start-months' : '#backtest-month'}>
          Selected interval · {dates[interval.start]} → {dates[interval.end]} ·{' '}
          {startWindow ? 'Return to starts' : 'Return to month'}
        </Anchor>
      )}
      <LineChart
        title={title}
        labels={dates}
        interval={interval}
        floor={money}
        lines={money ? lines : lines.map((line) => ({ ...line, values: line.values.map((v) => v * 100) }))}
        format={money ? eur : (v) => v.toFixed(2) + '%'}
      />
    </Stack>
  );
}
