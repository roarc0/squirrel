import { useState, type ReactNode } from 'react';
import { errorMessage } from '../utils/errorMessage';
import { Alert, Button, Group, Modal, Stack } from '@mantine/core';

type Props = {
  title: string;
  size?: string;
  close: () => void;
  save: () => void | Promise<void>;
  submit: string;
  children: ReactNode;
};

export function EditorModal({ title, size, close, save, submit, children }: Props) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  return (
    <Modal
      opened title={title} size={size} onClose={close}
      closeOnEscape={!saving} closeOnClickOutside={!saving} withCloseButton={!saving}
      styles={{
        content: { display: 'flex', flexDirection: 'column' },
        body: { display: 'flex', flexDirection: 'column', minHeight: 0 },
      }}
    >
      <Stack
        component="form"
        style={{ minHeight: 0 }}
        onKeyDown={event => {
          // Enter in an amount or a searchable select must never submit a financial edit.
          if (event.key === 'Enter' && event.target instanceof HTMLInputElement) event.preventDefault();
        }}
        onSubmit={async event => {
          event.preventDefault();
          if (saving) return;
          setError('');
          setSaving(true);
          try {
            await save();
          } catch (cause) {
            setError(errorMessage(cause));
          } finally {
            setSaving(false);
          }
        }}
      >
        <Stack inert={saving} gap="sm" p={4} style={{ overflowY: 'auto' }}>
          {children}
        </Stack>
        {error && <Alert color="red" role="alert" style={{ overflowWrap: 'anywhere' }}>{error}</Alert>}
        <Group justify="end" gap="xs" style={{ flexShrink: 0 }}>
          <Button type="button" variant="default" disabled={saving} onClick={close}>Cancel</Button>
          <Button type="submit" loading={saving}>{submit}</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
