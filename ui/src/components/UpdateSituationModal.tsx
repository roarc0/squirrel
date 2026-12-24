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
  Table,
  Badge,
  Divider,
  ActionIcon,
  Tooltip,
} from '@mantine/core';
import { LastEdit } from './LastEdit';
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
  const [saving, setSaving] = useState(false);

  const balance = (a: Account) => accountBalances[a.id] ?? a.balance_minor / 100;
  const value = (h: Holding) => holdingValues[h.id] ?? h.value_minor / 100;
  const gain = (h: Holding) => holdingReturns[h.id] ?? shownReturn(h, minor(value(h)));
  const incomplete = [...Object.values(accountBalances), ...Object.values(holdingValues)].includes('');
  const invalidReturn = (h: Holding) => {
    const pct = holdingReturns[h.id];
    return typeof pct === 'number' && pct !== shownReturn(h, minor(value(h))) && (pct <= -100 || minor(value(h)) === 0);
  };

  const prevCash = activeAccounts.reduce((sum, a) => sum + a.balance_minor, 0);
  const newCash = activeAccounts.reduce((sum, a) => sum + minor(balance(a)), 0);

  const prevHoldings = holdings.reduce((sum, h) => sum + h.value_minor, 0);
  const newHoldings = holdings.reduce((sum, h) => sum + minor(value(h)), 0);

  const totalCalculatedInvested = holdings.reduce((sum, h) => {
    const valMinor = minor(value(h));
    const retPct = gain(h);
    return sum + investedBasis(h, valMinor, retPct);
  }, 0);
  const totalHoldingPnL = newHoldings - totalCalculatedInvested;

  const prevTotal = prevCash + prevHoldings;
  const newTotal = newCash + newHoldings;
  const diff = newTotal - prevTotal;

  const handleSave = async () => {
    setSaving(true);
    try {
      const replaceId = saveSnapshot ? confirmReplacement(snapshots, observedOn) : 0;
      if (replaceId === null) return;
      const accountUpdates = activeAccounts.filter(a => minor(balance(a)) !== a.balance_minor).map(a => ({
        accountId: BigInt(a.id),
        balanceMinor: BigInt(minor(balance(a))),
      }));

      const holdingUpdates = holdings.flatMap(h => {
        const valMinor = minor(value(h));
        const retPct = gain(h);
        const invMinor = investedBasis(h, valMinor, retPct);
        if (valMinor === h.value_minor && invMinor === h.invested_minor) return [];
        return {
          holdingId: BigInt(h.id),
          valueMinor: BigInt(valMinor),
          investedMinor: invMinor === h.invested_minor ? undefined : BigInt(invMinor),
        };
      });

      await updateSituation({
        accountUpdates,
        holdingUpdates,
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

  const currency = activeAccounts[0]?.currency ?? 'EUR';
  const mixed = activeAccounts.some(a => a.currency !== currency);
  const fmt = (minor: number) => money(minor, currency);

  return (
    <Modal
      opened
      onClose={onClose}
      title={<Text fw={700} size="lg">{initialSnapshot ? 'Portfolio Snapshot' : 'Update values'}</Text>}
      size="xl"
    >
      <Stack gap="md">
        <Text size="sm" c="dimmed">
          Review cash, investment values and returns across all active accounts. Edit dates include notes and PAC changes.
          Check amounts flagged after seven days or when the date is unknown.
        </Text>

        <Paper withBorder p="sm" radius="md">
          <Text fw={600} size="sm" mb="xs">Account Cash Balances</Text>
          <Table.ScrollContainer minWidth={430}>
            <Table verticalSpacing="xs">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Account</Table.Th>
                  <Table.Th>Institution</Table.Th>
                  <Table.Th style={{ textAlign: 'right' }}>Cash Balance</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {activeAccounts.map(acc => (
                  <Table.Tr key={acc.id}>
                    <Table.Td>
                      <Text fw={500} size="sm">{acc.name}</Text>
                      <LastEdit at={acc.updated_at} />
                    </Table.Td>
                    <Table.Td>
                      <Text size="xs" c="dimmed">{acc.institution || '—'}</Text>
                    </Table.Td>
                    <Table.Td style={{ width: 180 }}>
                      <NumberInput
                        aria-label={`Cash balance for ${acc.name}`}
                        min={0}
                        decimalScale={2}
                        fixedDecimalScale
                        prefix={`${acc.currency === 'EUR' ? '€' : acc.currency} `}
                        value={balance(acc)}
                        error={balance(acc) === '' && 'Enter a balance or zero'}
                        onChange={val => setAccountBalances(prev => ({ ...prev, [acc.id]: val === '' ? '' : Number(val) }))}
                        size="xs"
                      />
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </Paper>

        {holdings.length > 0 && (
          <Paper withBorder p="sm" radius="md">
            <Group justify="space-between" align="baseline" mb="xs">
              <Text fw={600} size="sm">Holdings Valuation & Performance</Text>
              <Text size="xs" c="dimmed">Edit the return to recalculate invested capital. Price changes alone preserve it.</Text>
            </Group>
            <Table.ScrollContainer minWidth={770}>
              <Table verticalSpacing="xs">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Holding</Table.Th>
                    <Table.Th>ISIN / Account</Table.Th>
                    <Table.Th style={{ width: 155 }}>Current Value</Table.Th>
                    <Table.Th style={{ width: 145 }}>Gain / Loss %</Table.Th>
                    <Table.Th style={{ textAlign: 'right', width: 170 }}>Calculated Invested</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {holdings.map(h => {
                    const valMinor = minor(value(h));
                    const retPct = gain(h);
                    const invMinor = investedBasis(h, valMinor, retPct);
                    const pnlMinor = valMinor - invMinor;
                    const isPositive = pnlMinor > 0;
                    const isNegative = pnlMinor < 0;

                    return (
                      <Table.Tr key={h.id}>
                        <Table.Td>
                          <Text fw={600} size="sm">{h.instrument_name || h.instrument_isin}</Text>
                          <LastEdit at={h.updated_at} />
                        </Table.Td>
                        <Table.Td>
                          <Text size="xs" c="dimmed">{h.account_name} · {h.instrument_isin}</Text>
                        </Table.Td>
                        <Table.Td>
                          <NumberInput
                            decimalScale={2}
                            aria-label={`Value for ${h.instrument_name || h.instrument_isin} in ${h.account_name}`}
                            fixedDecimalScale
                            min={0}
                            prefix={`${h.currency ?? currency} `}
                            value={value(h)}
                            error={value(h) === '' && 'Enter a value or zero'}
                            onChange={val => setHoldingValues(prev => ({ ...prev, [h.id]: val === '' ? '' : Number(val) }))}
                            size="xs"
                          />
                        </Table.Td>
                        <Table.Td>
                          <NumberInput
                            decimalScale={2}
                            aria-label={`Return for ${h.instrument_name || h.instrument_isin} in ${h.account_name}`}
                            placeholder="—"
                            suffix="%"
                            value={retPct}
                            error={invalidReturn(h) && 'Clear the return or enter a positive value and a return above −100%'}
                            onChange={val => setHoldingReturns(prev => ({ ...prev, [h.id]: val === '' ? '' : Number(val) }))}
                            size="xs"
                            styles={{
                              input: {
                                color: typeof retPct === 'number' && retPct > 0
                                  ? 'var(--mantine-color-teal-6)'
                                  : typeof retPct === 'number' && retPct < 0
                                  ? 'var(--mantine-color-red-6)'
                                  : undefined,
                                fontWeight: typeof retPct === 'number' && retPct !== 0 ? 600 : 400,
                              }
                            }}
                            rightSection={
                              <Tooltip label="Toggle gain (+) / loss (-)" withArrow position="top">
                                <ActionIcon
                                  size={20}
                                  variant="subtle"
                                  color={typeof retPct === 'number' && retPct < 0 ? 'red' : 'teal'}
                                  aria-label="Toggle gain or loss"
                                  onClick={() => {
                                    const cur = gain(h);
                                    if (typeof cur === 'number' && cur !== 0) {
                                      setHoldingReturns(prev => ({ ...prev, [h.id]: -cur }));
                                    }
                                  }}
                                >
                                  <Text size="xs" fw={700}>±</Text>
                                </ActionIcon>
                              </Tooltip>
                            }
                          />
                        </Table.Td>
                        <Table.Td style={{ textAlign: 'right' }}>
                          <Text fw={650} size="sm">{money(invMinor, h.currency ?? currency)}</Text>
                          <Text size="xs" c={isPositive ? 'teal' : isNegative ? 'red' : 'dimmed'} fw={500}>
                            {isPositive ? '+' : ''}{money(pnlMinor, h.currency ?? currency)} ({typeof retPct === 'number' ? `${retPct >= 0 ? '+' : ''}${retPct.toFixed(2)}%` : '—'})
                          </Text>
                        </Table.Td>
                      </Table.Tr>
                    );
                  })}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          </Paper>
        )}

        <Paper withBorder p="md" radius="md" bg="var(--mantine-color-body)">
          <Group justify="space-between" align="center">
            <Stack gap={2}>
              <Checkbox
                checked={saveSnapshot}
                onChange={e => setSaveSnapshot(e.currentTarget.checked)}
                label={<Text size="sm" fw={500}>Save dated snapshot with this update</Text>}
              />
              {saveSnapshot && (
                <Group gap="xs" mt={4}>
                  <Text size="xs" c="dimmed">Snapshot Date:</Text>
                  <TextInput
                    size="xs"
                    type="date"
                    value={observedOn}
                    onChange={e => setObservedOn(e.currentTarget.value)}
                    style={{ width: 140 }}
                  />
                </Group>
              )}
            </Stack>

            {mixed ? <Text size="sm">Totals are separate by currency.</Text> : <Group gap="xl">
              {holdings.length > 0 && (
                <Stack gap={0} align="end">
                  <Text size="xs" c="dimmed">Invested Basis</Text>
                  <Text fw={600} size="sm">{fmt(totalCalculatedInvested)}</Text>
                  <Text size="xs" c={totalHoldingPnL >= 0 ? 'teal' : 'red'} fw={500}>
                    {totalHoldingPnL >= 0 ? '+' : ''}{fmt(totalHoldingPnL)} ({totalCalculatedInvested > 0 ? `${(totalHoldingPnL / totalCalculatedInvested * 100).toFixed(1)}%` : '0%'})
                  </Text>
                </Stack>
              )}
              <Stack gap={0} align="end">
                <Text size="xs" c="dimmed">New Total Assets</Text>
                <Text fw={700} size="lg">{fmt(newTotal)}</Text>
                {diff !== 0 && (
                  <Badge color={diff > 0 ? 'teal' : 'red'} size="sm" variant="light">
                    {diff > 0 ? '+' : ''}{fmt(diff)} vs current
                  </Badge>
                )}
              </Stack>
            </Group>}
          </Group>
        </Paper>

        <Divider />

        <Group justify="end">
          <Button variant="subtle" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button color="teal" disabled={incomplete || holdings.some(invalidReturn)} onClick={handleSave} loading={saving}>
            {saveSnapshot ? 'Save snapshot' : 'Update values'}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
