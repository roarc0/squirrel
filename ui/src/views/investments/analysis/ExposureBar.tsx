import { Box, Group, Progress, Text, Tooltip, UnstyledButton } from '@mantine/core';
import { percent } from '../../../utils/format';
import type { Dimension, ExposureSource, Fund } from './analysis';
import { shareLabel } from './geoRadar';

const colors = ['blue', 'orange', 'teal', 'grape', 'pink', 'cyan', 'indigo', 'lime'];

export function fundColor(index: number) {
  return colors[index % colors.length] + '.6';
}

export function reportDate(fund: Fund, dimension: Dimension) {
  return dimension === 'holdings' ? fund.profile?.holdingsAsOf : fund.profile?.asOf;
}

export function ExposureBar({ name, value, sources, total, dimension, format, funds, highlighted, onHighlight }: {
  name: string; value: number; sources: ExposureSource[]; total: number; dimension: Dimension;
  format: (amount: number) => string; funds: Fund[]; highlighted?: Fund; onHighlight?: (id?: number) => void;
}) {
  const width = (amount: number) => total ? 100 * amount / total : 0;
  if (!onHighlight) return <Progress value={width(value)} size={5} color="blue" my={4} aria-label={name} />;

  const describe = ({ fund, bps, value }: ExposureSource) => {
    const date = reportDate(fund, dimension);
    const basis = fund.stock && dimension === 'holdings' ? 'Direct holding'
      : percent(bps) + ' of position · ' + (date ? 'Reported ' + date : 'Report date unknown');
    return `${fund.name} · ${format(value)} (${shareLabel(width(value), 2)} of portfolio) · ${basis}`;
  };
  const selected = highlighted ? sources.find(s => s.fund === highlighted)
    : sources.reduce<ExposureSource | undefined>((top, s) => !top || s.value > top.value ? s : top, undefined);
  return <>
    <Box my={6} h={14} bg="light-dark(var(--mantine-color-gray-2), var(--mantine-color-dark-5))"
      style={{ display: 'flex', borderRadius: 4, overflow: 'hidden' }}>
      {sources.map(source => {
        const { fund, value } = source;
        if (!value) return null;
        const label = describe(source);
        return <Tooltip key={fund.id} label={label} multiline maw={280} withArrow events={{ hover: true, focus: true, touch: false }}>
          <UnstyledButton bg={fundColor(funds.indexOf(fund))} aria-label={name + ' · ' + label}
            aria-pressed={fund === highlighted} onClick={() => onHighlight(fund === highlighted ? undefined : fund.id)}
            style={{ width: width(value) + '%', opacity: highlighted && fund !== highlighted ? 0.25 : 1, outlineOffset: -2 }} />
        </Tooltip>;
      })}
    </Box>
    {selected ? <Group gap={6} wrap="nowrap" align="start">
      <Box mt={5} w={8} h={8} bg={fundColor(funds.indexOf(selected.fund))} style={{ borderRadius: '50%', flexShrink: 0 }} />
      <Text size="xs" fw={500}>{describe(selected)}</Text>
    </Group> : highlighted && <Text size="xs" c="dimmed">No identified contribution from this position.</Text>}
  </>;
}
