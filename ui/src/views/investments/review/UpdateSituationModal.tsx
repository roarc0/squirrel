import { useState } from 'react';
import { Alert, Box, Button, Checkbox, Divider, Group, Modal, NumberInput, Paper, Stack, Text, TextInput } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconPlus } from '@tabler/icons-react';
import { snapshotClient, type Account, type Holding, type Instrument, type Snapshot } from '../../../api';
import { LastCheck } from '../../../components/LastCheck';
import { localDateISO, money } from '../../../utils/format';
import { confirmReplacement } from '../../../utils/snapshot';
import { InstrumentSelect } from '../InstrumentSelect';
import { PositionRow } from './PositionRow';
import { newPosition, reviewPortfolio, reviewUpdates, startReview, validAmount, type AccountDraft } from './review';

type Props = {
  initialSnapshot: boolean;
  onClose: () => void;
  accounts: Account[];
  holdings: Holding[];
  instruments: Instrument[];
  defaultTaxBps: number;
  snapshots: Snapshot[];
  reload: () => Promise<void>;
};

export function UpdateSituationModal({ initialSnapshot, onClose, accounts, holdings, instruments, defaultTaxBps, snapshots, reload }: Props) {
  const [drafts, setDrafts] = useState(() => startReview(accounts, holdings));
  const [picker, setPicker] = useState<number>();
  const [reviewed, setReviewed] = useState(false);
  const [saveSnapshot, setSaveSnapshot] = useState(initialSnapshot);
  const [observedOn, setObservedOn] = useState(localDateISO);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const review = reviewPortfolio(drafts);
  const { groups, totals, edits, confirmations, operations, invalid } = review;
  const ready = !invalid && groups.length > 0 && (saveSnapshot ? !!observedOn : edits + confirmations > 0)
    && (!operations.length || reviewed);

  const update = (draft: AccountDraft, patch: Partial<AccountDraft>) => {
    setReviewed(false);
    setError('');
    setDrafts(rows => rows.map(row => row.account.id === draft.account.id ? { ...row, ...patch } : row));
  };

  const handleSave = async () => {
    if (!ready || saving) return;
    const replaceId = saveSnapshot ? confirmReplacement(snapshots, observedOn) : 0;
    if (replaceId === null) return;
    setSaving(true);
    try {
      await snapshotClient.updateSituation({
        ...reviewUpdates(review), saveSnapshot, replaceId: BigInt(replaceId),
        observedOn: saveSnapshot ? observedOn : undefined,
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setSaving(false);
      return;
    }
    notifications.show({ color: 'teal', message: saveSnapshot ? 'Changes saved and snapshot recorded.' : 'Changes saved.' });
    await reload();
    onClose();
  };

  return (
    <Modal opened onClose={onClose} title={<Text fw={700} size="lg">{initialSnapshot ? 'Portfolio Snapshot' : 'Update values'}</Text>}
      size="lg" closeOnClickOutside={!edits && !confirmations && !saving} closeOnEscape={!saving} withCloseButton={!saving}>
      <Stack gap="sm" inert={saving}>
        <Text size="sm" c="dimmed">
          Check each account against your bank. Edit invested capital directly or enter the return to calculate it.
          Confirm unchanged positions only after checking both amounts.
        </Text>
        {groups.map(({ draft, positions, cashChanged, before, after }) => {
          const { account, balance, confirmed } = draft;
          const { id, name, currency } = account;
          const fmt = (n: number) => money(n, currency);
          const held = new Set(draft.positions.map(p => p.instrumentId));
          const available = picker === id ? instruments.filter(i => !held.has(i.id)) : [];
          return (
            <Paper key={id} withBorder p="sm" radius="md">
              <Group justify="space-between" gap="xs">
                <Box style={{ flex: '1 1 125px' }}>
                  <Text fw={650} size="sm">{name} · {currency}</Text>
                  {account.institution && <Text size="xs" c="dimmed">{account.institution}</Text>}
                  <LastCheck account={account} />
                  {!cashChanged && validAmount(balance) && <Checkbox size="xs" mt={4} label="Confirm unchanged"
                    aria-label={`Confirm unchanged cash in ${name}`} checked={!!confirmed}
                    onChange={e => update(draft, { confirmed: e.currentTarget.checked })} />}
                </Box>
                <NumberInput size="xs" disabled={confirmed} label="Cash balance" aria-label={`Cash balance for ${name}`}
                  style={{ flex: '0 1 150px' }} min={0} decimalScale={2} fixedDecimalScale hideControls
                  value={balance} error={!validAmount(balance) && 'Enter a balance or zero'}
                  description={cashChanged && `Was ${fmt(account.balance_minor)}`}
                  onChange={balance => update(draft, { balance })} />
              </Group>
              {positions.map((position, index) => (
                <Box key={position.draft.instrumentId}>
                  <Divider my="sm" />
                  <PositionRow account={account} position={position} onChange={next => {
                    const rows = [...draft.positions];
                    if (next) rows[index] = next;
                    else rows.splice(index, 1);
                    update(draft, { positions: rows });
                  }} />
                </Box>
              ))}
              <Divider my="sm" />
              {picker === id && (available.length ? (
                <InstrumentSelect label={`Instrument for ${name}`} value={null} instruments={available}
                  onChange={value => {
                    const instrument = available.find(i => i.id === Number(value));
                    if (!instrument) return;
                    update(draft, { positions: [...draft.positions, newPosition(instrument, defaultTaxBps)] });
                    setPicker(undefined);
                  }} />
              ) : <Text size="xs" c="dimmed">No other instruments available. Add one to the catalog first.</Text>)}
              <Group justify="space-between" gap="xs" mt={picker === id ? 'xs' : 0}>
                <Button variant="light" size="compact-sm" leftSection={picker !== id && <IconPlus size={14} />}
                  aria-label={picker === id ? 'Cancel instrument selection' : `Add position to ${name}`}
                  onClick={() => setPicker(picker === id ? undefined : id)}>
                  {picker === id ? 'Cancel selection' : 'Add position'}
                </Button>
                {!invalid && <Text size="xs" fw={600}>Account total {before !== after && `${fmt(before)} → `}{fmt(after)}</Text>}
              </Group>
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
                {row.missingBasis ? ' · Incomplete cost basis' : row.invested > 0 && ` · Gain / loss ${money(row.value - row.invested, currency)} (${((row.value - row.invested) / row.invested * 100).toFixed(1)}%)`}
              </Text>
            </Group>
          ))}
        </Stack>}
        {operations.length > 0 && <Paper withBorder p="sm" radius="md">
          <Stack gap={6}>
            {operations.map((label, index) => <Text key={index} size="sm" fw={600}>{label}</Text>)}
            <Text size="xs" c="dimmed">Cash changes only if you edit it. Removed entries cannot be undone after saving.</Text>
            <Checkbox label="I reviewed these position changes" checked={reviewed} disabled={invalid}
              onChange={e => setReviewed(e.currentTarget.checked)} />
          </Stack>
        </Paper>}
        <Divider />
        <Checkbox checked={saveSnapshot} onChange={e => setSaveSnapshot(e.currentTarget.checked)}
          label="Save dated snapshot with this update" />
        {saveSnapshot && <TextInput size="xs" type="date" label="Snapshot date" value={observedOn}
          error={!observedOn && 'Choose a snapshot date'} onChange={e => setObservedOn(e.currentTarget.value)} />}
        {error && <Alert color="red" title="Could not save changes">{error}</Alert>}
        <Group justify="end">
          <Button variant="subtle" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button color="teal" disabled={!ready} onClick={handleSave} loading={saving}>
            {saveSnapshot ? 'Save snapshot' : 'Update values'}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
