import { useState, type ReactNode } from 'react';
import { Box, Button, Group, Modal, Stack, Text, TextInput } from '@mantine/core';
import { LastCheck } from '../../../components/LastCheck';
import { money } from '../../../utils/format';
import { advance } from './advance';
import type { AccountDraft, reviewPortfolio } from './review';
import { readMoney } from './statement';

type Review = ReturnType<typeof reviewPortfolio>;

export function QuickCash({review, update, onClose, onFull, onSave, saving, error}: {
  review: Review; update: (draft: AccountDraft, patch: Partial<AccountDraft>) => void;
  onClose: () => void; onFull: () => void; onSave: () => void; saving: boolean; error: ReactNode;
}) {
  const {groups, edits, confirmations, invalid} = review;
  const pending = edits + confirmations;
  const totals = new Map<string, { before: number; after: number }>();
  for (const {draft:{account}, cash} of groups) {
    const total = totals.get(account.currency) ?? {before:0, after:0};
    total.before += account.balance_minor;
    total.after += cash;
    totals.set(account.currency,total);
  }
  const dirty = invalid || pending > 0;
  return <Modal opened title={<Text fw={700} size="lg">Update cash</Text>} size="md"
    closeOnClickOutside={!saving && !dirty} closeOnEscape={!saving && !dirty} withCloseButton={!saving}
    onClose={() => (!dirty || window.confirm('Discard cash updates?')) && onClose()}>
    <Stack gap="sm" className="statement-sheet" inert={saving}>
      <Text size="sm" c="dimmed">Enter a balance or tap the saved amount to confirm it. Leave unchecked accounts blank. Enter moves to the next row.</Text>
      <Box>
        <div className="statement-line statement-head"><span>Account · Saved cash</span><span>New balance</span></div>
        {groups.map(group => <CashRow key={group.draft.account.id} group={group} update={patch => update(group.draft,patch)} />)}
      </Box>
      <Stack gap={3} aria-live="polite">
        {!invalid && [...totals].map(([currency,{before,after}]) =>
          <Text size="sm" fw={600} key={currency}>{currency} cash · {before !== after && money(before,currency) + ' → '}{money(after,currency)}</Text>)}
        <Text size="xs" c="dimmed">{edits} changed · {confirmations} confirmed · Updates today’s history</Text>
      </Stack>
      {error}
      <Group className="statement-actions" gap="xs" justify="end">
        <Button size="xs" variant="subtle" color="gray" mr="auto" onClick={onFull} disabled={invalid}>Full review</Button>
        <Button size="xs" variant="default" onClick={onClose}>Cancel</Button>
        <Button size="xs" disabled={invalid || !pending} loading={saving} onClick={onSave}>Save cash</Button>
      </Group>
    </Stack>
  </Modal>;
}

function CashRow({group,update}: {group: Review['groups'][number]; update: (patch: Partial<AccountDraft>) => void}) {
  const {draft:{account,confirmed,balance},cash,cashChanged} = group;
  const {currency, name, balance_minor: saved} = account;
  const [raw,setRaw] = useState(() => confirmed || cashChanged ? (cash / 100).toFixed(2) : '');
  const edit = (value:string) => {
    setRaw(value);
    const cents = value.trim() ? readMoney(value,currency) : saved;
    update({balance:cents === undefined || cents < 0 ? '' : cents / 100, confirmed:!!value.trim() && cents === saved});
  };
  return <div className="statement-line">
    <Box>
      <Text size="sm" fw={600}>{name} · {currency}</Text>
      {account.institution && <Text size="xs" c="dimmed">{account.institution}</Text>}
      <Group gap={5} mt={3}>
        <Button variant="light" color="gray" size="compact-xs" aria-label={'Confirm saved cash for ' + name}
          onClick={() => edit((saved / 100).toFixed(2))}>{money(saved,currency)}</Button>
        <LastCheck account={account} />
      </Group>
    </Box>
    <TextInput size="sm" inputMode="decimal" enterKeyHint="next" autoComplete="off" placeholder="—"
      aria-label={'New cash for ' + name} value={raw} onChange={e => edit(e.currentTarget.value)}
      onFocus={e => e.currentTarget.select()} onKeyDown={advance} error={balance === '' && 'Check amount or currency'}
      description={confirmed ? 'Confirm unchanged' : balance !== '' && cashChanged ? 'Δ ' + money(cash-saved,currency) : undefined}
      inputWrapperOrder={['input','description','error']} styles={{description:{textAlign:'right',marginTop:4}}} />
  </div>;
}
