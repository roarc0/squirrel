import { LoadingStatus } from '../../components/LoadingStatus';
import { useState, useEffect, useRef } from 'react';
import {
  IconSquareFilled,
  IconSettings,
  IconHistory,
  IconPlus,
  IconArrowUp,
  IconLock,
  IconAdjustmentsHorizontal,
  IconChevronDown,
} from '@tabler/icons-react';
import {
  Accordion,
  ActionIcon,
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Code,
  Group,
  Loader,
  Anchor,
  Paper,
  Checkbox,
  Stack,
  Text,
  Textarea,
} from '@mantine/core';
import type { AIConfigResponse, Account, Holding, Instrument, Snapshot, Summary } from '../../api';
import { ChatHistory } from './ChatHistory';
import type { ChatMessageData } from './api';
import { ViewShell } from '../../components/ViewShell';
import { SectionHeader } from '../../components/SectionHeader';
import {
  streamChat,
  getChatSession,
  saveChatSession,
  stopChatSession,
  getChatStatus,
} from './api';
import { LocalAnswers } from './LocalAnswers';
import { MarkdownRenderer } from './MarkdownRenderer';
import { money, percent } from '../../utils/format';
import { updateProfile, useProfile } from '../../hooks/useProfile';

import { AISettingsModal } from './AISettingsModal';
import { agentSettings, agentStatus, runningLocalModel, type AISettings } from '../../utils/agentSettings';

type MCPToolCallRecord = {
  name: string;
  args: any;
  result: string;
};

type ChatMessage = {
  id: string;
  role: 'user' | 'assistant' | 'tool' | 'error';
  content: string;
  timestamp: string;
  toolName?: string;
  toolCalls?: MCPToolCallRecord[];
};

