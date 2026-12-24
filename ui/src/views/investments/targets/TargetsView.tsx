import { useState } from 'react';
import { Alert, Box, Button, Card, Divider, Group, NumberInput, Progress, SimpleGrid, Stack, Text, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { holdingClient, type Account, type Holding } from '../../../api';
import type { AllocationTarget } from '../../../pb/v1/holding_pb.js';
import { ResourceLink } from '../../../components/resources/Resources';
import { Empty } from '../../../components/Empty';
import { minor, money, percent } from '../../../utils/format';
import { AccountRecords } from '../AccountRecords';
import { accountPlan } from '../pac';
import { ContributionComparison } from './ContributionComparison';
import { allocationPlan, type Draft } from './targets';

type Props = {
  accounts: Account[];
  holdings: Holding[];
  reload: () => Promise<void>;
};

export default function TargetsView({ accounts, holdings, reload }: Props) {
  return <AccountRecords accounts={accounts} resetOnRefresh>
    {(account, records, refresh) => <Editor key={account.id} account={account} targets={records.targets}
      holdings={holdings.filter(h => h.account_id === account.id)} refresh={refresh} reload={reload} />}
  </AccountRecords>;
}

function Editor({ account, holdings, targets, refresh, reload }: {
  account: Account; holdings: Holding[]; targets: AllocationTarget[]; refresh: () => void; reload: Props['reload'];
}) {
  const [draft, setDraft] = useState<Draft>({});
  const [preview, setPreview] = useState<number | string>('');
  const [compare, setCompare] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const pac = accountPlan(account, holdings);
  const monthly = pac.remaining !== undefined && pac.share <= 10000;
  const amount = preview === '' ? (monthly ? pac.budget : 0) : minor(preview);
  const plan = allocationPlan(holdings, targets, draft, amount);
  const fmt = (n: number) => money(n, account.currency);
  const retry = async () => {
    try { await reload(); refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Reload failed'); }
  };

  if (!plan) return <Alert color="orange" title="Positions changed">
    {error || 'Reload the account before editing targets.'} <Button size="compact-xs" onClick={retry}>Reload positions</Button>
  </Alert>;
  if (!plan.rows.length) return <Empty title="No positions in this account"
    text="Add a position in Holdings & PAC to set its target weight. Zero-value positions are supported." />;

  const save = async () => {
    if (saving || !plan.dirty || !plan.complete) return;
    setSaving(true);
    setError('');
    try {
      await holdingClient.saveAllocationTargets({
        accountId: BigInt(account.id), currency: account.currency,
        targets: plan.rows.map(({ target, weight }) => ({
          holdingId: target.holdingId, instrumentId: target.instrumentId,
          weightBps: BigInt(weight!), previousBps: target.weightBps,
        })),
      });
      notifications.show({ color: 'teal', message: `Targets saved for ${account.name}. PAC settings are unchanged.` });
      await reload();
      refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save targets');
    } finally {
      setSaving(false);
    }
  };

  return <Card withBorder radius="md" className="section-card" style={{ fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}>
    <Stack gap="sm">
      <Group justify="space-between" gap="xs">
        <Box>
          <Title order={3}>Allocation targets</Title>
          <Text size="xs" c="dimmed">{account.name} · Market value {fmt(plan.total)} · Cash excluded</Text>
        </Box>
        <Text size="sm" fw={650} c={plan.complete ? 'teal' : plan.allocated > 10000 ? 'red' : undefined} aria-live="polite">
          {percent(plan.allocated)} allocated
        </Text>
      </Group>
      <Progress value={Math.min(plan.allocated / 100, 100)} size="sm" color={plan.allocated > 10000 ? 'red' : 'teal'}
        aria-label="Target allocation" />
      <Text size="xs" c="dimmed">
        Set a percentage for every position, including 0% where intended. Drift is current weight minus target in percentage points. <ResourceLink topic="allocation" label="Explain drift" />
        {plan.missing > 0 && ` ${plan.missing} ${plan.missing === 1 ? 'target needs' : 'targets need'} an entry.`}
        {plan.allocated < 10000 && ` ${percent(10000 - plan.allocated)} left to assign.`}
        {plan.allocated > 10000 && ` Reduce targets by ${percent(plan.allocated - 10000)}.`}
      </Text>

      <Group align="center" gap="sm">
        <NumberInput size="sm" label="Monthly contribution preview" aria-label="Monthly contribution preview"
          decimalScale={2} hideControls prefix={account.currency + ' '} value={preview}
          placeholder={fmt(monthly ? pac.budget : 0)} onChange={setPreview} error={!plan.validAmount && 'Check the amount'} />
        <Box style={{ flex: '1 1 270px' }}>
          <Text size="sm" fw={600}>{monthly ? `Current PAC · ${fmt(pac.allocated)} of ${fmt(pac.budget)} assigned`
            : 'Current PAC unavailable · Check schedules and shares'}</Text>
          <Text size="xs" c="dimmed">The preview splits one contribution in proportion to each shortfall at the new total.
            Prices stay fixed. No sales, fees or changes to your PAC.</Text>
        </Box>
      </Group>
      {plan.simulate && <Text size="sm" fw={650}>Projected value {fmt(plan.total + amount)} · Suggested contributions {fmt(amount)}</Text>}

      <Button variant="light" color="gray" size="xs" aria-expanded={compare} onClick={() => setCompare(!compare)}>
        {compare ? 'Hide comparison' : 'Compare the next 12 months'}
      </Button>
      {compare && <ContributionComparison holdings={holdings} targets={targets} draft={draft} pac={pac} currency={account.currency} />}

      {plan.rows.map(({ h, current, input, invalid, drift, suggested, projected }) => {
        const name = h.instrument_name || h.instrument_isin || `Position ${h.id}`;
        return <Box key={h.id}>
          <Divider mb="xs" />
          <Group gap="xs" align="center">
            <Box style={{ flex: '1 1 150px' }}>
              <Text fw={650} size="sm">{name}</Text>
              <Text size="xs" c="dimmed">{h.instrument_isin} · {fmt(h.value_minor)}</Text>
            </Box>
            <NumberInput aria-label={`Target for ${name}`} size="xs" label="Target" w={98} hideControls decimalScale={2} suffix="%"
              placeholder="Unset" disabled={saving} value={input} error={invalid && 'Use 0–100%'}
              onChange={v => setDraft(prev => ({ ...prev, [h.id]: v }))} />
            <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="xs" style={{ flex: '2 1 410px', minWidth: 0 }}>
              <Box>
                <Text size="xs" c="dimmed">Current → projected</Text>
                <Text size="sm">{percent(current)} → {percent(projected)}</Text>
              </Box>
              <Box>
                <Text size="xs" c="dimmed">Drift</Text>
                <Text size="sm">{drift === undefined ? '—' :
                  `${drift > 0 ? '+' : ''}${(drift / 100).toFixed(2)} pp`}</Text>
              </Box>
              <Box>
                <Text size="xs" c="dimmed">Current PAC</Text>
                <Text size="sm">{monthly ? fmt(pac.amounts.get(h.id) ?? 0) : '—'}</Text>
              </Box>
              <Box>
                <Text size="xs" c="dimmed">Suggested</Text>
                <Text size="sm" fw={650} c={suggested ? 'teal' : undefined}>{suggested === undefined ? '—' : fmt(suggested)}</Text>
              </Box>
            </SimpleGrid>
          </Group>
        </Box>;
      })}
      {error && <Alert color="red">{error} <Button size="compact-xs" onClick={retry}>Reload positions</Button></Alert>}
      <Group justify="end" gap="xs">
        {plan.dirty && <Text size="xs" c="dimmed" mr="auto">Unsaved targets</Text>}
        <Button size="xs" variant="subtle" color="gray" disabled={saving}
          onClick={() => setDraft(Object.fromEntries(holdings.map(h => [h.id, ''])))}>Clear inputs</Button>
        <Button size="xs" variant="default" disabled={saving || (!plan.dirty && preview === '')}
          onClick={() => { setDraft({}); setPreview(''); setError(''); }}>Reset edits</Button>
        <Button size="xs" disabled={!plan.complete || !plan.dirty} loading={saving} onClick={save}>Save targets</Button>
      </Group>
    </Stack>
  </Card>;
}
