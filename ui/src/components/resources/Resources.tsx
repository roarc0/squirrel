import { createContext, lazy, Suspense, useContext } from 'react';
import { Anchor, Drawer, Group, Text } from '@mantine/core';
import { IconBook, IconHelpCircle } from '@tabler/icons-react';
import type { GuideAgent } from './TopicExplanation';

const GuideContent = lazy(() => import('./GuideContent'));
export const OpenResource = createContext<(id: string) => void>(() => {});

export function ResourceLink({ topic, label }: { topic: string; label: string }) {
  const open = useContext(OpenResource);
  return <Anchor component="button" type="button" size="xs" onClick={() => open(topic)}>
    <IconHelpCircle size={14} style={{verticalAlign:'text-bottom'}} /> {label}
  </Anchor>;
}

export function Resources({ resource, mobile, agent }: { resource: string; mobile: boolean; agent?: GuideAgent }) {
  const open = useContext(OpenResource);
  return <Drawer opened={!!resource} position={mobile ? 'bottom' : 'right'} size={mobile ? '85dvh' : 456}
    onClose={() => open('')} closeButtonProps={{'aria-label':'Close resources'}}
    title={<Group gap="xs"><IconBook size={20} /><Text fw={700}>Resources</Text></Group>}>
    {resource && <Suspense fallback={null}>
      <GuideContent resource={resource} open={open} mobile={mobile} agent={agent} />
    </Suspense>}
  </Drawer>;
}
