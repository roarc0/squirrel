import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Anchor, Button, Group, Paper, Stack, Text, Textarea } from '@mantine/core';
import { IconSparkles } from '@tabler/icons-react';
import { systemClient } from '../../api';
import type { AISettings } from '../../utils/agentSettings';
import type { Topic } from './guide';

export type GuideAgent = Pick<AISettings, 'provider' | 'endpoint' | 'model'>;

export function TopicExplanation({ topic, agent, children }: { topic: Topic; agent?: GuideAgent; children: ReactNode }) {
  const [phase, setPhase] = useState<'reading' | 'review' | 'sending' | 'failed' | 'answer'>('reading');
  const [question, setQuestion] = useState('Can you walk me through this example in plain language?');
  const [answer, setAnswer] = useState('');
  const busy = phase === 'sending';
  const request = useRef<AbortController | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (phase === 'review' || phase === 'answer') {
      panel.current?.focus({ preventScroll: true });
      panel.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [phase]);

  function back() {
    request.current?.abort();
    setPhase('reading');
    document.getElementById('guide-' + topic.id)?.focus();
  }

  const host = agent && URL.canParse(agent.endpoint) && new URL(agent.endpoint).host;
  if (!host || !agent.model) return <>
    {children}
    <Text size="sm" c="dimmed">To explain this topic with the Agent, connect a model in Agent settings.</Text>
  </>;
  if (phase === 'reading') return <>
    {children}
    <Button variant="light" leftSection={<IconSparkles size={16} />} onClick={() => setPhase('review')}>Explain this topic</Button>
  </>;

  const excerpt = topic.title + '\n' + topic.excerpt;
  async function send() {
    if (!agent || busy || !question.trim()) return;
    const { provider, endpoint, model } = agent;
    request.current = new AbortController();
    const { signal } = request.current;
    setPhase('sending');
    try {
      const result = await systemClient.explainTopic({ provider, endpoint, model, excerpt, question: question.trim() }, { signal });
      if (signal.aborted) return;
      setAnswer(result.explanation);
      setPhase('answer');
    } catch {
      if (!signal.aborted) setPhase('failed');
    }
  }

  return <Stack gap="sm" ref={panel} tabIndex={-1} role="region" aria-label="Topic explanation" style={{ overflowWrap: 'anywhere' }}>
    <Group justify="space-between" gap="xs">
      <Text fw={650} size="sm">{phase === 'answer' ? 'Agent explanation' : 'Review before sending'}</Text>
      <Anchor size="sm" href={'?resource=' + topic.id} onClick={e => { e.preventDefault(); back(); }}>Source · {topic.title}</Anchor>
    </Group>
    {phase === 'answer' ? <>
      <Text size="sm" c="dimmed">{question}</Text>
      <Text lh={1.6} style={{ whiteSpace: 'pre-wrap' }}>{answer}</Text>
      <Text size="sm" c="dimmed">Examples are invented. For your own numbers, use Agent → Quick checks.</Text>
      <Button variant="default" onClick={back}>Back to guide</Button>
    </> : <>
      <Paper withBorder p="sm" radius="md">
        <Text size="sm" lh={1.55} style={{ whiteSpace: 'pre-line' }}>{excerpt}</Text>
      </Paper>
      <Textarea label="Your question" value={question} onChange={e => setQuestion(e.currentTarget.value)}
        spellCheck={false} maxLength={500} autosize minRows={2} maxRows={5} disabled={busy} />
      <Text size="sm">Only this excerpt and your question go to <b>{agent.model}</b> at <b>{host}</b>.</Text>
      <Text size="xs" c="dimmed">No portfolio, chat history, tools or web search. Keep personal details out of your question.</Text>
      {phase === 'failed' && <Text role="alert" size="sm" c="red">No explanation received. Try again or check Agent settings. Temporary chat keys only work in chat.</Text>}
      <Group justify="space-between">
        <Button variant="default" onClick={back}>Cancel</Button>
        <Button loading={busy} disabled={!question.trim()} onClick={send}>Send question</Button>
      </Group>
    </>}
  </Stack>;
}
