import { useState } from 'react';
import { ActionIcon, Button, Card, Checkbox, Divider, Grid, Group, Modal, NumberInput, Select, SimpleGrid, Stack, TextInput, Textarea, Tooltip } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { createAccount, updateAccount, type Account, type ReferenceRate, type TaxRate } from '../../api';
import { bps, minor, percent } from '../../utils/format';

type Numeric = string | number;
type TierDraft = { upTo: Numeric; kind: 'fixed' | 'reference'; rate: Numeric; reference: string; spread: Numeric };
type AccountDraft = { name: string; institution: string; type: Account['type']; preferred: boolean; archived: boolean; currency: string; balance: Numeric; tax: Numeric; fee: Numeric; pacAmount: Numeric; notes: string; tiers: TierDraft[] };
const blankTier = (): TierDraft => ({ upTo: '', kind: 'fixed', rate: 0, reference: '', spread: 0 });
const blankAccount = (tax = 26): AccountDraft => ({ name: '', institution: '', type: 'bank', preferred: false, archived: false, currency: 'EUR', balance: 0, tax, fee: 0, pacAmount: '', notes: '', tiers: [blankTier()] });

export function AccountModal({ close, account, rates, taxRates, saved }: { close: () => void; account?: Account; rates: ReferenceRate[]; taxRates: TaxRate[]; saved: () => Promise<void> }) {
  const [form, setForm] = useState<AccountDraft>(() => account ? {
    name: account.name, institution: account.institution, type: account.type ?? 'other', preferred: account.preferred, archived: account.archived, currency: account.currency, balance: account.balance_minor / 100,
    tax: account.tax_bps / 100, fee: account.annual_fee_minor / 100, pacAmount: account.pac_amount_minor ? account.pac_amount_minor / 100 : '', notes: account.notes ?? '',
    tiers: (account.tiers ?? []).map(tier => ({ upTo: tier.up_to_minor === null ? '' : tier.up_to_minor / 100, kind: tier.fixed_rate_bps === null ? 'reference' : 'fixed', rate: (tier.fixed_rate_bps ?? 0) / 100, reference: tier.reference_code ?? '', spread: tier.spread_bps / 100 })),
  } : blankAccount((taxRates[0]?.rate_bps ?? 2600) / 100));
  const [saving, setSaving] = useState(false);
  const tier = (index: number, patch: Partial<TierDraft>) => setForm(current => ({ ...current, tiers: current.tiers.map((item, i) => i === index ? { ...item, ...patch } : item) }));
  const save = async () => {
    setSaving(true);
    try {
      const body = {
        name: form.name, institution: form.institution, type: form.type, preferred: form.preferred, archived: form.archived, currency: form.currency.toUpperCase(), balance_minor: minor(form.balance), tax_bps: bps(form.tax), annual_fee_minor: minor(form.fee), pac_amount_minor: minor(form.pacAmount), notes: form.notes,
        tiers: form.tiers.map(item => ({ up_to_minor: item.upTo === '' ? null : minor(item.upTo), fixed_rate_bps: item.kind === 'fixed' ? bps(item.rate) : null, reference_code: item.kind === 'reference' ? item.reference : '', spread_bps: item.kind === 'reference' ? bps(item.spread) : 0 })),
      };
      if (account) {
        await updateAccount(account.id, body);
      } else {
        await createAccount(body);
      }
      notifications.show({ color: 'teal', title: account ? 'Account updated' : 'Account added', message: account ? 'Changes saved successfully.' : 'New account added.' });
      await saved();
    } catch (cause) {
      notifications.show({ color: 'red', title: 'Failed to save account', message: cause instanceof Error ? cause.message : String(cause) });
    } finally { setSaving(false); }
  };
  return <Modal opened onClose={close} title={account ? 'Edit account' : 'Add account'} size="lg">
    <Stack><SimpleGrid cols={{ base: 1, sm: 2 }}>
      <TextInput required label="Name" value={form.name} onChange={e => setForm({ ...form, name: e.currentTarget.value })} />
      <TextInput label="Institution" value={form.institution} onChange={e => setForm({ ...form, institution: e.currentTarget.value })} />
      <Select label="Account type" value={form.type} data={[{ value: 'bank', label: 'Bank' }, { value: 'broker', label: 'Broker' }, { value: 'other', label: 'Other' }]} onChange={value => setForm({ ...form, type: (value ?? 'other') as Account['type'] })} />
      <TextInput required maxLength={3} label="Currency" value={form.currency} onChange={e => setForm({ ...form, currency: e.currentTarget.value })} />
      <NumberInput label="Current cash balance" min={0} decimalScale={2} value={form.balance} onChange={value => setForm({ ...form, balance: value })} />
      <NumberInput label="Monthly PAC budget (optional)" placeholder="e.g. 300" min={0} decimalScale={2} value={form.pacAmount} onChange={value => setForm({ ...form, pacAmount: value })} />
      <Select label="Tax preset" placeholder="Choose a configured rate" data={taxRates.map(item => ({ value: String(item.rate_bps), label: `${item.label} (${percent(item.rate_bps)})` }))} onChange={value => value && setForm({ ...form, tax: Number(value) / 100 })} />
      <NumberInput label="Tax on interest (%)" min={0} max={100} decimalScale={2} value={form.tax} onChange={value => setForm({ ...form, tax: value })} />
      <NumberInput label="Annual account fee" min={0} decimalScale={2} value={form.fee} onChange={value => setForm({ ...form, fee: value })} />
      <Checkbox label="Preferred account for new holdings" checked={form.preferred} disabled={form.archived} onChange={event => setForm({ ...form, preferred: event.currentTarget.checked })} />
      <Checkbox label="Archived account" checked={form.archived} onChange={event => setForm({ ...form, archived: event.currentTarget.checked, preferred: event.currentTarget.checked ? false : form.preferred })} />
    </SimpleGrid>
    <Textarea label="Private notes" placeholder="e.g. Main broker account for long-term ETF investing..." rows={2} value={form.notes} onChange={e => setForm({ ...form, notes: e.currentTarget.value })} />
    <Divider label="Interest tiers" />
      {form.tiers.map((item, index) => <Card key={index} withBorder padding="sm"><Grid align="end">
        <Grid.Col span={{ base: 12, sm: 3 }}><NumberInput label="Up to" placeholder="No limit" min={0} value={item.upTo} onChange={value => tier(index, { upTo: value })} /></Grid.Col>
        <Grid.Col span={{ base: 12, sm: 3 }}><Select label="Rate type" value={item.kind} data={[{ value: 'fixed', label: 'Fixed' }, { value: 'reference', label: 'Reference' }]} onChange={value => tier(index, { kind: (value ?? 'fixed') as TierDraft['kind'] })} /></Grid.Col>
        <Grid.Col span={{ base: 10, sm: 5 }}>{item.kind === 'fixed' ? <NumberInput label="Annual rate (%)" decimalScale={2} value={item.rate} onChange={value => tier(index, { rate: value })} /> : <Group grow align="end"><Select label="Reference" value={item.reference} data={rates.map(rate => ({ value: rate.code, label: `${rate.label} (${percent(rate.rate_bps)})` }))} onChange={value => tier(index, { reference: value ?? '' })} /><NumberInput label="Spread (%)" decimalScale={2} value={item.spread} onChange={value => tier(index, { spread: value })} /></Group>}</Grid.Col>
        <Grid.Col span={{ base: 2, sm: 1 }}><Tooltip label="Remove tier"><ActionIcon color="red" variant="subtle" aria-label="Remove tier" onClick={() => setForm(current => ({ ...current, tiers: current.tiers.filter((_, i) => i !== index) }))}>×</ActionIcon></Tooltip></Grid.Col>
      </Grid></Card>)}
      <Group justify="space-between"><Button variant="light" onClick={() => setForm(current => ({ ...current, tiers: [...current.tiers, blankTier()] }))}>Add tier</Button><Button loading={saving} onClick={() => void save()}>Save account</Button></Group>
    </Stack>
  </Modal>;
}
