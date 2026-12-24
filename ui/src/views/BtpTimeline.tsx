import type { PointerEvent } from 'react';
import { Badge, Box, Button, Group, Paper, SegmentedControl, SimpleGrid, Slider, Stack, Switch, Text, UnstyledButton } from '@mantine/core';
import { IconChevronRight } from '@tabler/icons-react';
import type { BtpBond } from '../api';
import { position, priceLabel, withinTarget, type Target } from './btpRank';

export function BtpTimeline({ bonds, matches, target, onChange, onOpen, max, limit, onLimitChange, stale }: {
  bonds: BtpBond[]; matches: BtpBond[]; target: Target; onChange: (target: Target) => void;
  onOpen: (bond: BtpBond) => void; max: number; limit: boolean; onLimitChange: (limit: boolean) => void; stale: boolean;
}) {
  const { axis, value } = target;
  const calendar = axis === 'maturity';
  const measure = calendar ? 'maturity year' : axis === 'duration' ? 'modified duration' : 'years to maturity';
  const year = new Date().getFullYear();
  const min = calendar ? year : 0;
  const label = (n: number) => calendar ? String(n) : `${n.toFixed(1)} yr`;
  const x = (n: number) => 100 * (n - min) / (max - min);
  const rates = bonds.map(b => b.ytm_net);
  const low = bonds.length ? Math.floor(Math.min(...rates) * 2) / 2 : 0;
  const high = Math.max(low + 1, Math.ceil(Math.max(...rates) * 2) / 2);
  const closest = bonds.toSorted((a, b) => Math.abs(position(a, axis) - value) - Math.abs(position(b, axis) - value))[0];
  const jump = closest && Math.ceil(position(closest, axis) * 10) / 10;
  const upper = Math.min(max, value + (limit && !calendar ? 0 : 0.5));
  const band = calendar ? String(value) : `${Math.max(0, value - 0.5).toFixed(1)}–${upper.toFixed(1)} yr`;

  const ticks = calendar ? 5 : Math.min(max / 5 + 1, 6);

  function drag(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || !(event.buttons & 1)) return;
    const plot = event.currentTarget;
    if (event.type === 'pointerdown') plot.setPointerCapture(event.pointerId);
    if (!plot.hasPointerCapture(event.pointerId)) return;
    const bounds = plot.getBoundingClientRect();
    const fraction = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
    onChange({ axis, value: Number((min + fraction * (max - min)).toFixed(calendar ? 0 : 1)) });
  }

  return (
    <Paper withBorder radius="lg" p="md">
      <SimpleGrid cols={{ base: 1, lg: 2 }} spacing={{ base: 'sm', lg: 'xl' }}>
        <Stack gap="xs" style={{ minWidth: 0 }}>
          <SegmentedControl fullWidth size="xs" value={axis} data={[
            { value: 'years', label: 'Years left' }, { value: 'maturity', label: 'Maturity year' },
            { value: 'duration', label: 'Duration' },
          ]} onChange={next => onChange(next === 'maturity'
            ? { axis: 'maturity', value: year + 5 } : { axis: next === 'years' ? 'years' : 'duration', value: 5 })} />
          <Group justify="space-between" gap="xs">
            <Text size="xs" c="dimmed">Net yield by {measure} · drag to set</Text>
            <Text fw={750} size="lg" c="teal">{label(value)}</Text>
          </Group>
          <Box ml={44} mr={18} mt={6}>
            <Box pos="relative" h={{ base: 104, sm: 148 }} style={{ touchAction: 'pan-y', cursor: 'ew-resize', userSelect: 'none' }}
              onPointerDown={drag} onPointerMove={drag} role="img" aria-label={`Net yield by ${measure}, ${bonds.length} bonds. ${matches.length} ${matches.length === 1 ? 'match' : 'matches'} in ${band}.`}>
              {[low, (low + high) / 2, high].map(rate => (
                <Box key={rate} pos="absolute" w="100%" bottom={`${100 * (rate - low) / (high - low)}%`} style={{ borderTop: '1px dashed var(--mantine-color-default-border)' }}>
                  <Text pos="absolute" right="102%" top={-10} size="xs" c="dimmed">{rate.toFixed(2)}%</Text>
                </Box>
              ))}
              <Box pos="absolute" h="100%" bg="var(--mantine-color-teal-light)"
                left={`${Math.max(0, x(value - 0.5))}%`} w={`${x(upper) - Math.max(0, x(value - 0.5))}%`} />
              <Box pos="absolute" h="100%" left={`${x(value)}%`} style={{ borderLeft: '2px solid var(--mantine-color-teal-6)' }} />
              {bonds.map(b => {
                const selected = matches.includes(b);
                const above = limit && !withinTarget(b, target);
                return <span key={b.isin} title={`${b.name} · ${b.ytm_net.toFixed(2)}% · ${label(position(b, axis))}${above ? ' · Above target' : ''}`}
                  style={{ position: 'absolute', left: `${x(position(b, axis))}%`, bottom: `${100 * (b.ytm_net - low) / (high - low)}%`,
                    transform: 'translate(-50%,50%)', width: selected ? 11 : 7, height: selected ? 11 : 7, borderRadius: '50%',
                    background: above ? 'var(--mantine-color-gray-6)' : selected ? 'var(--mantine-color-teal-6)' : 'var(--mantine-color-blue-5)',
                    opacity: selected ? 1 : above ? 0.8 : 0.55, zIndex: selected ? 1 : 0 }} />;
              })}
            </Box>
            <Slider color="teal" mt="xs" mb={24} thumbSize={22} thumbLabel={`Target ${measure}`}
              thumbValueText={label} min={min} max={max} step={calendar ? 1 : 0.1} value={value}
              onChange={n => onChange({ axis, value: n })} label={label}
              marks={Array.from({ length: ticks }, (_, i) => {
                const n = Math.round(min + (max - min) * i / (ticks - 1));
                return { value: n, label: calendar ? String(n) : `${n}y` };
              })} />
          </Box>
          <Group justify="space-between" gap="xs">
            <Switch size="sm" label="Hide bonds above target" checked={limit}
              onChange={event => onLimitChange(event.currentTarget.checked)} />
            {limit && <Group gap={5}>
              <Box w={7} h={7} bg="gray.6" style={{ borderRadius: '50%' }} />
              <Text size="xs" c="dimmed">Above target</Text>
            </Group>}
          </Group>
          <Text size="xs" c="dimmed">{axis === 'duration'
            ? `If yields rise 1 percentage point, prices near this target could fall about ${value.toFixed(1)}%.`
            : axis === 'years' ? 'Years from estimated settlement until principal is due.'
            : 'The year principal is due. Selling sooner exposes you to changes in the market price.'}</Text>
        </Stack>
        <Stack gap="xs" style={{ minWidth: 0 }}>
          <Group justify="space-between" gap="xs">
            <Text fw={700} size="sm">Top net yields · {band}</Text>
            <Badge color="teal" variant="light">{matches.length} {matches.length === 1 ? 'match' : 'matches'}</Badge>
          </Group>
          <Text size="xs" c="dimmed">Price per €100 nominal · 12.5% tax · before fees</Text>
          <Stack gap={6} aria-live="polite">
            {matches.slice(0, 3).map((b, i) => (
              <UnstyledButton key={b.isin} onClick={() => onOpen(b)} p="sm" bg={i === 0 ? 'var(--mantine-color-teal-light)' : 'var(--mantine-color-default-hover)'}
                style={{ borderRadius: 'var(--mantine-radius-md)' }}>
                <Group gap="xs" wrap="nowrap">
                  <Text fw={700} size="sm" c="dimmed">{i + 1}</Text>
                  <Box style={{ minWidth: 0, flex: 1 }}>
                    <Text fw={650} size="sm" truncate>{b.name}</Text>
                    <Text size="xs" c="dimmed">{b.expiry_date} · {b.duration_mod.toFixed(2)} yr duration</Text>
                  </Box>
                  <Box ta="right"><Text fw={750} c="teal">{b.ytm_net.toFixed(2)}%</Text>
                    <Text size="xs" c="dimmed">Price {priceLabel(b)}</Text></Box>
                  <IconChevronRight size={16} />
                </Group>
              </UnstyledButton>
            ))}
            {!matches.length && <Text size="sm" c="dimmed">{stale ? 'Refresh dated prices to see suggestions.' :
              closest ? 'No bonds match this target. Move the slider or jump to the nearest available bond.' :
              'No comparable bonds in this selection. Check the filters and price coverage.'}</Text>}
            {!stale && !matches.length && jump != null && (
              <Button variant="light" color="teal" onClick={() => onChange({ axis, value: jump })}>
                Jump to {label(jump)}
              </Button>
            )}
          </Stack>
        </Stack>
      </SimpleGrid>
    </Paper>
  );
}