export function AgentView({
  config,
  refreshAI,
  summary,
  snapshots,
  accounts,
  holdings,
  instruments,
}: {
  config?: AIConfigResponse;
  refreshAI: () => Promise<AIConfigResponse | undefined>;
  summary: Summary;
  snapshots: Snapshot[];
  accounts: Account[];
  holdings: Holding[];
  instruments: Instrument[];
}) {
  const [userProfile] = useProfile();
  const [sessionKey, setSessionKey] = useState({ endpoint: '', apiKey: '' });
  const settings = agentSettings(userProfile.ai_settings_json, config);
  const apiKey = sessionKey.endpoint === settings.endpoint ? sessionKey.apiKey : '';
  const [panel, setPanel] = useState<'options' | 'checks'>();
  const [settingsOpened, setSettingsOpened] = useState(false);
  const [hasServerApiKey, setHasServerApiKey] = useState(false);
  const [allowWebSearch, setAllowWebSearch] = useState(false);
  const [includeProfile, setIncludeProfile] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [detectedNCtx, setDetectedNCtx] = useState<number>(0);

  const getURLSessionId = (): string | null => {
    const params = new URLSearchParams(window.location.search);
    return params.get('session');
  };

  const updateSessionURL = (sessionId: string | null, replace = false) => {
    try {
      const url = new URL(window.location.href);
      if (sessionId) {
        url.searchParams.set('session', sessionId);
      } else {
        url.searchParams.delete('session');
      }
      if (replace) {
        window.history.replaceState({}, '', url.toString());
      } else {
        window.history.pushState({}, '', url.toString());
      }
    } catch {
      /* optional */
    }
  };

  const abortControllerRef = useRef<AbortController | null>(null);
  const [activeSessionId, setActiveSessionId] = useState(getURLSessionId);
  const [opening, setOpening] = useState<'loading' | 'failed' | null>(activeSessionId ? 'loading' : null);
  const [activeSessionTitle, setActiveSessionTitle] = useState<string>('New Conversation');
  const [historyOpened, setHistoryOpened] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  const consumeReply = async (
    request: Parameters<typeof streamChat>[0], controller: AbortController,
    previous: ChatMessage[], id: string,
  ) => {
    const timestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    let content = '';
    const toolCalls: MCPToolCallRecord[] = [];
    for await (const chunk of streamChat(request, { signal: controller.signal })) {
      if (controller.signal.aborted) return;
      if (chunk.actualNCtx) setDetectedNCtx(chunk.actualNCtx);
      if (chunk.isMcpToolCall && chunk.toolName) {
        let args = {};
        try { args = JSON.parse(chunk.toolArgsJson); } catch { /* malformed model arguments */ }
        toolCalls.push({ name: chunk.toolName, args, result: chunk.toolResultJson });
      }
      content += chunk.deltaText;
      setMessages([...previous, { id, role: 'assistant', timestamp, content, toolCalls: [...toolCalls] }]);
    }
  };

  const loadSession = async (sessionId: string | null, syncURL = true) => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setLoading(false);
    setError('');
    setMessages([]);
    setActiveSessionTitle('New Conversation');
    setActiveSessionId(sessionId);
    setOpening(sessionId ? 'loading' : null);
    if (syncURL) updateSessionURL(sessionId, Boolean(sessionId));
    if (!sessionId) return;

    const controller = new AbortController();
    abortControllerRef.current = controller;
    try {
      // Read history last so a reply completed during the status check is included.
      const status = await getChatStatus(sessionId, controller.signal);
      const data = await getChatSession(sessionId, controller.signal);
      if (controller.signal.aborted) return;
      if (!data || data.id !== sessionId) throw new Error('Conversation unavailable.');
      const loadedMsgs: ChatMessage[] = data.messages.map(m => {
        let toolCalls: MCPToolCallRecord[] | undefined;
        if (m.tool_calls_json) {
          try {
            toolCalls = JSON.parse(m.tool_calls_json);
          } catch {
            /* ignore */
          }
        }
        return { id: m.id, role: m.role as ChatMessage['role'], content: m.content, timestamp: m.timestamp, toolCalls };
      });
      setMessages(loadedMsgs);
      setActiveSessionTitle(data.title || 'New Conversation');
      setOpening(null);
      if (status.isGenerating) {
        setLoading(true);
        if (status.actualNCtx > 0) setDetectedNCtx(status.actualNCtx);
        const last = loadedMsgs.at(-1);
        const previous = last?.role === 'assistant' ? loadedMsgs.slice(0, -1) : loadedMsgs;
        const id = last?.role === 'assistant' ? last.id : `assistant-${Date.now()}`;
        await consumeReply({ sessionId, resumeOnly: true }, controller, previous, id);
      }
    } catch (cause) {
      if (controller.signal.aborted) return;
      setOpening('failed');
      setError(cause instanceof Error ? cause.message : 'Failed to open the saved conversation.');
    } finally {
      if (abortControllerRef.current === controller) {
        setLoading(false);
        abortControllerRef.current = null;
      }
    }
  };

  useEffect(() => {
    const handleUrlState = () => {
      void loadSession(getURLSessionId(), false);
    };
    handleUrlState();
    window.addEventListener('popstate', handleUrlState);
    return () => {
      window.removeEventListener('popstate', handleUrlState);
      abortControllerRef.current?.abort();
    };
  }, []);

  const saveMessages = async (nextMessages: ChatMessage[], sessionId: string) => {
    setMessages(nextMessages);
    let titleToSave = activeSessionTitle;

    // Derive title from first user message if current title is default
    if ((!titleToSave || titleToSave === 'New Conversation') && nextMessages.length > 0) {
      const firstUserMsg = nextMessages.find(m => m.role === 'user');
      if (firstUserMsg && firstUserMsg.content.trim()) {
        titleToSave = firstUserMsg.content.trim().slice(0, 42);
        if (firstUserMsg.content.trim().length > 42) {
          titleToSave += '...';
        }
        setActiveSessionTitle(titleToSave);
      }
    }

    const payloadMessages: ChatMessageData[] = nextMessages
      .filter(m => {
        if (m.role === 'assistant' && !m.content.trim() && (!m.toolCalls || m.toolCalls.length === 0)) {
          return false;
        }
        return true;
      })
      .map(m => ({
        id: m.id,
        role: m.role,
        content: m.content,
        timestamp: m.timestamp,
        tool_calls_json: m.toolCalls ? JSON.stringify(m.toolCalls) : '',
      }));

    await saveChatSession(sessionId, titleToSave || 'New Conversation', payloadMessages);
  };

  const createNewChat = () => void loadSession(null);

  const saveSettings = (newSettings: AISettings) => {
    setSessionKey({ endpoint: newSettings.endpoint, apiKey: newSettings.apiKey });
    const persisted = JSON.stringify({ ...newSettings, apiKey: '' });
    updateProfile({ ai_settings_json: persisted });
    setSettingsOpened(false);
  };

  useEffect(() => {
    if (!config) return;
    setHasServerApiKey(config.has_api_key);
    setDetectedNCtx(0);
  }, [userProfile.ai_settings_json, config?.provider, config?.endpoint, config?.model, config?.context_size, config?.has_api_key]);

  // Build sanitized portfolio summary context
  const primaryCurrency = summary.base_currency || 'EUR';
  const currencyData = summary.currencies?.find(c => c.currency === primaryCurrency);

  const instMap = new Map<number, Instrument>(instruments.map(i => [i.id, i]));
  const formattedHoldings = holdings.map(h => {
    const inst = instMap.get(h.instrument_id);
    return {
      name: h.instrument_name,
      ticker: h.instrument_ticker,
      isin: h.instrument_isin,
      type: h.instrument_type,
      assetClass: h.asset_class,
      value: money(h.value_minor, h.currency ?? primaryCurrency),
      ter: inst?.ter_bps ? percent(inst.ter_bps) : '0%',
      actualPct: percent(h.actual_bps),
    };
  });

  const portfolioContext = {
    investorProfile: includeProfile ? userProfile.user_description.trim() : undefined,
    baseCurrency: primaryCurrency,
    totalWealth: money(currencyData?.total_minor, primaryCurrency),
    cashBalance: money(currencyData?.balance_minor, primaryCurrency),
    investmentsTotal: money(currencyData?.portfolio_minor, primaryCurrency),
    accountsCount: accounts.length,
    holdingsCount: holdings.length,
    activeDiagnostics: (summary.diagnostics ?? []).map(d => ({
      severity: d.severity,
      title: d.title,
      message: d.message,
    })),
    holdings: formattedHoldings,
  };

  const contextJSON = JSON.stringify(portfolioContext, null, 2);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  useEffect(() => {
    if (messages.length) scrollToBottom();
  }, [messages, loading]);

  const stopAI = () => {
    if (activeSessionId) void stopChatSession(activeSessionId);
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setLoading(false);
  };

  const status = agentStatus(userProfile.ai_settings_json, config);
  const local = settings.provider === 'local';
  const live = local && runningLocalModel(settings.endpoint, config);
  const waiting = local && !live;
  const context = local ? live && live.contextSize : detectedNCtx || settings.contextSize;

  const askAI = async (queryText = prompt) => {
    const textToSend = queryText.trim();
    if (!config || waiting || !textToSend || loading || opening) return;

    let currentSessionId = activeSessionId;
    if (!currentSessionId) {
      currentSessionId = `chat-${Date.now()}`;
      setActiveSessionId(currentSessionId);
      updateSessionURL(currentSessionId, true);
    }

    const userMsg: ChatMessage = {
      id: String(Date.now()),
      role: 'user',
      content: textToSend,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const updatedMessages = [...messages, userMsg];
    setPrompt('');
    setLoading(true);
    setError('');

    const assistantMsgId = String(Date.now() + 1);
    const controller = new AbortController();
    abortControllerRef.current = controller;

    let saved = false;
    try {
      await saveMessages(updatedMessages, currentSessionId);
      if (controller.signal.aborted) return;
      saved = true;
      await consumeReply({
          allowWebSearch,
          provider: settings.provider,
          endpoint: settings.endpoint,
          model: settings.model,
          apiKey,
          contextSize: settings.contextSize,
          messages: updatedMessages.map(m => ({ role: m.role, content: m.content })),
          portfolioContextJson: contextJSON,
          sessionId: currentSessionId,
        }, controller, updatedMessages, assistantMsgId);
    } catch (cause) {
      if (controller.signal.aborted) return;

      if (saved) {
        // The server can finish after a disconnect. Never save a partial reply on the next send.
        setOpening('failed');
      } else {
        setMessages(messages);
        setPrompt(current => current || textToSend);
      }
      setError(cause instanceof Error ? cause.message : 'Could not send this message.');

    } finally {
      if (abortControllerRef.current === controller) {
        setLoading(false);
        abortControllerRef.current = null;
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void askAI();
    }
  };

  return (
    <ViewShell error={error} onCloseError={() => setError('')}>
      <SectionHeader
        title="Agent"
        badge={<Badge color="teal" variant="light">Read only</Badge>}
        actions={
          <Group gap="xs">
            <Button
              variant="light"
              color="teal"
              size="xs"
              leftSection={<IconPlus size={14} />}
              onClick={createNewChat}
            >
              New chat
            </Button>
            <Button
              variant="default"
              size="xs"
              leftSection={<IconHistory size={14} />}
              onClick={() => setHistoryOpened(true)}
            >
              History
            </Button>
            <Button
              variant="default"
              size="xs"
              leftSection={<IconSettings size={14} />}
              onClick={() => setSettingsOpened(true)}
            >
              Settings
            </Button>
          </Group>
        }
      />

      {opening === 'loading' && <LoadingStatus>Opening conversation…</LoadingStatus>}
      {opening === 'failed' && (
        <Button variant="light" onClick={() => void loadSession(activeSessionId, false)}>Retry opening chat</Button>
      )}

      {messages.length > 0 && (
        <Stack gap="md">
          {messages.map((msg, index) => {
            const isLastMsg = index === messages.length - 1;
            const isGeneratingThisMsg = msg.role === 'assistant' && loading && isLastMsg;

            if (msg.role === 'error') {
              return (
                <Alert
                  key={msg.id}
                  color="red"
                  variant="light"
                  radius="lg"
                  title="AI Execution Error"
                  style={{ maxWidth: '85%', alignSelf: 'flex-start', borderLeft: '4px solid var(--mantine-color-red-6)' }}
                >
                  <Group justify="space-between" align="start" mb={6}>
                    <Text size="xs" c="dimmed">{msg.timestamp}</Text>
                  </Group>
                  <Text size="xs" mb="sm" style={{ whiteSpace: 'pre-wrap', fontFamily: 'monospace' }}>
                    {msg.content}
                  </Text>
                  <Group gap="xs">
                    <Button size="xs" color="red" variant="filled" onClick={() => setSettingsOpened(true)}>
                      Configure AI Settings
                    </Button>
                  </Group>
                </Alert>
              );
            }

            return (
              <Card
                key={msg.id}
                className="metric"
                p="md"
                radius="lg"
                style={{
                  alignSelf: msg.role === 'user' ? 'flex-end' : 'flex-start',
                  maxWidth: '85%',
                  backgroundColor: msg.role === 'user' ? 'var(--mantine-color-teal-light)' : undefined,
                  borderColor: msg.role === 'user' ? 'color-mix(in srgb, var(--mantine-primary-color-5) 35%, var(--line))' : undefined,
                }}
              >
                <Group justify="space-between" mb="xs">
                  <Text size="xs" fw={700} c={msg.role === 'user' ? 'var(--accent-ink)' : 'dimmed'}>
                    {msg.role === 'user' ? 'You' : 'Agent'}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {msg.timestamp}
                  </Text>
                </Group>

                {msg.toolCalls && msg.toolCalls.length > 0 && (
                  <Accordion variant="contained" radius="md" chevronPosition="right" mb="xs">
                    <Accordion.Item value="mcp-calls">
                      <Accordion.Control style={{ padding: '6px 10px' }}>
                        <Group gap="xs" align="center">
                          <Badge color="teal" size="xs" variant="filled">
                            MCP Tool Call{msg.toolCalls.length > 1 ? 's' : ''} ({msg.toolCalls.length})
                          </Badge>
                          <Text size="xs" c="dimmed" ff="monospace" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {msg.toolCalls.map(tc => tc.name).join(', ')}
                          </Text>
                        </Group>
                      </Accordion.Control>
                      <Accordion.Panel>
                        <Stack gap="xs" pt="xs">
                          {msg.toolCalls.map((tc, idx) => {
                            let prettyResult = tc.result;
                            try {
                              prettyResult = JSON.stringify(JSON.parse(tc.result), null, 2);
                            } catch {
                              /* optional */
                            }
                            return (
                              <Paper key={idx} withBorder p="xs" radius="sm" bg="var(--quiet)">
                                <Group justify="space-between" mb={4}>
                                  <Group gap="xs">
                                    <Code color="teal" fw={700}>POST /mcp → {tc.name}</Code>
                                  </Group>
                                  <Badge size="xs" color="gray" variant="outline">JSON-RPC 2.0</Badge>
                                </Group>

                                <Text size="xs" fw={700} c="dimmed" mt={4}>Input Arguments:</Text>
                                <Code block style={{ fontSize: '11px', maxHeight: '120px', overflow: 'auto', padding: '6px' }}>
                                  {JSON.stringify(tc.args, null, 2)}
                                </Code>

                                <Text size="xs" fw={700} c="dimmed" mt={4}>Response Payload:</Text>
                                <Code block style={{ fontSize: '11px', maxHeight: '200px', overflow: 'auto', padding: '6px' }}>
                                  {prettyResult}
                                </Code>
                              </Paper>
                            );
                          })}
                        </Stack>
                      </Accordion.Panel>
                    </Accordion.Item>
                  </Accordion>
                )}

                <Box style={{ lineHeight: 1.5, fontSize: 14 }}>
                  {msg.content.trim() ? (
                    <MarkdownRenderer content={msg.content} />
                  ) : isGeneratingThisMsg ? (
                    <Group gap="xs" py="xs" align="center">
                      <Loader size="sm" color="teal" type="dots" />
                      <Text size="xs" c="dimmed" fs="italic">
                        Thinking...
                      </Text>
                    </Group>
                  ) : null}
                </Box>
              </Card>
            );
          })}
        </Stack>
      )}
      {messages.length > 0 && <div ref={messagesEndRef} />}

      <Paper withBorder p="xs" radius="md" className="section-card">
        <Stack gap="xs">
          <Group justify="space-between" gap={4}>
            <Group gap={6} style={{ minWidth: 0 }}>
              {messages.length > 0 && <Text fw={600} size="sm" truncate maw={220}>{activeSessionTitle}</Text>}
              {local && <Badge size="sm" variant="light" color={status.color} title={status.label}>
                {!config ? 'Checking' : config.local_preparing ? 'Starting' : live ? 'Ready' : config.local_model ? 'Check settings' : 'Offline'}
              </Badge>}
              <Text size="xs" fw={600} style={{ overflowWrap: 'anywhere' }}>
                {local ? (live ? live.model : !config || config.local_preparing ? 'Checking model…' : 'No model loaded') : settings.model}
              </Text>
              {context && <Text size="xs" c="dimmed">{settings.provider} · {Math.round(context / 1024)}K</Text>}
            </Group>
            <Group gap={2}>
              <Button size="compact-xs" variant="subtle" color={allowWebSearch || includeProfile ? 'teal' : 'gray'}
                aria-expanded={panel === 'options'} leftSection={<IconAdjustmentsHorizontal size={14} />}
                onClick={() => setPanel(panel === 'options' ? undefined : 'options')}>
                Options{allowWebSearch && ' · Web'}{includeProfile && ' · Profile'}
              </Button>
              <Button size="compact-xs" variant="subtle" color="gray" aria-expanded={panel === 'checks'}
                rightSection={<IconChevronDown size={13} style={{ transform: panel === 'checks' ? 'rotate(180deg)' : undefined }} />}
                onClick={() => setPanel(panel === 'checks' ? undefined : 'checks')}>Quick checks</Button>
            </Group>
          </Group>
          {waiting && config && (
            <Text size="sm" c="dimmed" role="status">
              {config.local_preparing ? 'Preparing the model. You can draft a question while it loads.' : <>
                Run <Code>just ai-start</Code> or <Anchor size="sm" component="button" onClick={() => setSettingsOpened(true)}>choose a local model</Anchor> to start chatting.
              </>}
            </Text>
          )}
          <Group gap="xs" wrap="nowrap" align="end">
            <Textarea
              aria-label="Ask the model"
              placeholder="Ask about your portfolio…"
              autosize
              minRows={1}
              maxRows={8}
              style={{ flex: 1, minWidth: 0 }}
              disabled={Boolean(opening)}
              value={prompt}
              onChange={e => setPrompt(e.currentTarget.value)}
              onKeyDown={handleKeyDown}
            />
            {loading ? (
              <ActionIcon size={36} color="red" aria-label="Stop" title="Stop" onClick={stopAI}><IconSquareFilled size={14} /></ActionIcon>
            ) : (
              <ActionIcon size={36} aria-label="Send Message" title="Send message"
                disabled={!config || waiting || Boolean(opening) || !prompt.trim()} onClick={() => void askAI()}>
                <IconArrowUp size={18} />
              </ActionIcon>
            )}
          </Group>
          {panel === 'options' && <Stack gap="xs">
            <Group gap="md">
              <Checkbox size="xs" disabled={loading} label="Search the web and justETF" checked={allowWebSearch} onChange={e => setAllowWebSearch(e.currentTarget.checked)} />
              {userProfile.user_description.trim() && <Checkbox size="xs" disabled={loading} label="Include investor profile" checked={includeProfile} onChange={e => setIncludeProfile(e.currentTarget.checked)} />}
            </Group>
            <Text size="xs" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
              {settings.endpoint} receives your chat, portfolio summary, positions and tool results. Cash interest results include active account names, institutions, balances, rates and projections. Account and holding notes stay private.
            </Text>
            <details>
              <summary style={{ cursor: 'pointer', fontSize: 'var(--mantine-font-size-xs)' }}>
                <IconLock size={13} style={{ verticalAlign: 'middle' }} /> Review shared data
              </summary>
              {!userProfile.user_description.trim() && <Text size="xs" mt="xs">
                You can <Anchor size="xs" href="/settings">add an investor profile</Anchor> and choose when to share it.
              </Text>}
              <Code block mt="xs" mah={220} style={{ overflow: 'auto' }}>{contextJSON}</Code>
            </details>
            <Text size="xs" c="dimmed">Verify figures independently. AI answers are for information only.</Text>
          </Stack>}
          {panel === 'checks' && <LocalAnswers currency={primaryCurrency} accounts={accounts} holdings={holdings} snapshots={snapshots} instruments={instruments} />}
        </Stack>
      </Paper>

      {historyOpened && <ChatHistory activeId={activeSessionId} busy={loading}
        onClose={() => setHistoryOpened(false)} onSelect={loadSession} onRename={setActiveSessionTitle} />}

      <AISettingsModal
        opened={settingsOpened}
        onClose={() => setSettingsOpened(false)}
        settings={{ ...settings, apiKey }}
        config={config}
        refreshAI={refreshAI}
        hasServerApiKey={hasServerApiKey}
        onSave={saveSettings}
        onServerApiKeySaved={saved => setHasServerApiKey(saved)}
      />
    </ViewShell>
  );
}
