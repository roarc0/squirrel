import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ActionIcon, Alert, Box, Button, Checkbox, FileButton, Group, Modal, NativeSelect, Paper, SegmentedControl, Stack, Text, Textarea, TextInput } from '@mantine/core';
import { IconArrowRight, IconFileUpload } from '@tabler/icons-react';
import { localDateISO, money, relativeDate } from '../../../utils/format';
import { labels } from '../performance/performance';
import { MovementConflict } from './MovementConflict';
import type { AccountDraft } from './review';
import { parseStatement, previewStatement, readMoney, reconcile, type InputRow, type Resolution } from './statement';

type Props = {
  draft: AccountDraft; drafts: AccountDraft[]; date: string;
  onAccount: (id: number) => void; loadLedger: (draft: AccountDraft) => void;
  onApply: (next: AccountDraft) => void; onCancel: () => void; onClose: () => void;
};

const maxLength = 100000;

export function QuickEntry({draft, drafts, date, onAccount, loadLedger, onApply, onCancel, onClose}: Props) {
  const {account, positions} = draft;
  const {currency} = account;
  const fmt = (n: number) => money(n, currency);
  const [mode, setMode] = useState('type');
  const [inputs, setInputs] = useState<Record<string, InputRow>>({});
  const [text, setText] = useState('');
  const [choices, setChoices] = useState<Record<string, Resolution>>({});
  const [fileError, setFileError] = useState('');
  const [reading, setReading] = useState(false);
  const [expected, setExpected] = useState('');
  const [withGain, setWithGain] = useState(false);
  const [record, setRecord] = useState(false);
  const [closeDate, setCloseDate] = useState(date);
  const form = useRef<HTMLDivElement>(null);
  const manual = mode === 'type';
  const movements = mode === 'movements';
  const ledgerNeeded = movements || record;
  useEffect(() => {
    if (ledgerNeeded && !draft.ledger && !draft.loading && !draft.ledgerError) loadLedger(draft);
  }, [draft, ledgerNeeded, loadLedger]);

  const source = manual ? Object.values(inputs).filter(r => r.value || r.gain) : parseStatement(text, movements);
  const {rows, count, draft:next} = previewStatement(draft, source, record ? closeDate : undefined, choices);
  const sums = reconcile(next ?? draft, expected);
  const dirty = Boolean(source.length || expected || text || reading);
  const blocked = !!fileError || reading || !next || (ledgerNeeded && !draft.ledger) ||
    (!movements && !!expected && sums?.difference !== 0) || (record && !closeDate);
  const byKey = new Map(rows.map(r => [r.key, r]));
  const errors = rows.filter(r => r.error).length;
  const edit = (key:string, field:'value'|'gain', raw:string) => {
    setInputs(prev => ({...prev, [key]:{...(prev[key] ?? {key, value:''}), [field]:raw}}));
  };
  const discard = () => !dirty || window.confirm('Discard quick entry inputs? Earlier edits in the review will stay.');
  const clear = () => {
    setInputs({}); setChoices({}); setExpected(''); setText(''); setFileError(''); setRecord(false);
  };
  const readFile = async (file: File | null) => {
    if (!file) return;
    if (file.size > maxLength) { setFileError('Choose a text file smaller than 100 KB.'); return; }
    setReading(true);
    try {
      const content = await file.text();
      if (!content.trim() || content.includes('\0') || content.includes('\uFFFD')) throw new Error();
      setChoices({}); setText(content); setFileError('');
    } catch { setFileError('Could not read the file. Paste the cells or choose a UTF-8 CSV.'); }
    finally { setReading(false); }
  };
  const advance = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
    e.preventDefault();
    const fields = [...form.current!.querySelectorAll<HTMLInputElement>('input[inputmode=decimal]:enabled')];
    const index = fields.indexOf(e.currentTarget);
    fields[index + (e.shiftKey ? -1 : 1)]?.focus();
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
        <Text size="sm" c="dimmed">Type a value or tap the saved amount to confirm it. Blank rows stay untouched. Press Enter to advance.</Text>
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
          <div className="statement-line">
            <Box><Text size="sm" fw={600}>Cash</Text>{useSaved('CASH', 'cash', account.balance_minor, account.balance_confirmed_at)}</Box>
            {field('CASH','cash')}
            {byKey.has('CASH') && <Text size="xs" className="statement-note" c={byKey.get('CASH')!.error ? 'red' : 'teal'}>
              {byKey.get('CASH')!.error ?? 'Cash ' + fmt(byKey.get('CASH')!.cents!)}
            </Text>}
          </div>
        </Box>
      </> : <>
        <Text size="sm">{movements ? 'Paste daily totals. Use buy, sell, dividend or fee with positive amounts.' :
          'Paste ISIN and value. Use CASH for the cash balance. Add a Gain column with a header for signed gains or losses.'}</Text>
        <Textarea label={movements ? 'ISIN · Date · Type · Amount' : 'ISIN · Value'} autosize minRows={3} maxRows={7}
          value={text} disabled={reading} spellCheck={false} autoComplete="off" onChange={e => { setChoices({}); setText(e.currentTarget.value); setFileError(''); }}
          placeholder={movements ? 'IE00BK5BQT80;2025-01-31;buy;200,00' : 'IE00BK5BQT80;1.234,56\nCASH;450,00'}
          error={fileError || undefined} styles={{input:{fontFamily:'monospace'}}} />
        <Group justify="space-between" gap={4}>
          <FileButton onChange={readFile} accept=".csv,.tsv,.txt">
            {props => <Button {...props} variant="default" size="compact-sm" disabled={!!text || reading} leftSection={<IconFileUpload size={15}/>}>Choose CSV</Button>}
          </FileButton>
          <Text size="xs" c="dimmed">Tabs, semicolons or commas · Parsed on this device</Text>
        </Group>
        {text && !rows.length && <Text size="xs" c="orange">Enter at least one data row.</Text>}
        {rows.map((r,i) => <Paper key={i} p="xs" withBorder>
          <Group justify="space-between" gap={4}>
            <Text size="sm" fw={600}>{i+1} · {r.name}</Text>
            <Text size="xs" c={r.error ? 'red' : r.skip ? 'dimmed' : 'teal'}>{r.error ?? r.skip ?? (r.conflict ? 'Revised daily total' : r.kind ? 'New movement' : r.previous === r.cents ? 'Confirm' : 'Update')}</Text>
          </Group>
          <Text size="xs" c="dimmed">{[r.key,r.date,r.kind && labels[r.kind],!r.conflict && r.value,r.gain].filter(Boolean).join(' · ')}</Text>
          {r.conflict ? <MovementConflict conflict={r.conflict} incoming={r.cents!} currency={currency} row={i+1}
            onChoose={choice => setChoices(prev => ({...prev, [r.conflict!.key]:choice}))} />
            : !r.error && <Text size="sm">{r.previous !== undefined && fmt(r.previous) + ' → '}{fmt(r.cents!)}
            {r.basis !== undefined && ' · Invested ' + fmt(r.basis)}</Text>}
        </Paper>)}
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
      {ledgerNeeded && draft.ledgerError && <Alert color="red">{draft.ledgerError}
        <Button size="compact-xs" onClick={() => loadLedger(draft)}>Retry</Button></Alert>}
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
