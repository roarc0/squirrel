import type { KeyboardEvent } from 'react';

export function advance(e: KeyboardEvent<HTMLInputElement>) {
  if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
  e.preventDefault();
  const sheet = e.currentTarget.closest('.statement-sheet');
  if (!sheet) return;
  const fields = [...sheet.querySelectorAll<HTMLInputElement>('input[inputmode=decimal]:enabled')];
  const index = fields.indexOf(e.currentTarget);
  fields[index + (e.shiftKey ? -1 : 1)]?.focus();
}
