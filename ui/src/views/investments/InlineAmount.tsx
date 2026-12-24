import { useState } from 'react';
import { ActionIcon, Group, NumberInput, UnstyledButton } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconCheck, IconPencil, IconX } from '@tabler/icons-react';
import { minor, money, percent } from '../../utils/format';

// Amounts use minor units, shares use basis points. Both editors display two decimal places.
export function InlineAmount({ label, amount, unit, onSave }: {
  label: string;
  amount: number;
  unit: string;
  onSave: (amount: number) => Promise<void>;
}) {
  const [draft, setDraft] = useState<number | string | null>(null);
  const [saving, setSaving] = useState(false);
  const share = unit === '%';
  if (draft === null) {
    return (
      <UnstyledButton aria-label={`Edit ${label}`} onClick={() => setDraft(amount / 100)} title={`Edit ${label}`}
        style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontVariantNumeric: 'tabular-nums' }}
        fz="sm" fw={650} c={share && amount ? 'teal' : undefined}>
        {share ? percent(amount) : money(amount, unit)}
        <IconPencil size={12} opacity={0.55} />
      </UnstyledButton>
    );
  }

  const next = minor(draft);
  const invalid = draft === '' || !Number.isSafeInteger(next) || next < 0 || next > (share ? 10000 : 1_000_000_000_000);
  const save = async () => {
    if (invalid || saving) return;
    setSaving(true);
    try {
      if (next !== amount) await onSave(next);
      setDraft(null);
    } catch (error) {
      notifications.show({ color: 'red', title: 'Update failed', message: error instanceof Error ? error.message : String(error) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Group gap={4} wrap="nowrap" justify="end" style={{ maxWidth: '100%' }}>
      <NumberInput aria-label={label} size="xs" w={share ? 86 : 122} style={{ minWidth: 0 }} hideControls min={0} decimalScale={2}
        rightSection={share ? '%' : undefined} value={draft} onChange={setDraft} autoFocus disabled={saving}
        onFocusCapture={e => e.currentTarget.select()}
        error={invalid && 'Check amount'}
        onKeyDown={e => {
          if (e.key === 'Enter') void save();
          if (e.key === 'Escape') setDraft(null);
        }} />
      <ActionIcon size="sm" aria-label={`Save ${label}`} color="teal" disabled={invalid} loading={saving} onClick={() => void save()}><IconCheck size={14} /></ActionIcon>
      <ActionIcon size="sm" aria-label={`Cancel ${label}`} variant="subtle" color="gray" disabled={saving} onClick={() => setDraft(null)}><IconX size={14} /></ActionIcon>
    </Group>
  );
}
