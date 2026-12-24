import { createContext, useContext, useState } from 'react';
import { Anchor, Box, Button, Drawer, Group, Paper, Stack, Text, TextInput, Title, UnstyledButton } from '@mantine/core';
import { IconArrowLeft, IconBook, IconChevronRight, IconExternalLink, IconHelpCircle, IconSearch } from '@tabler/icons-react';
import './resources.css';
import markdown from '../../../../docs/investing-guide.md?raw';
import { guideSource, parseGuide, searchGuide } from './guide';
import { TopicExplanation, type GuideAgent } from './TopicExplanation';

const topics = parseGuide(markdown);
export const findTopics = (query: string) => searchGuide(topics, query);
export const OpenResource = createContext<(id: string) => void>(() => {});

export function ResourceLink({ topic, label }: { topic: string; label: string }) {
  const open = useContext(OpenResource);
  return <Anchor component="button" type="button" size="xs" onClick={() => open(topic)}>
    <IconHelpCircle size={14} style={{verticalAlign:'text-bottom'}} /> {label}
  </Anchor>;
}

// Render only the guide's inline emphasis and links. Everything else stays plain text.
function paragraph(text: string) {
  return text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/g).map((part, i) => {
    if (part.startsWith('**')) return <strong key={i}>{part.slice(2, -2)}</strong>;
    const link = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (!link) return part;
    const href = guideSource(link[2]);
    return href ? <Anchor key={i} href={href} target="_blank" rel="noreferrer" inherit>
      {link[1]} <IconExternalLink size={12} />
    </Anchor> : link[1];
  });
}

export function Resources({ resource, mobile, agent }: { resource: string; mobile: boolean; agent?: GuideAgent }) {
  const open = useContext(OpenResource);
  const [query, setQuery] = useState('');
  const topic = topics.find(t => t.id === resource);
  const matches = findTopics(query);
  const groups = [...new Set(matches.map(t => t.group))];
  return <Drawer opened={!!resource} position={mobile ? 'bottom' : 'right'} size={mobile ? '85dvh' : 456}
    onClose={() => { open(''); setQuery(''); }} closeButtonProps={{'aria-label':'Close resources'}}
    title={<Group gap="xs"><IconBook size={20} /><Text fw={700}>Resources</Text></Group>}>
    {topic ? <Stack gap="md" key={topic.id}>
      <Button data-autofocus autoFocus size="compact-sm" variant="subtle" w="fit-content" leftSection={<IconArrowLeft size={15} />}
        onClick={() => open('index')}>All topics</Button>
      <Box>
        <Text size="xs" fw={650} c="teal">{topic.group}</Text>
        <Title id={'guide-' + topic.id} tabIndex={-1} order={2} mt={4}>{topic.title}</Title>
        <Text size="xs" c="dimmed" mt={4}>General education · Invented examples</Text>
      </Box>
      <TopicExplanation topic={topic} agent={agent} key={[agent?.provider, agent?.endpoint, agent?.model].join('|')}>
        <Text size="md" lh={1.65}>{paragraph(topic.paragraphs[0])}</Text>
        <Paper withBorder radius="md" p="md" bg="var(--mantine-color-default-hover)">
          {topic.paragraphs.slice(1).map(text => <Text key={text} size="sm" lh={1.65}>{paragraph(text)}</Text>)}
        </Paper>
        <Text size="xs" c="dimmed">Source links open in a new tab. Project notes open on GitHub.</Text>
      </TopicExplanation>
      <Group gap="xs">
        {topics.filter(t => t.group === topic.group && t !== topic).map(t =>
          <Button key={t.id} size="xs" variant="light" onClick={() => open(t.id)}>{t.title}</Button>)}
      </Group>
    </Stack> : <Stack gap="md">
      <TextInput data-autofocus={mobile ? undefined : true} aria-label="Search resources" placeholder="Search topics, drift, XIRR…"
        leftSection={<IconSearch size={16} />} value={query} onChange={e => setQuery(e.currentTarget.value)}
        onKeyDown={e => { if (e.key === 'Enter' && matches.length) open(matches[0].id); }} />
      {!matches.length && <Text size="sm" c="dimmed">No topics found. Try a shorter term.</Text>}
      {groups.map(group => <Box key={group}>
        <Text size="xs" fw={650} c="dimmed" mb={6}>{group}</Text>
        <Paper withBorder radius="md" style={{overflow:'hidden'}}>
          {matches.filter(t => t.group === group).map((t, i) =>
            <UnstyledButton key={t.id} className="resource-item" w="100%" px="sm" py="xs" onClick={() => open(t.id)}
              style={{ borderTop: i ? '1px solid var(--mantine-color-default-border)' : undefined }}>
              <Group justify="space-between" wrap="nowrap">
                <Text size="sm" fw={550}>{t.title}</Text><IconChevronRight size={14} />
              </Group>
            </UnstyledButton>)}
        </Paper>
      </Box>)}
    </Stack>}
  </Drawer>;
}
