import { useState } from 'react';
import { Modal, Stack, Text, Group, Button, Alert } from '@mantine/core';
import { IconAlertTriangle } from '@tabler/icons-react';
import { errorMessage } from '../utils/errorMessage';

type Props = {
  opened: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
  title?: string;
  confirmLabel?: string;
  kind?: string;
  name?: string;
  consequence?: string;
  loading?: boolean;
  error?: string;
};

export function ConfirmDeleteModal({
  opened,
  onClose,
  onConfirm,
  title,
  confirmLabel,
  kind = 'item',
  name = '',
  consequence,
  loading = false,
  error,
}: Props) {
  const modalTitle = title || confirmLabel || `Delete ${kind}?`;

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      closeOnEscape={!loading}
      closeOnClickOutside={!loading}
      withCloseButton={!loading}
      title={
        <Text fw={750} size="lg" c="red">
          {modalTitle}
        </Text>
      }
      radius="md"
    >
      <Stack gap="md">
        <Alert color="red" icon={<IconAlertTriangle size={20} />} radius="md">
          <Text size="sm" fw={600}>
            Are you sure you want to delete {name ? <Text span fw={800}>“{name}”</Text> : `this ${kind}`}?
          </Text>
          {consequence && (
            <Text size="xs" mt={4}>
              {consequence}
            </Text>
          )}
          <Text size="xs" c="dimmed" mt={4}>
            This action cannot be undone.
          </Text>
        </Alert>

        {error && <Alert role="alert" color="red">{error}</Alert>}
        <Group justify="end" gap="xs">
          <Button variant="default" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button color="red" onClick={() => void onConfirm()} loading={loading}>
            {confirmLabel || `Delete ${kind}`}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

export function useConfirmDelete() {
  const [target, setTarget] = useState<{
    kind: string;
    name: string;
    consequence?: string;
    confirmLabel?: string;
    onConfirm: () => Promise<void> | void;
  } | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const confirmDelete = (
    kind: string,
    name: string,
    onConfirm: () => Promise<void> | void,
    consequence?: string,
    confirmLabel?: string
  ) => {
    setError('');
    setTarget({ kind, name, consequence, onConfirm, confirmLabel });
  };

  const handleConfirm = async () => {
    if (!target || loading) return;
    setError('');
    setLoading(true);
    try {
      await target.onConfirm();
      setTarget(null);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  };

  const modal = target ? (
    <ConfirmDeleteModal
      opened={Boolean(target)}
      onClose={() => setTarget(null)}
      onConfirm={handleConfirm}
      kind={target.kind}
      name={target.name}
      consequence={target.consequence}
      confirmLabel={target.confirmLabel}
      error={error}
      loading={loading}
    />
  ) : null;

  return { confirmDelete, modal };
}
