import { Fragment, useState, type CSSProperties } from 'react';
import { Badge, Box, Button, Card, Group, SegmentedControl, Stack, Text, Title } from '@mantine/core';
import type { BacktestPortfolio } from '../../pb/v1/backtest_pb';
import { money } from '../../utils/format';
import { matchStarts } from './comparison';
import { budgetEUR, colors, eur, pct } from './format';

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function StartSensitivity({
  portfolios,
  budget,
  selected,
  onSelect,
}: {
  budget: { initial: number; monthly: number };
  portfolios: BacktestPortfolio[];
  selected?: string;
  onSelect: (start?: string, end?: string) => void;
}) {
  const available = [...new Set(portfolios[0].starts.map((s) => s.years))].sort((a, b) => a - b);
  const [years, setYears] = useState(available.includes(3) ? 3 : available[0]);
  const { rows, wins, ties } = matchStarts(
    portfolios.map((p) => p.starts),
    years,
  );
  const current = rows.find((row) => row.start === selected);
  const byMonth = new Map(rows.map((row) => [row.start.slice(0, 7), row]));
  const calendar = [...new Set(rows.map((row) => row.start.slice(0, 4)))];
  const values = rows.flatMap((r) => r.points.map((p) => p.value));
  const min = Math.min(...values),
    max = Math.max(...values);
  const x = (n: number) => (max === min ? 50 : ((n - min) / (max - min)) * 100);
  const [filter, setFilter] = useState<number>();
  const show = (winner: number) => setFilter(filter === winner ? undefined : winner);
  return (
    <Card
      p={{ base: 'xs', sm: 'lg' }}
      withBorder
      radius="md"
      id="start-months"
      style={{ scrollMarginTop: 80 }}
    >
      <Stack gap="sm">
        <Group justify="space-between">
          <Title order={3} size="lg">
            Did the starting month matter?
          </Title>
          {!!available.length && (
            <SegmentedControl
              aria-label="Investment horizon"
              size="xs"
              value={String(years)}
              data={[1, 3, 5, 10, 15].map((y) => ({
                value: String(y),
                label: y + 'Y',
                disabled: !available.includes(y),
              }))}
              onChange={(v) => {
                setYears(Number(v));
                setFilter(undefined);
                onSelect();
              }}
            />
          )}
        </Group>
        {!rows.length ? (
          <Text size="sm" c="dimmed">
            A full year from a shared first of the month is needed. Try a longer date range.
          </Text>
        ) : (
          <>
            <Text size="sm">
              Each cell starts a fresh {years}-year investment. The letter marks the highest ending balance.{' '}
              {budgetEUR(budget.initial + years * 12 * budget.monthly)} deposited per strategy. Select a month
              to compare results.
            </Text>
            <Group gap={6}>
              <Badge variant="light" color="gray">
                {rows.length} starts
              </Badge>
              {portfolios.map((p, i) => (
                <Button
                  key={p.id}
                  size="compact-sm"
                  variant={filter === i ? 'filled' : 'light'}
                  color={colors[i]}
                  aria-pressed={filter === i}
                  onClick={() => show(i)}
                >
                  {p.id} led · {wins[i]} ({((100 * wins[i]) / rows.length).toFixed(1)}%)
                </Button>
              ))}
              <Button
                size="compact-sm"
                color="gray"
                variant={filter === -1 ? 'filled' : 'light'}
                aria-pressed={filter === -1}
                onClick={() => show(-1)}
              >
                Ties · {ties}
              </Button>
            </Group>
            <div className="bt-overview bt-starts">
              <Stack gap="xs">
                <Box style={{ maxHeight: 310, overflowY: 'auto' }}>
                  <div className="bt-calendar">
                    <span />
                    {months.map((m) => (
                      <span key={m} title={m}>
                        {m.slice(0, 1)}
                      </span>
                    ))}
                    {calendar.map((year) => (
                      <Fragment key={year}>
                        <b>{year}</b>
                        {months.map((m, i) => {
                          const row = byMonth.get(year + '-' + String(i + 1).padStart(2, '0'));
                          if (!row) return <span key={m} />;
                          const leader = portfolios[row.winner]?.id;
                          const label =
                            m + ' ' + year + ' → ' + row.end + ' · ' + (leader ? leader + ' led' : 'Tie');
                          return (
                            <button
                              type="button"
                              key={m}
                              aria-label={label}
                              title={label}
                              aria-pressed={current === row}
                              style={
                                {
                                  '--winner': colors[row.winner] ?? 'var(--mantine-color-gray-6)',
                                  opacity:
                                    filter === undefined || filter === row.winner || current === row
                                      ? 1
                                      : 0.25,
                                } as CSSProperties
                              }
                              onClick={() => (current === row ? onSelect() : onSelect(row.start, row.end))}
                            >
                              {leader ?? '='}
                            </button>
                          );
                        })}
                      </Fragment>
                    ))}
                  </div>
                </Box>
                {current && (
                  <Stack gap={4} role="region" aria-label="Selected investment window">
                    <Group justify="space-between">
                      <Text size="sm" fw={650}>
                        {current.start} → {current.end}
                      </Text>
                      <Button component="a" href="#strategy-chart" size="compact-xs" variant="subtle">
                        See interval on chart
                      </Button>
                    </Group>
                    {current.points.map((point, i) => (
                      <Group justify="space-between" key={i} gap={4}>
                        <Text size="sm" style={{ flex: 1, minWidth: 90 }}>
                          {portfolios[i].id} · {portfolios[i].name}
                        </Text>
                        <Text size="sm" fw={600}>
                          {money(Math.round(point.value * 100), 'EUR')} · {pct(point.annualizedReturn)}/yr
                        </Text>
                      </Group>
                    ))}
                  </Stack>
                )}
              </Stack>
              <Stack gap="sm">
                <Text fw={650} size="sm">
                  Ending balances across all starts
                </Text>
                {portfolios.map((p, i) => {
                  const sorted = rows.map((r) => r.points[i].value).sort((a, b) => a - b);
                  const mid =
                    (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2;
                  const lo = sorted[0],
                    hi = sorted[sorted.length - 1];
                  const bins = Array<number>(20).fill(0);
                  for (const v of sorted) bins[Math.min(19, Math.floor(x(v) / 5))]++;
                  const peak = Math.max(...bins);
                  return (
                    <Box key={p.id}>
                      <Group gap={6} justify="space-between">
                        <Text fw={600} size="sm">
                          {p.id} · {p.name}
                        </Text>
                        <Text size="sm">Median {eur(mid)}</Text>
                      </Group>
                      <div
                        className="bt-histogram"
                        role="img"
                        aria-label={
                          p.id +
                          ' · ' +
                          sorted.length +
                          ' outcomes from ' +
                          eur(lo) +
                          ' to ' +
                          eur(hi) +
                          ', median ' +
                          eur(mid)
                        }
                      >
                        {bins.map((n, j) => (
                          <div
                            key={j}
                            style={{ height: (n / peak) * 100 + '%', background: colors[i] }}
                            title={
                              eur(min + ((max - min) * j) / 20) +
                              ' – ' +
                              eur(min + ((max - min) * (j + 1)) / 20) +
                              ' · ' +
                              n +
                              ' starts'
                            }
                          />
                        ))}
                      </div>
                      <div className="bt-range" aria-hidden>
                        <span
                          style={{ left: x(lo) + '%', width: x(hi) - x(lo) + '%', background: colors[i] }}
                        />
                        <b style={{ left: x(mid) + '%' }} />
                      </div>
                      <Group justify="space-between">
                        <Text size="xs">Low {eur(lo)}</Text>
                        <Text size="xs">High {eur(hi)}</Text>
                      </Group>
                    </Box>
                  );
                })}
                <Text size="xs" c="dimmed">
                  The horizontal scale is shared. Taller bars mean more starting months ended in that range.
                </Text>
              </Stack>
            </div>
            <Text size="xs" c="dimmed">
              Windows end before the anniversary deposit. Ties use cent-rounded balances. Returns exclude
              deposits. These windows overlap. The counts describe past outcomes and cannot predict future
              odds.
            </Text>
          </>
        )}
      </Stack>
    </Card>
  );
}
