import { useState } from 'react';
import { Badge, Box, Button, Card, Group, Modal, NumberInput, Progress, SimpleGrid, Stack, Text } from '@mantine/core';
import { IconPencil } from '@tabler/icons-react';
import type { Summary } from '../../api';
import { useProfile } from '../../hooks/useProfile';
import { money } from '../../utils/format';

export function EmergencyReserve({ cashMinor, summary }: { cashMinor: number; summary: Summary }) {
  const { base_currency: currency, reserve_target_minor: goal, monthly_expenses_minor: monthly } = summary;
  const pct = goal ? Math.min(100, Math.floor(100 * cashMinor / goal)) : 0;
  return (
    <Card withBorder className="section-card" radius="md">
      <Group justify="space-between" gap={4}>
        <h2 className="section-card-title">Emergency reserve</h2>
        <Button component="a" href="/settings" size="compact-xs" variant="subtle">Edit goal</Button>
      </Group>
      {goal > 0 ? <>
        <Group align="baseline" gap={6} mt={4}>
          <Text fw={700} size="xl">{pct}%</Text>
          <Text size="xs" c="dimmed">of {money(goal, currency)} {summary.reserve_source === 'expenses' ? 'expense target' : 'goal'}</Text>
        </Group>
        <Progress aria-label="Reserve funded" value={pct} color={pct === 100 ? 'teal' : 'blue'} mt="xs" />
        <Text size="sm" mt="xs">{cashMinor >= goal ? 'Fully funded' : `${money(goal - cashMinor, currency)} to go`}</Text>
      </> : <Text size="sm" mt="sm">Set a cash goal or add monthly expenses in Settings.</Text>}
      {(monthly > 0 || goal > 0) && <Text size="xs" c="dimmed" mt="xs">{monthly > 0
        ? `Cash covers ${(cashMinor / monthly).toFixed(1)} months of expenses.` : 'Add monthly expenses to see coverage.'}</Text>}
    </Card>
  );
}

export function FreedomCalculator({ totalWealthMinor, currency }: { totalWealthMinor: number; currency: string }) {
  const [profile, setProfile] = useProfile();
  const annual = profile.fire_expenses_minor || 2_400_000;
  const [draft, setDraft] = useState<number | string>();
  const target = annual * 25;
  const withdrawal = Math.round(totalWealthMinor * 0.04);
  const progress = Math.min(100, Math.floor(100 * totalWealthMinor / target));
  return (
    <Card withBorder className="section-card" radius="md">
      <Group justify="space-between" gap="xs">
        <Group gap="xs">
          <h2 className="section-card-title">Financial independence</h2>
          <Badge variant="light">{progress}% of target</Badge>
        </Group>
        <Button size="compact-xs" variant="subtle" leftSection={<IconPencil size={12} />} onClick={() => setDraft(annual / 100)}>
          Edit expenses
        </Button>
      </Group>
      <Progress aria-label="Financial independence target" value={progress} mt="sm" />
      <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="xs" mt="sm">
        <Box>
          <Text size="xs" c="dimmed">4% withdrawal scenario</Text>
          <Text fw={650}>{money(Math.round(withdrawal / 12), currency)}/mo</Text>
          <Text size="xs" c="dimmed">{money(withdrawal, currency)}/yr</Text>
        </Box>
        <Box>
          <Text size="xs" c="dimmed">Years of expenses covered</Text>
          <Text fw={650}>{(totalWealthMinor / annual).toFixed(1)} years</Text>
          <Text size="xs" c="dimmed">At {money(annual, currency)}/yr</Text>
        </Box>
        <Box>
          <Text size="xs" c="dimmed">Target at 25× annual expenses</Text>
          <Text fw={650}>{money(target, currency)}</Text>
          <Text size="xs" c="dimmed">Includes all {currency} cash and investments</Text>
        </Box>
      </SimpleGrid>
      <Modal opened={draft !== undefined} onClose={() => setDraft(undefined)} title="Annual living expenses" size="sm">
        <Stack gap="sm">
          <NumberInput label={`Annual expenses (${currency})`} min={1000} decimalScale={2} value={draft} onChange={setDraft} />
          <Button disabled={!Number.isSafeInteger(Math.round(Number(draft) * 100)) || Number(draft) < 1000}
            onClick={() => { setProfile({ fire_expenses_minor: Math.round(Number(draft) * 100) }); setDraft(undefined); }}>
            Save expenses
          </Button>
        </Stack>
      </Modal>
    </Card>
  );
}
