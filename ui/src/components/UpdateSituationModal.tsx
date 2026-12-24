import { useState } from 'react';
import {
  Modal,
  Button,
  Group,
  Stack,
  Text,
  NumberInput,
  Checkbox,
  TextInput,
  Paper,
  Box,
  SimpleGrid,
  Divider,
  ActionIcon,
  Tooltip,
} from '@mantine/core';
import { LastCheck } from './LastCheck';
import { updateSituation, type Account, type Holding, type Snapshot } from '../api';
import { notifications } from '@mantine/notifications';
import { confirmReplacement, investedBasis, shownReturn } from '../utils/snapshot';
import { localDateISO, minor, money } from '../utils/format';

type Props = {
  initialSnapshot: boolean;
  onClose: () => void;
  accounts: Account[];
  holdings: Holding[];
  snapshots: Snapshot[];
  reload: () => Promise<void>;
};

export function UpdateSituationModal({ initialSnapshot, onClose, accounts, holdings, snapshots, reload }: Props) {
  const activeAccounts = accounts.filter(a => !a.archived);

  const [accountBalances, setAccountBalances] = useState<Record<number, number | ''>>({});
  const [holdingValues, setHoldingValues] = useState<Record<number, number | ''>>({});
  const [holdingReturns, setHoldingReturns] = useState<Record<number, number | ''>>({});
  const [saveSnapshot, setSaveSnapshot] = useState(initialSnapshot);
  const [observedOn, setObservedOn] = useState(localDateISO);
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const confirm = (key: string, label: string) => (
    <Checkbox size="xs" mt={4} label="Confirm unchanged" aria-label={`Confirm unchanged ${label}`}
      checked={Boolean(checks[key])} onChange={event => {
        const checked = event.currentTarget.checked;
        setChecks(prev => ({ ...prev, [key]: checked }));
      }} />
  );
  const [saving, setSaving] = useState(false);

  const balance = (a: Account) => accountBalances[a.id] ?? a.balance_minor / 100;
  const value = (h: Holding) => holdingValues[h.id] ?? h.value_minor / 100;
  const gain = (h: Holding) => holdingReturns[h.id] ?? shownReturn(h, minor(value(h)));
  const incomplete = [...Object.values(accountBalances), ...Object.values(holdingValues)].includes('');
  const invalidReturn = (h: Holding) => {
    const pct = holdingReturns[h.id];
    return typeof pct === 'number' && pct !== shownReturn(h, minor(value(h))) && (pct <= -100 || minor(value(h)) === 0);
  };

  const groups = activeAccounts.map(account => {
    const cash = minor(balance(account));
    const positions = holdings.filter(h => h.account_id === account.id).map(h => {
      const amount = minor(value(h));
      const pct = gain(h);
      const basis = investedBasis(h, amount, pct);
      const changed = amount !== h.value_minor || basis !== h.invested_minor;
      const confirmed = !changed && Boolean(checks['holding' + h.id]);
      return { h, amount, pct, basis, changed, confirmed };
    });
    const before = positions.reduce((sum, p) => sum + p.h.value_minor, account.balance_minor);
    const after = positions.reduce((sum, p) => sum + p.amount, cash);
    const confirmed = cash === account.balance_minor && Boolean(checks['cash' + account.id]);
    return { account, cash, positions, before, after, confirmed };
  });
  const cashUpdates = groups.filter(g => g.confirmed || g.cash !== g.account.balance_minor);
  const positionUpdates = groups.flatMap(g => g.positions.filter(p => p.changed || p.confirmed));
  const changes = cashUpdates.length + positionUpdates.length;
  const confirmations = [...cashUpdates, ...positionUpdates].filter(p => p.confirmed).length;
  const edits = changes - confirmations;
  const totals = new Map<string, { before: number; after: number; invested: number; value: number }>();
  for (const { account, before, after, positions } of groups) {
    const row = totals.get(account.currency) ?? { before: 0, after: 0, invested: 0, value: 0 };
    row.before += before;
    row.after += after;
    for (const { amount, basis } of positions) {
      row.invested += basis;
      row.value += amount;
    }
    totals.set(account.currency, row);
  }
  const invalid = incomplete || holdings.some(invalidReturn);

  const handleSave = async () => {
    setSaving(true);
    try {
      const replaceId = saveSnapshot ? confirmReplacement(snapshots, observedOn) : 0;
      if (replaceId === null) return;
      await updateSituation({
        accountUpdates: cashUpdates.map(({ account, cash, confirmed }) => ({
          accountId: BigInt(account.id), balanceMinor: BigInt(cash), confirmUnchanged: confirmed,
        })),
        holdingUpdates: positionUpdates.map(({ h, amount, basis, confirmed }) => ({
          holdingId: BigInt(h.id), valueMinor: BigInt(amount),
          investedMinor: !confirmed && basis === h.invested_minor ? undefined : BigInt(basis),
          confirmUnchanged: confirmed,
        })),
        saveSnapshot,
        replaceId,
        observedOn: saveSnapshot ? observedOn : undefined,
      });

      notifications.show({ color: 'teal', title: saveSnapshot ? 'Snapshot saved' : 'Values saved', message: saveSnapshot ? 'Values saved and snapshot recorded.' : 'Values updated.' });
      await reload();
      onClose();
    } catch (cause) {
      notifications.show({ color: 'red', title: saveSnapshot ? 'Failed to save snapshot' : 'Failed to update values', message: cause instanceof Error ? cause.message : String(cause) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal opened onClose={onClose} title={<Text fw={700} size="lg">{initialSnapshot ? 'Portfolio Snapshot' : 'Update values'}</Text>}
      size="lg" closeOnClickOutside={!changes && !saving} closeOnEscape={!saving} withCloseButton={!saving}>
      <Stack gap="sm">
        <Text size="sm" c="dimmed">
          Check cash and positions against your bank. Changing a value keeps the invested amount.
          Edit the return to recalculate it. Confirm unchanged positions only after checking both amounts.
        </Text>
        {groups.map(({ account, positions, cash, before, after }) => {
          const { id, name, currency } = account;
          const fmt = (n: number) => money(n, currency);
          return (
            <Paper key={id} withBorder p="sm" radius="md">
              <Group justify="space-between" gap="xs">
                <Box style={{ flex: '1 1 125px' }}>
                  <Text fw={650} size="sm">{name} · {currency}</Text>
                  {account.institution && <Text size="xs" c="dimmed">{account.institution}</Text>}
                  <LastCheck account={account} />
                  {cash === account.balance_minor && balance(account) !== '' && confirm('cash' + id, 'cash in ' + name)}
                </Box>
                <NumberInput size="xs" disabled={checks['cash' + id]} label="Cash balance" aria-label={`Cash balance for ${name}`}
                  style={{ flex: '0 1 150px' }} min={0} decimalScale={2} fixedDecimalScale hideControls
                  value={balance(account)} error={balance(account) === '' && 'Enter a balance or zero'}
                  description={cash !== account.balance_minor && `Was ${fmt(account.balance_minor)}`}
                  onChange={v => setAccountBalances(prev => ({ ...prev, [id]: v === '' ? '' : Number(v) }))} />
              </Group>
              {positions.map(({ h, amount, pct, basis, changed }) => {
                const title = h.instrument_name || h.instrument_isin;
                const pnl = amount - basis;
                return (
                  <Box key={h.id}>
                    <Divider my="sm" />
                    <Group gap="xs" align="center">
                      <Box style={{ flex: '1 1 175px' }}>
                        <Text size="sm" fw={600}>{title}</Text>
                        <Text size="xs" c="dimmed">{h.instrument_isin}</Text>
                        <LastCheck holding={h} />
                        {!changed && value(h) !== '' && confirm('holding' + h.id, title + ' in ' + name)}
                      </Box>
                      <SimpleGrid cols={2} spacing="xs" style={{ flex: '1 1 260px', minWidth: 0 }}>
                        <NumberInput size="xs" min={0} decimalScale={2} fixedDecimalScale hideControls
                          disabled={checks['holding' + h.id]} label="Value" aria-label={`Value for ${title} in ${name}`}
                          value={value(h)} error={value(h) === '' && 'Enter a value or zero'}
                          onChange={v => setHoldingValues(prev => ({ ...prev, [h.id]: v === '' ? '' : Number(v) }))} />
                        <NumberInput size="xs" decimalScale={2} placeholder="—" suffix="%" hideControls
                          disabled={checks['holding' + h.id]} label="Return" aria-label={`Return for ${title} in ${name}`} value={pct}
                          error={invalidReturn(h) && 'Clear the return or use a positive value and a return above −100%'}
                          onChange={v => setHoldingReturns(prev => ({ ...prev, [h.id]: v === '' ? '' : Number(v) }))}
                          rightSection={<Tooltip label="Toggle gain or loss">
                            <ActionIcon size={20} variant="subtle" aria-label={`Toggle gain or loss for ${title} in ${name}`}
                              disabled={!pct || checks['holding' + h.id]} onClick={() => setHoldingReturns(prev => ({ ...prev, [h.id]: -Number(pct) }))}>±</ActionIcon>
                          </Tooltip>} />
                      </SimpleGrid>
                    </Group>
                    {value(h) !== '' && !invalidReturn(h) && <Group gap="xs" justify="space-between" mt={6}>
                      <Text size="xs" c={changed ? 'teal' : 'dimmed'}>
                        {amount !== h.value_minor && `Value ${fmt(h.value_minor)} → ${fmt(amount)} · `}
                        Invested {basis !== h.invested_minor && `${fmt(h.invested_minor)} → `}{fmt(basis)}
                      </Text>
                      <Text size="xs" fw={600} c={!basis ? 'dimmed' : pnl >= 0 ? 'teal' : 'red'}>
                        {basis ? `Gain / loss ${fmt(pnl)}` : 'No cost basis'}
                      </Text>
                    </Group>}
                  </Box>
                );
              })}
              {!invalid && before !== after && (
                <Text size="xs" mt="xs" fw={600}>Account total {fmt(before)} → {fmt(after)}</Text>
              )}
            </Paper>
          );
        })}

        {!invalid && <Stack gap={4} aria-live="polite">
          <Text size="sm" fw={650}>{edits} {edits === 1 ? 'entry changed' : 'entries changed'}
            {confirmations > 0 && ` · ${confirmations} unchanged to confirm`}
          </Text>
          {[...totals].map(([currency, row]) => (
            <Group key={currency} justify="space-between" gap={4}>
              <Text fw={600} size="sm">
                {currency} total · {row.before !== row.after && `${money(row.before, currency)} → `}{money(row.after, currency)}
              </Text>
              <Text size="xs" c="dimmed">Invested {money(row.invested, currency)}
                {row.invested > 0 && ` · Gain / loss ${money(row.value - row.invested, currency)} (${((row.value - row.invested) / row.invested * 100).toFixed(1)}%)`}
              </Text>
            </Group>
          ))}
        </Stack>}
        <Divider />
        <Checkbox checked={saveSnapshot} onChange={e => setSaveSnapshot(e.currentTarget.checked)}
          label="Save dated snapshot with this update" />
        {saveSnapshot && <TextInput size="xs" type="date" label="Snapshot date" value={observedOn}
          error={!observedOn && 'Choose a snapshot date'} onChange={e => setObservedOn(e.currentTarget.value)} />}
        <Group justify="end">
          <Button variant="subtle" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button color="teal" disabled={invalid || !groups.length || (saveSnapshot ? !observedOn : !changes)}
            onClick={handleSave} loading={saving}>
            {saveSnapshot ? 'Save snapshot' : 'Update values'}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
