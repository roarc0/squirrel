import { useState } from 'react';
import { Alert, Button, Group, Modal, Paper, Stack, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { snapshotClient } from '../../../api';
import { LoadingStatus } from '../../../components/LoadingStatus';
import { LoadError } from '../../../components/LoadError';
import { useRead } from '../../../hooks/useRead';
import { errorMessage } from '../../../utils/errorMessage';
import { getHideBalancesState, money } from '../../../utils/format';

const readHistory = (signal: AbortSignal) => snapshotClient.listReviews({}, { signal });

export function ReviewHistory({back, done}: {back:()=>void; done:()=>Promise<void>}) {
  const { data, error: loadError, retry } = useRead(readHistory);
  const history = data?.reviews;
  const [selected,setSelected] = useState<bigint>();
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState('');
  const undo = async (id:bigint) => {
    setSaving(true);
    try {
      await snapshotClient.undoReview({id});
      notifications.show({color:'teal',message:'Review undone. Previous amounts and checks restored.'});
      await done();
    } catch (e) {
      setError(errorMessage(e));
      setSaving(false);
      setSelected(undefined);
    }
  };
  return <Modal opened title="Review history" size="lg" onClose={back} closeOnEscape={!saving}
    closeOnClickOutside={!saving} withCloseButton={!saving}>
    <Stack gap="sm" className="statement-sheet">
      <Text size="sm">Last 20 saved reviews. Only the latest outstanding review can be undone, and only while its saved state still matches.</Text>
      {error && <Alert color="red">{error}</Alert>}
      {loadError && <LoadError title="Could not load review history" message={loadError} retry={retry} />}
      {!history && !loadError && <LoadingStatus>Loading history…</LoadingStatus>}
      {history?.length === 0 && <Text>No saved reviews yet.</Text>}
      {history?.map(r => {
        const open = selected === r.id;
        const canUndo = r.canUndo && !getHideBalancesState() && !error;
        return <Paper key={String(r.id)} p="sm" withBorder>
          <Group justify="space-between" gap="xs">
            <div>
              <Text fw={650} size="sm">{new Date(r.savedAt).toLocaleString()}</Text>
              <Text size="xs" c="dimmed">{r.undoneAt ? 'Undone' : canUndo ? 'Available to undo' : 'Read only'} · {r.lines.length} changes</Text>
            </div>
            <Button size="xs" variant="light" disabled={saving} aria-expanded={open} onClick={() => setSelected(open ? undefined : r.id)}>
              {open ? 'Close preview' : canUndo ? 'Preview undo' : 'Show changes'}
            </Button>
          </Group>
          {open && <Stack mt="xs" gap="xs">
            <Text size="xs" c="dimmed">{canUndo ? 'Saved → After undo' : 'Before → Saved'}</Text>
            {r.lines.map((line,i) => {
              const fmt = (n?:bigint) => n === undefined ? '—' : money(Number(n),line.currency);
              const from = fmt(line.previousMinor), to = fmt(line.savedMinor);
              return <div key={i}>
                <Text fw={600} size="sm">{line.label}</Text>
                {(line.savedMinor !== undefined || line.previousMinor !== undefined) &&
                  <Text size="sm">{canUndo ? to+' → '+from : from+' → '+to}</Text>}
                {line.detail && <Text size="xs" c="dimmed">{line.detail}</Text>}
              </div>;
            })}
            {canUndo && <Button color="red" loading={saving} onClick={() => void undo(r.id)}>Undo this review</Button>}
          </Stack>}
        </Paper>;
      })}
      <Button variant="default" onClick={back} disabled={saving}>Back to review</Button>
    </Stack>
  </Modal>;
}
