import { useEffect, useState } from 'react';
import { Alert, Box, Button, Checkbox, Divider, Group, Modal, NumberInput, Paper, Stack, Text, TextInput } from '@mantine/core';
import { readDraft, storeDraft, type TypedDraft } from './reviewDraft';
import { ReviewHistory } from './ReviewHistory';
import { recoverReview } from './recovery';
import { saveReview } from './saveReview';
import { IconPlus, IconTable } from '@tabler/icons-react';
import { holdingClient, type Account, type Holding, type Instrument, type Snapshot } from '../../../api';
import { LastCheck } from '../../../components/LastCheck';
import { localDateISO, money } from '../../../utils/format';
import { confirmReplacement } from '../../../utils/snapshot';
import { InstrumentSelect } from '../InstrumentSelect';
import { PositionRow } from './PositionRow';
import { ReviewRecovery, latestReview } from './ReviewRecovery';
import { QuickCash } from './QuickCash';
import { QuickEntry } from './QuickEntry';
import './review.css';
import { focusReview, newPosition, reviewPortfolio, startReview, validAmount, type AccountDraft, type ReviewScope } from './review';

type Props = {
  userKey: string;
  initialCash: boolean;
  initialScope?: ReviewScope;
  onClose: () => void;
  accounts: Account[];
  holdings: Holding[];
  instruments: Instrument[];
  defaultTaxBps: number;
  snapshots: Snapshot[];
  reload: () => Promise<void>;
};

