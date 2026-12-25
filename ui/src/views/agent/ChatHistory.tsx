import { useState } from 'react';
import { ActionIcon, Badge, Button, Card, Divider, Drawer, Group, ScrollArea, Stack, Text, TextInput, UnstyledButton } from '@mantine/core';
import { IconCheck, IconClock, IconHistory, IconMessage, IconPencil, IconPlus, IconTrash, IconX } from '@tabler/icons-react';
import { useConfirmDelete } from '../../components/ConfirmDeleteModal';
import { TableAction } from '../../components/DataTable';
import { LoadingStatus } from '../../components/LoadingStatus';
import { LoadError } from '../../components/LoadError';
import { useRead } from '../../hooks/useRead';
import { errorMessage } from '../../utils/errorMessage';
import { deleteChatSession, listChatSessions, renameChatSession } from './api';

export function ChatHistory({ activeId, busy, onClose, onSelect, onRename }: {
  activeId: string | null;
  busy: boolean;
  onClose: () => void;
  onSelect: (id: string | null) => void;
  onRename: (title: string) => void;
}) {
  const { data: sessions, error, retry } = useRead(listChatSessions);
  const { confirmDelete, modal } = useConfirmDelete();
  const [editing, setEditing] = useState<string>();
  const [title, setTitle] = useState('');
  const [titleError, setTitleError] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!editing || saving) return;
    const name = title.trim() || 'Conversation';
    setSaving(true);
    try {
      await renameChatSession(editing, name);
      if (editing === activeId) onRename(name);
      setEditing(undefined);
      retry();
    } catch (cause) {
      setTitleError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  };

  const open = (id: string | null) => {
    onSelect(id);
    onClose();
  };

  return (
    <Drawer opened onClose={onClose} position="right" size="md" padding="md"
      closeOnEscape={!editing && !saving} closeOnClickOutside={!saving} withCloseButton={!saving}
      title={<Group gap="xs">
        <IconHistory size={20} color="var(--mantine-color-teal-6)" />
        <Text fw={750} size="md">Chat history{sessions && ' (' + sessions.length + ')'}</Text>
      </Group>}>
      <Stack gap="md">
        <Group justify="space-between" align="center">
          <Text size="xs" c="dimmed">Open a conversation to continue.</Text>
          <Button size="xs" variant="light" color="teal" leftSection={<IconPlus size={14} />}
            disabled={saving} onClick={() => open(null)}>New chat</Button>
        </Group>
        <Divider />
        <ScrollArea.Autosize mah={640} offsetScrollbars>
          {error ? <LoadError title="Could not load chat history" message={error} retry={retry} />
            : !sessions ? <LoadingStatus>Loading chat history…</LoadingStatus>
            : !sessions.length ? (
              <Stack align="center" py="xl" gap="xs">
                <IconMessage size={32} color="var(--mantine-color-dimmed)" />
                <Text fw={650} size="sm">No saved conversations yet</Text>
                <Text size="xs" c="dimmed">Your chats will appear here.</Text>
              </Stack>
            ) : (
              <Stack gap="xs">
                {sessions.map(s => {
                  const active = s.id === activeId;
                  const locked = saving || (active && busy);
                  return (
                    <Card key={s.id} withBorder radius="md" p="sm" style={{
                      borderColor: active ? 'var(--mantine-color-teal-6)' : undefined,
                      background: active ? 'var(--mantine-color-teal-light)' : 'var(--mantine-color-body)',
                    }}>
                      <Group gap="xs" wrap="nowrap" mb={4}>
                        {editing === s.id ? (
                          <>
                            <TextInput size="xs" aria-label="Chat title" error={titleError} value={title}
                              onChange={e => setTitle(e.currentTarget.value)} style={{ flex: 1 }} autoFocus
                              disabled={saving} onKeyDown={e => {
                                if (e.key === 'Enter' && !e.nativeEvent.isComposing) void save();
                                if (e.key === 'Escape') setEditing(undefined);
                              }} />
                            <ActionIcon aria-label="Save chat title" size="sm" color="teal" loading={saving} onClick={save}>
                              <IconCheck size={14} />
                            </ActionIcon>
                            <ActionIcon aria-label="Cancel chat title edit" size="sm" color="gray" disabled={saving} onClick={() => setEditing(undefined)}>
                              <IconX size={14} />
                            </ActionIcon>
                          </>
                        ) : (
                          <>
                            <UnstyledButton aria-label={'Open chat ' + s.title} style={{ flex: 1, minWidth: 0 }}
                              disabled={saving} onClick={() => open(s.id)}>
                              <Group gap="xs" wrap="nowrap">
                                <IconMessage size={16} color={active ? 'var(--mantine-color-teal-6)' : 'var(--mantine-color-dimmed)'} />
                                <Text fw={active ? 750 : 600} size="sm" truncate style={{ flex: 1 }}>{s.title}</Text>
                                {active && <Badge size="xs" color="teal">Active</Badge>}
                              </Group>
                            </UnstyledButton>
                            <TableAction label="Rename chat" variant="subtle" color="gray" disabled={locked} onClick={() => {
                              setTitleError('');
                              setEditing(s.id);
                              setTitle(s.title);
                            }}><IconPencil size={14} /></TableAction>
                            <TableAction label="Delete chat" variant="subtle" color="red" disabled={locked}
                              onClick={() => confirmDelete('chat', s.title, async () => {
                                await deleteChatSession(s.id);
                                if (active) onSelect(sessions.find(other => other.id !== s.id)?.id ?? null);
                                retry();
                              })}><IconTrash size={14} /></TableAction>
                          </>
                        )}
                      </Group>
                      <Group justify="space-between" mt={6}>
                        <Group gap={4}>
                          <IconClock size={12} color="var(--mantine-color-dimmed)" />
                          <Text size="11px" c="dimmed">
                            {new Date(s.updated_at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
                          </Text>
                        </Group>
                        <Badge size="xs" variant="light" color="gray">
                          {s.message_count} {s.message_count === 1 ? 'msg' : 'msgs'}
                        </Badge>
                      </Group>
                    </Card>
                  );
                })}
              </Stack>
            )}
        </ScrollArea.Autosize>
      </Stack>
      {modal}
    </Drawer>
  );
}
