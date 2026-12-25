import { LoadError } from '../../../components/LoadError';
import { useEffect, useRef, useState } from 'react';
import { ActionIcon, Box, Button, Checkbox, FileButton, Group, Modal, NativeSelect, Paper, SegmentedControl, Stack, Text, Textarea, TextInput } from '@mantine/core';
import { IconArrowRight, IconFileUpload } from '@tabler/icons-react';
import { localDateISO, money, relativeDate } from '../../../utils/format';
import { advance } from './advance';
import { StatementPreview } from './StatementPreview';
import type { TypedDraft } from './reviewDraft';
import type { AccountDraft } from './review';
import type { Instrument } from '../../../api';
import { useStatementImport } from './useStatementImport';
import { previewStatement, readMoney, reconcile, type InputRow, type Resolution } from './statement';

type Props = {
  restored?:TypedDraft; onTyped:(draft?:TypedDraft) => void;
  userKey: string; instruments: Instrument[]; defaultTaxBps: number;
  draft: AccountDraft; drafts: AccountDraft[]; date: string;
  onAccount: (id: number) => void; loadLedger: (draft: AccountDraft) => void;
  onApply: (next: AccountDraft) => void; onCancel: () => void; onClose: () => void;
};

const maxLength = 100000;

export function QuickEntry({restored, onTyped, userKey, instruments, defaultTaxBps, draft, drafts, date, onAccount, loadLedger, onApply, onCancel, onClose}: Props) {
  const {account, positions} = draft;
  const {currency} = account;
  const fmt = (n: number) => money(n, currency);
  const [mode, setMode] = useState('type');
  const [inputs, setInputs] = useState<Record<string, InputRow>>(restored?.inputs ?? {});
  const [text, setText] = useState('');
  const [choices, setChoices] = useState<Record<string, Resolution>>({});
  const [fileError, setFileError] = useState('');
  const [reading, setReading] = useState(false);
  const [expected, setExpected] = useState(restored?.expected ?? '');
  const [withGain, setWithGain] = useState(restored?.withGain ?? false);
  const [record, setRecord] = useState(restored?.record ?? false);
  const [closeDate, setCloseDate] = useState(restored?.closeDate ?? date);
  const form = useRef<HTMLDivElement>(null);
  const manual = mode === 'type';
  const movements = mode === 'movements';
  const ledgerNeeded = movements || record;
  useEffect(() => {
    onTyped(manual && (Object.values(inputs).some(i => i.value || i.gain) || expected)
      ? {accountId:account.id,inputs,expected,withGain,record,closeDate} : undefined);
  },[manual,account.id,inputs,expected,withGain,record,closeDate,onTyped]);
  useEffect(() => {
    if (ledgerNeeded && !draft.ledger && !draft.loading && !draft.ledgerError) loadLedger(draft);
  }, [draft, ledgerNeeded, loadLedger]);

  const [additions, setAdditions] = useState(new Map<string,string>());
  const resetChoices = () => { setAdditions(new Map()); setChoices({}); };
  const statement = useStatementImport(text, movements, userKey, account.id, currency, resetChoices);
  const source = manual ? Object.values(inputs).filter(r => r.value || r.gain) : statement.rows;
  const {rows, missing, count, draft:next} = previewStatement(draft, source, record ? closeDate : undefined, choices,
    mode === 'paste' ? {instruments, defaultTaxBps, additions} : undefined);
  const sums = reconcile(next ?? draft, expected);
  const dirty = Boolean(source.length || expected || text || reading);
  const blocked = !!fileError || reading || !next || (ledgerNeeded && !draft.ledger) ||
    (!movements && !!expected && sums?.difference !== 0) || (record && !closeDate);
  const byKey = new Map(rows.map(r => [r.key, r]));
  const errors = rows.some(r => r.error) || !!(text && !rows.length);
  const edit = (key:string, field:'value'|'gain', raw:string) => {
    setInputs(prev => ({...prev, [key]:{...(prev[key] ?? {key, value:''}), [field]:raw}}));
  };
  const discard = () => !dirty || window.confirm('Discard quick entry inputs? Earlier edits in the review will stay.');
  const clear = () => {
    statement.reset(); setInputs({}); resetChoices(); setExpected(''); setText(''); setFileError(''); setRecord(false);
  };
  const readFile = async (file: File | null) => {
    if (!file) return;
    if (file.size > maxLength) { setFileError('Choose a text file smaller than 100 KB.'); return; }
    setReading(true);
    try {
      const content = await file.text();
      if (!content.trim() || content.includes('\0') || content.includes('\uFFFD')) throw new Error();
      resetChoices(); setText(content); setFileError('');
    } catch { setFileError('Could not read the file. Paste the cells or choose a UTF-8 CSV.'); }
    finally { setReading(false); }
  };
  const useSaved = (key: string, name: string, value: number, checked?: string) =>
    <Group gap={5} mt={2}>
      <Button size="compact-xs" variant="light" color="gray" aria-label={'Use saved value for ' + name}
        onClick={() => edit(key, 'value', (value / 100).toFixed(2))}>Use {fmt(value)}</Button>
      <Text size="xs" c="dimmed" title={checked}>{checked ? relativeDate(checked) : 'Unchecked'}</Text>
    </Group>;
  const field = (key:string, name:string, gain = false) => <TextInput size="sm" inputMode="decimal" autoComplete="off"
    enterKeyHint="next" leftSection={gain && <ActionIcon size={22} variant="subtle" aria-label={'Switch gain or loss for ' + name}
      onClick={() => {
        const input = inputs[key]?.gain?.trim() ?? '';
        edit(key, 'gain', input.startsWith('-') ? input.slice(1) : '-' + input.replace(/^\+/, ''));
        form.current?.querySelector<HTMLInputElement>(`[data-gain="${key}"]`)?.focus();
      }}>±</ActionIcon>} data-gain={gain ? key : undefined}
    aria-label={(gain ? 'Gain or loss for ' : 'New value for ') + name}
    placeholder={gain ? '± 0.00' : '—'} value={(gain ? inputs[key]?.gain : inputs[key]?.value) ?? ''}
    onFocus={e => { if (e.currentTarget.value !== '-') e.currentTarget.select(); }} onKeyDown={advance}
    onChange={e => edit(key, gain ? 'gain' : 'value', e.currentTarget.value)} />;

  return <Modal opened title={<Group gap="xs">
    <Text fw={700} size="lg">Quick entry</Text>
    <Text size="xs" c="dimmed" style={{overflowWrap:'anywhere'}}>{account.name} · {currency}</Text>
  </Group>} size="lg"
    onClose={() => discard() && onClose()} closeOnClickOutside={!dirty} closeOnEscape={!dirty}>
    <Stack gap="sm" className="statement-sheet" ref={form}>
      <Group gap="xs" align="end">
        <NativeSelect label="Statement account" style={{flex:'1 1 200px',minWidth:0}} value={String(account.id)}
          disabled={dirty || drafts.length === 1} onChange={e => onAccount(Number(e.currentTarget.value))}
          data={drafts.map(d => ({value:String(d.account.id), label:d.account.name + ' · ' + d.account.currency}))} />
        {dirty && <Button variant="subtle" color="gray" size="xs" disabled={reading} onClick={clear}>Clear inputs</Button>}
      </Group>
      <SegmentedControl aria-label="Entry method" fullWidth disabled={reading} value={mode} size="sm"
        onChange={v => {
          if (dirty && !window.confirm('Clear these inputs and change the entry method?')) return;
          clear(); setMode(v);
        }}
        data={[{value:'type',label:'Type values'},{value:'paste',label:'Paste values'},{value:'movements',label:'Activity'}]} />
      {manual ? <>
        <Text size="sm" c="dimmed">Enter investment values or tap to confirm. Leave unchecked rows blank. Update cash in Accounts.</Text>
        <Checkbox size="xs" label={'Include gain / loss in ' + currency}
          disabled={Object.values(inputs).some(r => !!r.gain)} checked={withGain} onChange={e => setWithGain(e.currentTarget.checked)} />
        {withGain && <Text size="xs" c="dimmed">Enter a loss with a minus sign. Invested capital equals value minus gain or loss.</Text>}
        <Box className={'statement-grid' + (withGain ? ' with-gain' : '')}>
          <div className="statement-line statement-head"><span>Position · {currency}</span><span>New value</span>{withGain && <span>Gain / loss</span>}</div>
          {positions.map(p => {
            const row = byKey.get(p.isin ?? '');
            return <div key={p.instrumentId} className="statement-line">
              <Box>
                <Text size="sm" fw={600}>{p.name}</Text>
                <Text size="xs" c="dimmed">{p.isin}</Text>
                {p.original && p.isin && !p.action && useSaved(p.isin, p.name, p.original.value_minor, p.original.value_confirmed_at)}
              </Box>
              {p.isin && p.original && !p.action ? <>
                {field(p.isin,p.name)}
                {withGain && field(p.isin,p.name,true)}
              </> : <Text size="xs" c="dimmed">Use full review</Text>}
              {row && <Text size="xs" className="statement-note" c={row.error ? 'red' : 'teal'}>
                {row.error ?? (row.cents === row.previous ? 'Confirm value' : 'New value ' + fmt(row.cents!))}
                {row.basis !== undefined && ' · Invested ' + fmt(row.basis)}
                {row.skip && ' · ' + row.skip}
              </Text>}
            </div>;
          })}
        </Box>
      </> : <>
        {!text && <Text size="sm">{movements ? 'Paste daily totals. Use buy, sell, dividend or fee with positive amounts.' :
          'Paste a table with headers in any order, or just ISIN and value. Use CASH for the cash balance.'}</Text>}
        <Textarea label={movements ? 'ISIN · Date · Type · Amount' : 'ISIN · Value'} autosize minRows={2} maxRows={4}
          value={text} disabled={reading} spellCheck={false} autoComplete="off" onChange={e => {
            if (text.trimStart().split(/[\r\n]/,1)[0] !== e.currentTarget.value.trimStart().split(/[\r\n]/,1)[0]) statement.reset();
            resetChoices(); setText(e.currentTarget.value); setFileError(''); }}
          placeholder={movements ? 'IE00BK5BQT80;2025-01-31;buy;200,00' : 'IE00BK5BQT80;1.234,56\nCASH;450,00'}
          error={fileError || undefined} styles={{input:{fontFamily:'monospace'}}} />
        {!text && <Group justify="space-between" gap={4}>
          <FileButton onChange={readFile} accept=".csv,.tsv,.txt">
            {props => <Button {...props} variant="default" size="compact-sm" disabled={reading} leftSection={<IconFileUpload size={15}/>}>Choose CSV</Button>}
          </FileButton>
          <Text size="xs" c="dimmed">Tabs, semicolons or commas · Parsed on this device</Text>
        </Group>}
        {statement.controls}
        <StatementPreview rows={rows} missing={missing} currency={currency} additions={additions}
          onAdd={(key, amount) => setAdditions(previous => {
            const updated = new Map(previous);
            if (amount === undefined) updated.delete(key);
            else updated.set(key, amount);
            return updated;
          })}
          onChoose={(key,choice) => setChoices(prev => ({...prev,[key]:choice}))} />
      </>}
      {!movements && <>
        <Paper withBorder p="sm" radius="md">
          <Group justify="space-between" gap="xs">
            <Box>
              <Text c="dimmed" size="xs">All investments · Excludes cash</Text>
              <Text fw={650} size="lg">{sums && !errors ? fmt(sums.total) : '—'}</Text>
            </Box>
            <TextInput label="Bank total (optional)" size="xs" inputMode="decimal" value={expected}
              placeholder={currency} onChange={e => setExpected(e.currentTarget.value)} />
          </Group>
          {expected && !errors && <Text mt={6} size="sm" role="status" c={sums?.difference === 0 ? 'teal' : 'orange'}>
            {sums?.difference === undefined ? 'Check the total or clear it to skip this comparison.' : sums.difference === 0 ? 'Matches the bank total' :
              fmt(Math.abs(sums.difference)) + (sums.difference > 0 ? ' above' : ' below') + ' the bank total'}
            {!!sums?.suspects.length && ' · Check for a misplaced zero in ' + sums.suspects.join(', ')}
          </Text>}
        </Paper>
        {positions.length > 0 && <Checkbox size="xs" checked={record} onChange={e => setRecord(e.currentTarget.checked)}
          label="Also record entered investment values as closes in Performance" />}
        {record && <TextInput type="date" label="Closing date" size="xs" max={localDateISO()} value={closeDate} onChange={e => setCloseDate(e.currentTarget.value)} />}
      </>}
      {ledgerNeeded && draft.ledgerError && <LoadError title="Could not load activity" message={draft.ledgerError} retry={() => loadLedger(draft)} />}
      <Group justify="space-between" className="statement-actions" gap="xs">
        <Text size="xs" c={errors ? 'red' : 'dimmed'}>{errors ? 'Check highlighted rows' :
          rows.length && !count ? 'No new entries' : 'Nothing saved yet'}</Text>
        <Group gap={4}>
          <Button size="xs" variant="subtle" color="gray" onClick={() => discard() && onCancel()}>Back</Button>
          <Button size="xs" disabled={blocked} rightSection={<IconArrowRight size={14}/>}
            onClick={() => next && !blocked && onApply(expected ? {...next, statementTotal:readMoney(expected,currency)} : next)}>Review{count ? ' (' + count + ')' : ''}</Button>
        </Group>
      </Group>
    </Stack>
  </Modal>;
}
