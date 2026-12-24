import { Anchor, Button, CloseButton, Group, Paper, SimpleGrid, Text } from '@mantine/core';
import type { BacktestMonth, BacktestPortfolio } from '../../pb/v1/backtest_pb';
import { money } from '../../utils/format';
import { pct } from './format';
import type { MonthDetail } from './month';
import './heatmap.css';

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const label = (m: BacktestMonth) => `${months[m.month - 1]} ${m.year}`;
const color = (value: number) =>
  `rgba(${value >= 0 ? '44,166,117' : '231,87,100'},${Math.min(0.5, 0.1 + Math.abs(value) * 3)})`;

export function ReturnHeatmap({ portfolio, selected, detail, onSelect }: {
  portfolio: BacktestPortfolio;
  selected?: BacktestMonth;
  detail?: MonthDetail;
  onSelect: (month?: BacktestMonth) => void;
}) {
  const index = selected ? portfolio.months.indexOf(selected) : -1;
  const previous = portfolio.months[index - 1];
  const next = portfolio.months[index + 1];
  const focus = (month?: BacktestMonth) => {
    onSelect(month);
    const target = month ?? selected;
    if (target) document.getElementById(`month-${target.year}-${target.month}`)?.focus();
  };
  return (
    <div className="backtest-heatmap" onKeyDown={event => {
      if (event.key === 'Escape' && selected) focus();
    }}>
      <Text size="xs" c="dimmed" mb="sm">
        Select a month to separate deposits from investment results. Use ← and → to step through months or Esc to close.
      </Text>
      <div className="heatmap-year heatmap-header" aria-hidden="true">
        <span>Year</span>{months.map(m => <span key={m}>{m}</span>)}<span>Annual</span>
      </div>
      {[...portfolio.years].reverse().map(y => (
        <div key={y.year} className="heatmap-year" role="group" aria-label={String(y.year)}>
          <strong>{y.year}</strong>
          {months.map((name, i) => {
            const m = portfolio.months.find(m => m.year === y.year && m.month === i + 1);
            const title = <span className="heatmap-month">{name}</span>;
            if (!m) return <span key={name} title="No observations">{title}—</span>;
            return <button key={name} type="button" id={`month-${y.year}-${m.month}`}
              style={{ background: color(m.returnValue) }} aria-pressed={selected === m}
              title={m.partial ? 'Partial month, excluded from monthly statistics' : 'Complete month'}
              aria-label={`${label(m)} · ${pct(m.returnValue)} · ${m.partial ? 'Partial' : 'Complete'} month`}
              onClick={() => onSelect(m === selected ? undefined : m)}
              onKeyDown={event => {
                if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                event.preventDefault();
                const target = portfolio.months[portfolio.months.indexOf(m) + (event.key === 'ArrowLeft' ? -1 : 1)];
                if (target) focus(target);
              }}>
              {title}{pct(m.returnValue)}{m.partial && '*'}
            </button>;
          })}
          <strong className="heatmap-annual" title={y.partial ? 'Partial year' : 'Complete year'}
            style={{ background: color(y.returnValue) }}>
            {pct(y.returnValue)}{y.partial && '*'}
          </strong>
          {selected?.year === y.year && (
            <Paper withBorder p="sm" radius="md" id="backtest-month" className="heatmap-detail" role="region"
              data-row={Math.ceil(selected.month / 4)} aria-label={`Breakdown for ${label(selected)}`} aria-live="polite">
              <Group justify="space-between" gap={4}>
                <Text fw={700} size="sm">{label(selected)} · {selected.partial ? 'Partial' : 'Complete'} month</Text>
                <CloseButton aria-label="Close month" onClick={() => focus()} />
              </Group>
              {!detail ? <Text size="sm">Daily values unavailable.</Text> : <>
                <Text size="xs" c="dimmed">{portfolio.series[detail.start].date} → {portfolio.series[detail.end].date} · Simulated EUR</Text>
                <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="xs" my="sm">
                  {([
                    [detail.initial ? 'First value' : 'Prior close', detail.opening],
                    [detail.initial ? 'Later deposits' : 'Deposits', detail.deposits],
                    ['Investment result', detail.result],
                    ['Closing value', detail.closing],
                  ] as const).map(([name, value]) => <div key={name}>
                    <Text size="xs" c="dimmed">{name}</Text>
                    <Text fw={650} size="sm" c={name === 'Investment result' && value < 0 ? 'red' : undefined}>
                      {money(value, 'EUR')}
                    </Text>
                  </div>)}
                </SimpleGrid>
                <Group gap="xs" style={{ rowGap: 2 }}>
                  <Text size="sm" fw={600}>Balance change {money(detail.change, 'EUR')}</Text>
                  <Text size="sm" fw={600}>Strategy return {pct(selected.returnValue)}</Text>
                </Group>
                {detail.initial && <Text size="xs">The first value already includes the opening deposit.</Text>}
                {detail.change > 0 && detail.result < 0 && <Text size="xs">Deposits more than offset the investment loss.</Text>}
                <Group gap="md" mt="xs">
                  <Anchor size="xs" href="#backtest-performance">View performance</Anchor>
                  <Anchor size="xs" href="#backtest-drawdown">View drawdown</Anchor>
                </Group>
              </>}
              <Group mt="sm" gap="xs">
                <Button size="xs" variant="light" disabled={!previous} onClick={() => focus(previous)}>← Previous</Button>
                <Button size="xs" variant="light" disabled={!next} onClick={() => focus(next)}>Next →</Button>
              </Group>
            </Paper>
          )}
        </div>
      ))}
      <Text size="xs" c="dimmed" mt="xs">
        * Partial month or year. Monthly statistics exclude partial months. Calendar returns exclude deposits.
      </Text>
    </div>
  );
}