export function UpdateSituationModal({ userKey, initialCash, initialScope, onClose:close, accounts, holdings, instruments, defaultTaxBps, snapshots, reload }: Props) {
  const [resume,setResume] = useState(() => readDraft(userKey));
  const [typed,setTyped] = useState<TypedDraft>();
  const [history,setHistory] = useState(false);
  const [storageFailed,setStorageFailed] = useState(false);
  const onClose = () => { storeDraft(userKey); close(); };
  const [drafts, setDrafts] = useState(() => startReview(accounts, holdings));
  const [focus, setFocus] = useState<ReviewScope | 'all' | 'review' | 'pending'>(initialScope ?? 'all');
  const [quickID, setQuickID] = useState(initialScope?.quick ? initialScope.accountIds[0] : undefined);
  const [picker, setPicker] = useState<number>();
  const [reviewed, setReviewed] = useState(false);
  const [cashOnly, setCashOnly] = useState(initialCash);
  const [saveSnapshot, setSaveSnapshot] = useState(false);
  const [observedOn, setObservedOn] = useState(localDateISO);
  const [saving, setSaving] = useState(false);
  const [latest,setLatest] = useState<AccountDraft[]>();
  const [error, setError] = useState('');
  const review = reviewPortfolio(drafts);
  const { groups, totals, edits, confirmations, operations, invalid } = review;
  const { groups: visible, cashDue, positionsDue, pendingOutside } = focusReview(groups, focus);
  const amount = typeof focus === 'object' ? focus.amount : undefined;
  const due = cashDue + positionsDue;
  const removing = groups.some(group => group.positions.some(p => p.draft.action === 'remove'));
  const ready = !invalid && groups.length > 0 && (saveSnapshot ? !!observedOn : edits + confirmations > 0)
    && (!operations.length || reviewed);

  const dirty = Boolean(typed || saveSnapshot || edits || confirmations || invalid);
  useEffect(() => {
    if (!resume && !saving) setStorageFailed(!storeDraft(userKey, dirty ? {drafts,saveSnapshot,observedOn,typed} : undefined));
  },[userKey,resume,saving,dirty,drafts,saveSnapshot,observedOn,typed]);

  const update = (draft: AccountDraft, patch: Partial<AccountDraft>) => {
    setReviewed(false);
    setError('');
    setDrafts(rows => rows.map(row => row.account.id === draft.account.id ? { ...row, ...patch } : row));
  };

  const loadLedger = async (draft: AccountDraft) => {
    if (draft.ledger || draft.loading) return;
    const { id, currency } = draft.account;
    update(draft, { loading: true, ledgerError: undefined });
    try {
      const { activity } = await holdingClient.listInvestmentRecords({ accountId: BigInt(id), currency });
      update(draft, { ledger: activity, loading: false });
    } catch (cause) {
      update(draft, { loading: false, ledgerError: cause instanceof Error ? cause.message : String(cause) });
    }
  };

  const handleSave = async () => {
    if (!ready || saving) return;
    const replaceId = saveSnapshot ? confirmReplacement(snapshots, observedOn) : 0;
    if (replaceId === null) return;
    setSaving(true);
    try {
      await saveReview(review, saveSnapshot ? {observedOn,replaceId} : undefined);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setSaving(false);
      return;
    }
    await reload();
    onClose();
  };

  if (resume) return <Modal opened title="Unfinished review" onClose={close} withCloseButton={!saving}
    closeOnClickOutside={!saving} closeOnEscape={!saving}>
    <Stack gap="sm">
      <Text size="sm">This tab has unsaved edits. Resume to check them against the latest amounts before saving.</Text>
      {error && <Alert color="red">{error}</Alert>}
      <Group justify="space-between">
        <Button color="red" variant="subtle" disabled={saving} onClick={() => {
          storeDraft(userKey); setResume(undefined); setError('');
        }}>Discard draft</Button>
        <Button loading={saving} onClick={async () => {
          setSaving(true);
          try {
            const fresh = await latestReview(resume.drafts);
            const recovered = recoverReview(resume.drafts,fresh,[]);
            setDrafts(recovered.differences.length ? resume.drafts : recovered.drafts);
            if (recovered.differences.length) setLatest(fresh);
            setQuickID(resume.typed?.accountId);
            setTyped(resume.typed);
            setSaveSnapshot(resume.saveSnapshot);
            setObservedOn(resume.observedOn);
            setCashOnly(false); setFocus('pending'); setResume(undefined); setError('');
          } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
          finally { setSaving(false); }
        }}>Resume review</Button>
      </Group>
    </Stack>
  </Modal>;

  if (history) return <ReviewHistory back={() => setHistory(false)} done={async () => { onClose(); await reload(); }} />;

  if (latest) return <ReviewRecovery previous={drafts} latest={latest} onBack={() => setLatest(undefined)}
    onApply={next => {
      setDrafts(next);
      setLatest(undefined);
      setError('');
      setReviewed(false);
      setFocus('pending');
    }} />;

  const failure = error && <Alert color="red" title="Could not save changes">
    <Stack gap="xs" align="start">
      {error}
      <Button variant="default" size="xs" disabled={saving || invalid} onClick={async () => {
        setSaving(true);
        try { setLatest(await latestReview(drafts)); }
        catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
        finally { setSaving(false); }
      }}>Compare latest</Button>
    </Stack>
  </Alert>;
  if (cashOnly) return <QuickCash review={review} update={update} saving={saving} error={failure}
    onSave={handleSave} onClose={onClose} onFull={() => setCashOnly(false)} />;

  const leaveQuick = () => { setQuickID(undefined); setTyped(undefined); };
  const quick = drafts.find(d => d.account.id === quickID);
  if (quick) return <QuickEntry key={quickID} userKey={userKey} restored={typed} onTyped={setTyped} instruments={instruments} defaultTaxBps={defaultTaxBps}
    draft={quick} drafts={drafts} date={saveSnapshot && observedOn ? observedOn : localDateISO()}
    onAccount={setQuickID} loadLedger={loadLedger} onCancel={leaveQuick}
    onClose={initialScope?.quick && !edits && !confirmations ? onClose : leaveQuick}
    onApply={next => {
      update(quick, next);
      setFocus('pending');
      leaveQuick();
    }} />;

  return (
    <Modal opened onClose={onClose} title={<Text fw={700} size="lg">Update values</Text>}
      size="lg" closeOnClickOutside={!edits && !confirmations && !saving} closeOnEscape={!saving} withCloseButton={!saving}>
      <Stack gap="sm" inert={saving}>
        <Group justify="space-between" gap={4}>
          <Text size="xs" c={storageFailed ? 'orange' : 'dimmed'}>{storageFailed ? 'Draft storage unavailable' :
            dirty ? 'Draft kept in this tab until saved or cancelled' : 'Recent updates and undo'}</Text>
          {!dirty && <Button variant="subtle" size="compact-xs" onClick={() => setHistory(true)}>Review history</Button>}
        </Group>
        <Stack gap={5}>
          {!amount && !!drafts.length && <Paper withBorder p="xs" radius="md">
            <Group gap="sm" wrap="nowrap">
              <Button variant="light" size="sm" style={{flexShrink:0}} leftSection={<IconTable size={16}/>} onClick={() => {
                const group = visible.find(g => g.positions.length) ?? visible[0] ?? groups[0];
                setQuickID(group.draft.account.id);
              }}>Quick entry</Button>
              <Text size="xs" c="dimmed">Type or paste values and activity for one account.</Text>
            </Group>
          </Paper>}
          {amount && <Text size="xs" c="dimmed">Edit or confirm only the selected amounts. Show all to review other fields.</Text>}
          {!amount && focus !== 'pending' && <Text size="xs" c="dimmed">Edit amounts below or enter a return to calculate invested capital. PAC estimates never create purchases.</Text>}
          {(initialScope || due > 0 || edits + confirmations > 0 || focus === 'pending') && (
            <Group gap={5} role="group" aria-label="Update focus">
              {initialScope && <Button size="compact-xs" variant={typeof focus === 'object' ? 'light' : 'default'}
                aria-pressed={typeof focus === 'object'} onClick={() => setFocus(initialScope)}>Selection</Button>}
              <Button size="compact-xs" variant={focus === 'all' ? 'light' : 'default'}
                aria-pressed={focus === 'all'} onClick={() => setFocus('all')}>Show all</Button>
              {(edits + confirmations > 0 || focus === 'pending') && <Button size="compact-xs" variant={focus === 'pending' ? 'light' : 'default'}
                aria-pressed={focus === 'pending'} onClick={() => setFocus('pending')}>Changes ({edits + confirmations})</Button>}
              {due > 0 && <Button size="compact-xs" color="orange" variant={focus === 'review' ? 'light' : 'default'}
                aria-pressed={focus === 'review'} onClick={() => setFocus('review')}>Needs review ({due})</Button>}
            </Group>
          )}
          {focus !== 'pending' && due > 0 && <Text size="xs" c="dimmed">
            Due across all accounts · {cashDue} cash {cashDue === 1 ? 'balance' : 'balances'} · {positionsDue} {positionsDue === 1 ? 'position' : 'positions'}
          </Text>}
          {focus !== 'all' && <Text size="xs" aria-live="polite">
            {typeof focus === 'object' && <strong>{focus.label} · </strong>}
            {focus === 'pending' ? 'Only pending changes shown. ' : pendingOutside && 'Pending changes outside this filter stay visible. '}
            Totals and snapshots include all active accounts.
          </Text>}
        </Stack>
        {!visible.length && groups.length > 0 && <Text size="sm">No entries in this selection. Choose Show all to see every account.</Text>}
        {visible.map(({ draft, positions, cashChanged, cash, before, after, showCash, monthly, mismatch, investments }) => {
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
                  {showCash && <LastCheck account={account} />}
                  {showCash && !cashChanged && validAmount(balance) && <Checkbox size="xs" mt={4} label="Confirm unchanged"
                    aria-label={`Confirm unchanged cash in ${name}`} checked={!!confirmed}
                    onChange={e => update(draft, { confirmed: e.currentTarget.checked })} />}
                </Box>
                {showCash && <NumberInput size="xs" disabled={confirmed} label="Cash balance" aria-label={`Cash balance for ${name}`}
                  style={{ flex: '0 1 150px' }} min={0} decimalScale={2} fixedDecimalScale hideControls
                  value={balance} error={!validAmount(balance) && 'Enter a balance or zero'}
                  description={'Was ' + fmt(account.balance_minor) + (cashChanged && validAmount(balance) ? ' · Δ ' + fmt(cash - account.balance_minor) : '')}
                  onChange={balance => update(draft, { balance })} />}
              </Group>
              {draft.ledgerError && <Alert color="red" title="Could not load activity">{draft.ledgerError}
                <Button size="compact-xs" variant="subtle" onClick={() => void loadLedger(draft)}>Retry</Button>
              </Alert>}
              {positions.map(position => (
                <Box key={position.draft.instrumentId}>
                  <Divider my="sm" />
                  <PositionRow amount={amount} compact={focus === 'pending'} account={account} position={position}
                    date={saveSnapshot && observedOn ? observedOn : localDateISO()}
                    monthly={position.draft.original && monthly?.get(position.draft.original.id)}
                    onLoad={() => void loadLedger(draft)} onChange={next => {
                    const rows = next ? draft.positions.map(p => p === position.draft ? next : p)
                      : draft.positions.filter(p => p !== position.draft);
                    update(draft, { positions: rows });
                  }} />
                </Box>
              ))}
              <Divider my="sm" />
              {draft.statementTotal !== undefined && <Group gap={6} mb="xs" justify="space-between">
                <Text size="sm" role="status" fw={600} c={mismatch ? 'red' : 'teal'}>
                  {mismatch ? 'Check investments ' + fmt(investments) + ' · Bank total ' + fmt(draft.statementTotal)
                    : 'Investments match bank total · ' + fmt(investments)}
                </Text>
                <Button size="compact-xs" color="gray" variant="subtle" onClick={() => update(draft, {statementTotal:undefined})}>
                  Clear total check
                </Button>
              </Group>}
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
                {!amount && <Button variant="light" size="compact-sm" leftSection={picker !== id && <IconPlus size={14} />}
                  aria-label={picker === id ? 'Cancel instrument selection' : `Add position to ${name}`}
                  onClick={() => setPicker(picker === id ? undefined : id)}>
                  {picker === id ? 'Cancel selection' : 'Add position'}
                </Button>}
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
                {row.missingBasis ? ' · Incomplete cost basis' : row.invested > 0 && ` · Unrealized gain / loss ${money(row.value - row.invested, currency)} (${((row.value - row.invested) / row.invested * 100).toFixed(1)}%)`}
              </Text>
            </Group>
          ))}
        </Stack>}
        {operations.length > 0 && <Paper withBorder p="sm" radius="md">
          <Stack gap={6}>
            {operations.map((label, index) => <Text key={index} size="sm" fw={600}>{label}</Text>)}
            <Text size="xs" c="dimmed">Cash changes only if you edit it. Check all movements against your statement.</Text>
            {removing && <Text size="xs" c="red">Removed entries cannot be undone after saving.</Text>}
            <Checkbox label="I reviewed these position changes and statement entries" checked={reviewed} disabled={invalid}
              onChange={e => setReviewed(e.currentTarget.checked)} />
            {reviewed && !invalid && groups.flatMap(({draft, positions}) => positions.map(({activity, draft:p}) => {
              const period = activity?.period;
              if (!period) return null;
              const { id, currency, name } = draft.account;
              return <Text key={id + '/' + p.instrumentId} size="sm" fw={600}>
                {name} · {p.name} · {period.start} → {period.end} · Net result {money(period.gain, currency)}
                {period.rate !== undefined && ' (' + (period.rate * 100).toFixed(2) + '% estimated return)'}
              </Text>;
            }))}
          </Stack>
        </Paper>}
        <Divider />
        {review.updatesHistory && !saveSnapshot && <Text size="xs" c="dimmed">Updates today’s history across all active accounts. Later changes refine the same day.</Text>}
        <Checkbox size="xs" checked={saveSnapshot} onChange={e => { setReviewed(false); setSaveSnapshot(e.currentTarget.checked); }}
          label="Choose a different history date" />
        {saveSnapshot && <TextInput size="xs" type="date" label="Snapshot date" value={observedOn}
          error={!observedOn && 'Choose a snapshot date'} onChange={e => { setReviewed(false); setObservedOn(e.currentTarget.value); }} />}
        {saveSnapshot && groups.some(g => g.positions.some(p => p.draft.activity?.length)) &&
          <Text size="xs" c="dimmed">Changing the snapshot date keeps your activity dates as entered.</Text>}
        {failure}
        <Group justify="end" className="statement-actions" gap="xs">
          {edits + confirmations > 0 && <Text size="xs" c="dimmed" mr="auto">{edits + confirmations} pending</Text>}
          <Button variant="subtle" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button color="teal" disabled={!ready} onClick={handleSave} loading={saving}>
            {saveSnapshot ? 'Save snapshot' : 'Update values'}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
