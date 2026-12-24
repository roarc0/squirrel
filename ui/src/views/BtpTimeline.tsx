import type { PointerEvent } from 'react';
import { Badge, Box, Button, Group, Paper, SegmentedControl, SimpleGrid, Slider, Stack, Text, UnstyledButton } from '@mantine/core';
import { IconChevronRight } from '@tabler/icons-react';
import type { BtpBond } from '../api';
import { position, priceLabel, type Target } from './btpRank';

export function BtpTimeline({ bonds, matches, target, onChange, onOpen, maxDuration, maxYear, stale }: {
  bonds: BtpBond[]; matches: BtpBond[]; target: Target; onChange: (target: Target) => void;
  onOpen: (bond: BtpBond) => void; maxDuration: number; maxYear: number; stale: boolean;
}) {
  const { axis, value } = target;
  const duration = axis === 'duration';
  const year = new Date().getFullYear();
  const min = duration ? 0 : year;
  const max = duration ? maxDuration : maxYear;
  const label = (n: number) => duration ? `${n.toFixed(1)} yr` : String(n);
  const x = (n: number) => 100 * (n - min) / (max - min);
  const rates = bonds.map(b => b.ytm_net);
  const low = bonds.length ? Math.floor(Math.min(...rates) * 2) / 2 : 0;
  const high = Math.max(low + 1, Math.ceil(Math.max(...rates) * 2) / 2);
  const closest = bonds.toSorted((a, b) => Math.abs(position(a, axis) - value) - Math.abs(position(b, axis) - value))[0];
  const band = duration ? `${Math.max(0, value - 0.5).toFixed(1)}–${(value + 0.5).toFixed(1)} yr` : String(value);

  function drag(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || !(event.buttons & 1)) return;
    const plot = event.currentTarget;
    if (event.type === 'pointerdown') plot.setPointerCapture(event.pointerId);
    if (!plot.hasPointerCapture(event.pointerId)) return;
    const bounds = plot.getBoundingClientRect();
    const fraction = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
    onChange({ axis, value: Number((min + fraction * (max - min)).toFixed(duration ? 1 : 0)) });
  }

  return (
    <Paper withBorder radius="lg" p="md">
      <SimpleGrid cols={{ base: 1, lg: 2 }} spacing={{ base: 'sm', lg: 'xl' }}>
        <Stack gap="xs" style={{ minWidth: 0 }}>
          <Group justify="space-between" gap="xs">
            <SegmentedControl size="xs" value={axis} data={[
              { value: 'duration', label: 'Modified duration' }, { value: 'maturity', label: 'Maturity year' },
            ]} onChange={next => onChange(next === 'duration'
              ? { axis: 'duration', value: 5 } : { axis: 'maturity', value: year + 5 })} />
            <Text fw={750} size="lg" c="teal">{label(value)}</Text>
          </Group>
          <Text size="xs" c="dimmed">Estimated annual net yield · drag to set target</Text>
          <Box ml={44} mr={18} mt={6}>
            <Box pos="relative" h={{ base: 104, sm: 148 }} style={{ touchAction: 'pan-y', cursor: 'ew-resize', userSelect: 'none' }}
              onPointerDown={drag} onPointerMove={drag} role="img" aria-label={`Net yield by ${duration ? 'modified duration' : 'maturity year'}, ${bonds.length} bonds. ${matches.length} ${matches.length === 1 ? 'match' : 'matches'} in ${band}.`}>
              {[low, (low + high) / 2, high].map(rate => (
                <Box key={rate} pos="absolute" w="100%" bottom={`${100 * (rate - low) / (high - low)}%`} style={{ borderTop: '1px dashed var(--mantine-color-default-border)' }}>
                  <Text pos="absolute" right="102%" top={-10} size="xs" c="dimmed">{rate.toFixed(2)}%</Text>
                </Box>
              ))}
              <Box pos="absolute" h="100%" bg="var(--mantine-color-teal-light)"
                left={`${Math.max(0, x(value - 0.5))}%`} w={`${Math.min(100, x(value + 0.5)) - Math.max(0, x(value - 0.5))}%`} />
              <Box pos="absolute" h="100%" left={`${x(value)}%`} style={{ borderLeft: '2px solid var(--mantine-color-teal-6)' }} />
              {bonds.map(b => {
                const selected = matches.includes(b);
                return <span key={b.isin} title={`${b.name} · ${b.ytm_net.toFixed(2)}% · ${label(position(b, axis))}`}
                  style={{ position: 'absolute', left: `${x(position(b, axis))}%`, bottom: `${100 * (b.ytm_net - low) / (high - low)}%`,
                    transform: 'translate(-50%,50%)', width: selected ? 11 : 7, height: selected ? 11 : 7, borderRadius: '50%',
                    background: selected ? 'var(--mantine-color-teal-6)' : 'var(--mantine-color-blue-5)',
                    opacity: selected ? 1 : 0.55, zIndex: selected ? 1 : 0 }} />;
              })}
            </Box>
            <Slider color="teal" mt="xs" mb={24} thumbSize={22} thumbLabel={duration ? 'Target modified duration' : 'Target maturity year'}
              thumbValueText={label} min={min} max={max} step={duration ? 0.1 : 1} value={value}
              onChange={n => onChange({ axis, value: n })} label={label}
              marks={Array.from({ length: duration ? max / 5 + 1 : 5 }, (_, i) => {
                const n = duration ? i * 5 : Math.round(min + (max - min) * i / 4);
                return { value: n, label: duration ? `${n}y` : String(n) };
              })} />
          </Box>
          <Text size="xs" c="dimmed">{duration
            ? `If yields rise 1 percentage point, prices near this target could fall about ${value.toFixed(1)}%.`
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
            {!stale && !matches.length && closest && (
              <Button variant="light" color="teal" onClick={() => onChange({ axis, value: Number(position(closest, axis).toFixed(1)) })}>
                Jump to {label(position(closest, axis))}
              </Button>
            )}
          </Stack>
        </Stack>
      </SimpleGrid>
    </Paper>
  );
}
