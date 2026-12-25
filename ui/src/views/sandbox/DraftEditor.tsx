import { useState } from 'react';
import { ActionIcon, Button, Card, Divider, Group, NumberInput, Textarea, TextInput } from '@mantine/core';
import { IconTrash } from '@tabler/icons-react';
import { EditorModal } from '../../components/EditorModal';
import type { DraftAllocation, DraftPortfolio } from '../../utils/modelPortfolios';

export function DraftEditor({ initial, close, save }: {
  initial: DraftPortfolio;
  close: () => void;
  save: (draft: DraftPortfolio) => void;
}) {
  const [draft, setDraft] = useState(initial);
  const { allocations } = draft;
  const update = (index: number, patch: Partial<DraftAllocation>) =>
    setDraft({ ...draft, allocations: allocations.map((item, i) => i === index ? { ...item, ...patch } : item) });

  return (
    <EditorModal title="Edit draft portfolio" size="lg" close={close} submit="Save draft" save={() => save(draft)}>
      <TextInput label="Draft name" required value={draft.name}
        onChange={event => setDraft({ ...draft, name: event.currentTarget.value })} />
      <Textarea label="Description" rows={2} value={draft.description}
        onChange={event => setDraft({ ...draft, description: event.currentTarget.value })} />
      <Divider label="Allocations & target shares" my="xs" />
      {allocations.map((item, index) => (
        <Card key={index} p="xs" withBorder>
          <Group align="end" gap="xs">
            <TextInput label="Instrument / ticker" style={{ flex: '1 1 190px' }} value={item.name}
              onChange={event => update(index, { name: event.currentTarget.value, isin: undefined, instrument_id: undefined })} />
            <NumberInput label="Target (%)" w={104} min={0} max={100} decimalScale={2} value={item.target_pct}
              onChange={value => update(index, { target_pct: Number(value || 0) })} />
            <NumberInput label="PAC (%)" w={98} min={0} max={100} decimalScale={2} value={item.pac_share_pct ?? 0}
              onChange={value => update(index, { pac_share_pct: Number(value || 0) })} />
            <ActionIcon type="button" color="red" variant="subtle" mb={2} aria-label="Remove allocation"
              onClick={() => setDraft({ ...draft, allocations: allocations.filter((_, i) => i !== index) })}>
              <IconTrash size={16} />
            </ActionIcon>
          </Group>
        </Card>
      ))}
      <Button type="button" variant="light" size="xs" onClick={() => setDraft({
        ...draft, allocations: [...allocations, { name: 'New Asset', target_pct: 10, pac_share_pct: 10 }],
      })}>+ Add asset</Button>
    </EditorModal>
  );
}
