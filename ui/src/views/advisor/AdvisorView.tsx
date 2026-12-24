import { useState, useEffect, useRef } from 'react';
import {
  IconSquareFilled,
  IconTrash,
  IconSettings,
  IconHistory,
  IconPlus,
  IconMessage,
  IconPencil,
  IconCheck,
  IconX,
  IconClock,
  IconAlertTriangle,
  IconSparkles,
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
  Divider,
  Drawer,
  Group,
  Loader,
  Paper,
  ScrollArea,
  Checkbox,
  Stack,
  Text,
  TextInput,
  Textarea,
  Tooltip,
} from '@mantine/core';
import type { Account, Holding, Instrument, Summary } from '../../api';
import type { ChatSessionData, ChatMessageData } from './api';
import { ViewShell } from '../../components/ViewShell';
import { SectionHeader } from '../../components/SectionHeader';
import {
  streamChat,
  listChatSessions,
  getChatSession,
  saveChatSession,
  deleteChatSession,
  stopChatSession,
  getChatStatus,
  getAIConfig,
} from './api';
import { MarkdownRenderer } from './MarkdownRenderer';
import { money, percent } from '../../utils/format';
import { getProfile, updateProfile, useProfile } from '../../hooks/useProfile';

import { AISettingsModal, type AISettings } from './AISettingsModal';

const defaultSettings: AISettings = {
  provider: 'local',
  endpoint: 'http://localhost:8080/v1',
  model: 'deepseek-r1-distill-qwen-7b',
  apiKey: '',
  contextSize: 16384,
};

function getSavedSettings(): AISettings {
  try {
    const raw = getProfile().ai_settings_json;
    if (!raw) return defaultSettings;
    const parsed = JSON.parse(raw);
    const saved = {
      ...defaultSettings,
      ...parsed,
      apiKey: '',
      contextSize: parsed.contextSize ? Number(parsed.contextSize) : defaultSettings.contextSize,
    };
    return saved;
  } catch {
    return defaultSettings;
  }
}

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

export function AdvisorView({
  summary,
  accounts,
  holdings,
  instruments,
}: {
  summary: Summary;
  accounts: Account[];
  holdings: Holding[];
  instruments: Instrument[];
}) {
  const [userProfile] = useProfile();
  const [settings, setSettings] = useState<AISettings>(getSavedSettings);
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

  const [sessions, setSessions] = useState<ChatSessionData[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>(() => {
    return getURLSessionId() || `chat-${Date.now()}`;
  });
  const [isDraftSession, setIsDraftSession] = useState<boolean>(() => {
    return !getURLSessionId();
  });
  const [activeSessionTitle, setActiveSessionTitle] = useState<string>('New Conversation');
  const [historyOpened, setHistoryOpened] = useState(false);
  const [editingTitleId, setEditingTitleId] = useState<string | null>(null);
  const [editTitleValue, setEditTitleValue] = useState<string>('');

  const [messages, setMessages] = useState<ChatMessage[]>([]);

  const refreshSessions = async () => {
    try {
      const list = await listChatSessions();
      setSessions(list);
      return list;
    } catch {
      return [];
    }
  };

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

  const reconnectToActiveStream = async (sessionId: string, existingMsgs: ChatMessage[]) => {
    setLoading(true);
    setError('');

    const lastMsg = existingMsgs.length > 0 ? existingMsgs[existingMsgs.length - 1] : null;
    const assistantMsgId = lastMsg?.role === 'assistant' ? lastMsg.id : `assistant-${Date.now()}`;
    const previous = lastMsg?.role === 'assistant' ? existingMsgs.slice(0, -1) : existingMsgs;
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      await consumeReply({ sessionId, resumeOnly: true }, controller, previous, assistantMsgId);
      void refreshSessions();
    } catch (cause) {
      if (cause instanceof Error && (cause.name === 'AbortError' || cause.message.toLowerCase().includes('abort'))) {
        return;
      }
      setError(cause instanceof Error ? cause.message : 'Failed to reconnect to the AI response stream.');
    } finally {
      if (abortControllerRef.current === controller) {
        setLoading(false);
        abortControllerRef.current = null;
      }
    }
  };

  const loadSession = async (sessionId: string, syncURL = true) => {
    abortControllerRef.current?.abort();
    try {
      const data = await getChatSession(sessionId);
      if (data && data.messages) {
        const loadedMsgs: ChatMessage[] = data.messages.map(m => {
          let toolCalls: MCPToolCallRecord[] | undefined;
          if (m.tool_calls_json) {
            try {
              toolCalls = JSON.parse(m.tool_calls_json);
            } catch {
              /* ignore */
            }
          }
          return {
            id: m.id,
            role: m.role as any,
            content: m.content,
            timestamp: m.timestamp,
            toolCalls,
          };
        });
        setMessages(loadedMsgs);
        setActiveSessionTitle(data.title || 'New Conversation');
        setActiveSessionId(data.id);
        setIsDraftSession(false);
        if (syncURL) {
          updateSessionURL(data.id, true);
        }

        const status = await getChatStatus(data.id);
        if (status.isGenerating) {
          setLoading(true);
          if (status.actualNCtx > 0) setDetectedNCtx(status.actualNCtx);
          void reconnectToActiveStream(data.id, loadedMsgs);
        }
      }
    } catch {
      /* ignore */
    }
  };

  useEffect(() => {
    const handleUrlState = async () => {
      await refreshSessions();
      const urlSession = getURLSessionId();
      if (urlSession) {
        await loadSession(urlSession, false);
      } else {
        const freshId = `chat-${Date.now()}`;
        setActiveSessionId(freshId);
        setActiveSessionTitle('New Conversation');
        setMessages([]);
        setIsDraftSession(true);
      }
    };

    void handleUrlState();

    const onPopState = () => {
      void handleUrlState();
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const saveMessages = async (nextMessages: ChatMessage[], overrideTitle?: string, targetSessionId?: string) => {
    setMessages(nextMessages);
    const sessionIdToSave = targetSessionId || activeSessionId;
    let titleToSave = overrideTitle || activeSessionTitle;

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

    await saveChatSession(sessionIdToSave, titleToSave || 'New Conversation', payloadMessages);
    void refreshSessions();
  };

  const createNewChat = () => {
    abortControllerRef.current?.abort();
    const newId = `chat-${Date.now()}`;
    setActiveSessionId(newId);
    setActiveSessionTitle('New Conversation');
    setMessages([]);
    setIsDraftSession(true);
    setError('');
    updateSessionURL(null);
  };

  const removeSession = async (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    try {
      await deleteChatSession(id);
      const remaining = await refreshSessions();
      if (id === activeSessionId) {
        if (remaining.length > 0) {
          await loadSession(remaining[0].id);
        } else {
          createNewChat();
        }
      }
    } catch {
      /* optional */
    }
  };

  const saveEditedTitle = async (id: string) => {
    const target = sessions.find(s => s.id === id);
    if (!target) return;
    try {
      await saveChatSession(id, editTitleValue || 'Conversation', target.messages || []);
      if (id === activeSessionId) {
        setActiveSessionTitle(editTitleValue || 'Conversation');
      }
      setEditingTitleId(null);
      void refreshSessions();
    } catch {
      /* optional */
    }
  };

  const saveSettings = (newSettings: AISettings) => {
    setSettings(newSettings);
    const persisted = JSON.stringify({ ...newSettings, apiKey: '' });
    updateProfile({ ai_settings_json: persisted });
    setSettingsOpened(false);
  };

  useEffect(() => {
    if (!userProfile.ai_settings_json) return;
    try {
      const parsed = JSON.parse(userProfile.ai_settings_json);
      setSettings(current => ({ ...current, ...parsed, apiKey: current.apiKey }));
    } catch {
      /* validation is enforced by the profile service */
    }
  }, [userProfile.ai_settings_json]);

  // Load server-side AI config on mount to know whether an API key is stored.
  useEffect(() => {
    getAIConfig().then(cfg => {
      setHasServerApiKey(cfg.has_api_key);
      // Merge server defaults for provider/endpoint/model if local storage has none.
      setSettings(current => ({
        provider: current.provider || (cfg.provider as AISettings['provider']) || current.provider,
        endpoint: current.endpoint || cfg.endpoint || current.endpoint,
        model: current.model || cfg.model || current.model,
        apiKey: current.apiKey,
        contextSize: current.contextSize || cfg.context_size || current.contextSize,
      }));
    }).catch(() => { /* server may not support endpoint yet */ });
  }, []);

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

  const abortControllerRef = useRef<AbortController | null>(null);
  useEffect(() => () => abortControllerRef.current?.abort(), []);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading]);

  const stopAI = () => {
    void stopChatSession(activeSessionId);
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setLoading(false);
  };

  const askAI = async (queryText = prompt) => {
    const textToSend = queryText.trim();
    if (!textToSend || loading) return;

    let currentSessionId = activeSessionId;
    if (isDraftSession) {
      currentSessionId = `chat-${Date.now()}`;
      setActiveSessionId(currentSessionId);
      setIsDraftSession(false);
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

    try {
      await saveMessages(updatedMessages, undefined, currentSessionId);
      await consumeReply({
          allowWebSearch,
          provider: settings.provider,
          endpoint: settings.endpoint,
          model: settings.model,
          apiKey: settings.apiKey,
          contextSize: settings.contextSize || 16384,
          messages: updatedMessages.map(m => ({ role: m.role, content: m.content })),
          portfolioContextJson: contextJSON,
          sessionId: currentSessionId,
        }, controller, updatedMessages, assistantMsgId);
      void refreshSessions();
    } catch (cause) {
      if (cause instanceof Error && (cause.name === 'AbortError' || cause.message.toLowerCase().includes('abort'))) {
        return;
      }

      const errMsg =
        cause instanceof Error
          ? cause.message
          : 'Failed to stream from AI provider. Please check your AI settings endpoint (e.g. Local OpenAI http://localhost:8080/v1 or Ollama http://localhost:11434/v1).';
      setError(errMsg);

    } finally {
      if (abortControllerRef.current === controller) {
        setLoading(false);
        abortControllerRef.current = null;
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void askAI();
    }
  };

  return (
    <ViewShell error={error} onCloseError={() => setError('')}>
      <SectionHeader
        title="Portfolio Advisor"
        subtitle="Interactive portfolio intelligence and strategic financial analysis."
        badge={<Badge color="teal" variant="light">MCP Proto API Enabled</Badge>}
        actions={
          <Group gap="xs">
            <Button
              variant="light"
              color="teal"
              size="xs"
              leftSection={<IconPlus size={14} />}
              onClick={createNewChat}
            >
              New Chat
            </Button>
            <Button
              variant="default"
              size="xs"
              leftSection={<IconHistory size={14} />}
              onClick={() => {
                void refreshSessions();
                setHistoryOpened(true);
              }}
            >
              History & Recovery {sessions.length > 0 && `(${sessions.length})`}
            </Button>
            <Button
              variant="default"
              size="xs"
              leftSection={<IconSettings size={14} />}
              onClick={() => setSettingsOpened(true)}
            >
              AI Settings ({settings.provider} · {settings.contextSize >= 1024 ? `${Math.round(settings.contextSize / 1024)}K` : settings.contextSize})
            </Button>
          </Group>
        }
      />

      <Box
        p="xs"
        px="sm"
        mb="md"
        style={{
          borderRadius: 8,
          background: 'light-dark(#fffbeb, rgba(245, 158, 11, 0.07))',
          border: '1px solid light-dark(#fde68a, rgba(245, 158, 11, 0.25))',
        }}
      >
        <Group gap={8} wrap="nowrap" align="center">
          <IconAlertTriangle size={15} color="#d97706" style={{ flexShrink: 0 }} />
          <Text size="xs" style={{ color: 'light-dark(#92400e, #fef3c7)', lineHeight: 1.45 }}>
            <Text span fw={700} inherit>Financial Disclaimer:</Text>{' '}
            Portfolio Advisor analyses are for educational and informational purposes only and do not constitute certified financial, investment, legal, or tax advice. Always verify recommendations independently.
          </Text>
        </Group>
      </Box>

      {!userProfile.user_description.trim() && (
        <Paper
          withBorder
          p="xs"
          px="sm"
          mb="md"
          radius="md"
          style={{
            background: 'light-dark(#f8fafc, #161b22)',
            borderColor: 'light-dark(#e2e8f0, #21262d)',
          }}
        >
          <Group justify="space-between" align="center">
            <Text size="xs" c="dimmed">
              Your investor profile is currently empty. Completing it helps Portfolio Advisor provide personalized advice.
            </Text>
            <Button size="compact-xs" variant="light" color="teal" component="a" href="?tab=settings">
              Fill Profile in Settings →
            </Button>
          </Group>
        </Paper>
      )}

      {messages.length === 0 ? (
        <Paper
          withBorder
          p="xl"
          radius="lg"
          style={{
            textAlign: 'center',
            background: 'light-dark(#ffffff, #161b22)',
            borderColor: 'light-dark(#e2e8f0, #21262d)',
            padding: '52px 24px',
          }}
        >
          <Box
            style={{
              width: 52,
              height: 52,
              borderRadius: '50%',
              margin: '0 auto 16px',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'light-dark(rgba(20, 184, 166, 0.10), rgba(20, 184, 166, 0.15))',
              color: 'var(--mantine-color-teal-6)',
              border: '1px solid light-dark(rgba(20, 184, 166, 0.25), rgba(20, 184, 166, 0.35))',
            }}
          >
            <IconSparkles size={26} />
          </Box>
          <Text fw={700} size="lg" mb={6}>
            How can I assist your portfolio today?
          </Text>
          <Text size="sm" c="dimmed" style={{ maxWidth: 480, margin: '0 auto', lineHeight: 1.5 }}>
            Ask questions about asset allocation, rebalancing, fee drag, or query the live ETF catalog.
          </Text>
        </Paper>
      ) : (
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
                  backgroundColor:
                    msg.role === 'user'
                      ? 'light-dark(var(--mantine-color-teal-1), var(--mantine-color-teal-9))'
                      : 'light-dark(var(--mantine-color-gray-0), var(--mantine-color-dark-6))',
                  border: msg.role === 'user'
                    ? '1px solid light-dark(var(--mantine-color-teal-3), rgba(32,201,151,0.3))'
                    : '1px solid light-dark(var(--mantine-color-gray-2), var(--mantine-color-dark-4))',
                }}
              >
                <Group justify="space-between" mb="xs">
                  <Text size="xs" fw={700} c={msg.role === 'user' ? 'teal.7' : 'dimmed'}>
                    {msg.role === 'user' ? 'You' : 'Portfolio Advisor'}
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
                              <Paper key={idx} withBorder p="xs" radius="sm" style={{ backgroundColor: 'light-dark(var(--mantine-color-gray-1), rgba(0,0,0,0.2))' }}>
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
      <div ref={messagesEndRef} style={{ height: 1 }} />

      <Paper
        className="metric"
        p="md"
        radius="lg"
        style={{
          position: 'sticky',
          bottom: 12,
          zIndex: 100,
          backgroundColor: 'light-dark(white, var(--mantine-color-dark-7))',
          border: '1px solid light-dark(#cbd5e1, #334155)',
          boxShadow: 'light-dark(0 4px 20px rgba(0,0,0,0.06), 0 -4px 20px rgba(0,0,0,0.35))',
        }}
      >
        <Stack gap="sm">
          <Text size="xs" c="dimmed">
            {settings.endpoint || settings.provider} receives the conversation, portfolio summary, positions and tool results. Account and holding notes are excluded.
          </Text>
          <Group>
            {userProfile.user_description.trim() && <Checkbox disabled={loading} label="Include investor profile" checked={includeProfile} onChange={e => setIncludeProfile(e.currentTarget.checked)} />}
            <Checkbox disabled={loading} label="Allow external web and justETF searches" checked={allowWebSearch} onChange={e => setAllowWebSearch(e.currentTarget.checked)} />
          </Group>
          <Textarea
            placeholder="Type any question about your investment portfolio, allocation, rebalancing, or fee drag... (Press Enter to send, Shift+Enter for new line)"
            autosize
            minRows={2}
            maxRows={6}
            value={prompt}
            onChange={e => setPrompt(e.currentTarget.value)}
            onKeyDown={handleKeyDown}
          />

          <Group justify="space-between" align="center">
            <Text size="xs" c="dimmed">
              Press <Text span fw={600} ff="monospace">Enter</Text> to send · Active Model: <Text span fw={700} c="teal">{settings.model}</Text> ({settings.provider} · {detectedNCtx > 0 && detectedNCtx !== settings.contextSize ? (
                <Text span>
                  <Text span fw={700} c="orange">{detectedNCtx >= 1024 ? `${Math.round(detectedNCtx / 1024)}K` : detectedNCtx} Context</Text>
                  <Text span c="dimmed" size="xs"> (server limit; configured {settings.contextSize >= 1024 ? `${Math.round(settings.contextSize / 1024)}K` : settings.contextSize}K — restart server with <Text span ff="monospace">just ai-start</Text>)</Text>
                </Text>
              ) : (
                <Text span fw={700} c="teal">{settings.contextSize >= 1024 ? `${Math.round(settings.contextSize / 1024)}K` : settings.contextSize} Context</Text>
              )})
            </Text>
            {loading ? (
              <Button
                color="red"
                variant="filled"
                leftSection={<IconSquareFilled size={14} />}
                onClick={stopAI}
              >
                Stop Generation
              </Button>
            ) : (
              <Button
                color="teal"
                disabled={!prompt.trim()}
                onClick={() => void askAI()}
              >
                Send Message
              </Button>
            )}
          </Group>
        </Stack>
      </Paper>

      <Accordion variant="separated" radius="lg">
        <Accordion.Item value="preview">
          <Accordion.Control>
            <Group gap="xs">
              <Text size="xs" fw={700} c="dimmed">
                🔒 Privacy Inspection: View Data Context Included With Prompt
              </Text>
            </Group>
          </Accordion.Control>
          <Accordion.Panel>
            <Text size="xs" c="dimmed" mb="xs">
              This exact JSON payload is attached to your prompt so the AI model understands your situation:
            </Text>
            <Box
              component="pre"
              p="md"
              style={{
                borderRadius: 8,
                background: 'var(--mantine-color-dark-8, #1a1b1e)',
                color: '#e0e0e0',
                fontSize: 12,
                maxHeight: 240,
                overflow: 'auto',
              }}
            >
              {contextJSON}
            </Box>
          </Accordion.Panel>
        </Accordion.Item>
      </Accordion>

      <Drawer
        opened={historyOpened}
        onClose={() => setHistoryOpened(false)}
        title={
          <Group gap="xs">
            <IconHistory size={20} color="var(--mantine-color-teal-6)" />
            <Text fw={750} size="md">
              Saved Chat Sessions ({sessions.length})
            </Text>
          </Group>
        }
        position="right"
        size="md"
        padding="md"
      >
        <Stack gap="md" style={{ height: '100%' }}>
          <Group justify="space-between" align="center">
            <Text size="xs" c="dimmed">
              Select any previous chat to restore its history or manage conversations.
            </Text>
            <Button size="xs" variant="light" color="teal" leftSection={<IconPlus size={14} />} onClick={() => { createNewChat(); setHistoryOpened(false); }}>
              New Chat
            </Button>
          </Group>
          <Divider />
          <ScrollArea.Autosize mah={640} offsetScrollbars>
            {sessions.length === 0 ? (
              <Stack align="center" py="xl" gap="xs">
                <IconMessage size={32} color="var(--mantine-color-dimmed)" />
                <Text fw={650} size="sm">
                  No saved conversations yet
                </Text>
                <Text size="xs" c="dimmed">
                  Start asking questions to build your persistent consultation history.
                </Text>
              </Stack>
            ) : (
              <Stack gap="xs">
                {sessions.map(s => {
                  const isActive = s.id === activeSessionId;
                  const isEditing = editingTitleId === s.id;
                  return (
                    <Card
                      key={s.id}
                      withBorder
                      radius="md"
                      p="sm"
                      style={{
                        cursor: 'pointer',
                        borderColor: isActive ? 'var(--mantine-color-teal-6)' : undefined,
                        background: isActive ? 'var(--mantine-color-teal-light)' : 'var(--mantine-color-body)',
                      }}
                      onClick={() => {
                        void loadSession(s.id);
                        setHistoryOpened(false);
                      }}
                    >
                      <Group justify="space-between" align="center" wrap="nowrap" mb={4}>
                        {isEditing ? (
                          <Group gap="xs" style={{ flex: 1 }} onClick={e => e.stopPropagation()}>
                            <TextInput
                              size="xs"
                              value={editTitleValue}
                              onChange={e => setEditTitleValue(e.currentTarget.value)}
                              style={{ flex: 1 }}
                              autoFocus
                              onKeyDown={e => {
                                if (e.key === 'Enter') void saveEditedTitle(s.id);
                                else if (e.key === 'Escape') setEditingTitleId(null);
                              }}
                            />
                            <ActionIcon aria-label="Save chat title" size="xs" color="teal" onClick={() => void saveEditedTitle(s.id)}>
                              <IconCheck size={14} />
                            </ActionIcon>
                            <ActionIcon aria-label="Cancel chat title edit" size="xs" color="gray" onClick={() => setEditingTitleId(null)}>
                              <IconX size={14} />
                            </ActionIcon>
                          </Group>
                        ) : (
                          <Group gap="xs" align="center" style={{ flex: 1, minWidth: 0 }}>
                            <IconMessage size={16} color={isActive ? 'var(--mantine-color-teal-6)' : 'var(--mantine-color-dimmed)'} />
                            <Text fw={isActive ? 750 : 600} size="sm" truncate style={{ flex: 1 }}>
                              {s.title}
                            </Text>
                            {isActive && <Badge size="xs" color="teal">Active</Badge>}
                          </Group>
                        )}
                        <Group gap={4} style={{ flexShrink: 0 }} onClick={e => e.stopPropagation()}>
                          {!isEditing && (
                            <Tooltip label="Rename">
                              <ActionIcon
                              size="xs"
                              variant="subtle"
                              color="gray"
                              aria-label="Rename chat"
                                onClick={() => {
                                  setEditingTitleId(s.id);
                                  setEditTitleValue(s.title);
                                }}
                              >
                                <IconPencil size={14} />
                              </ActionIcon>
                            </Tooltip>
                          )}
                          <Tooltip label="Delete chat">
                            <ActionIcon
                              size="xs"
                              variant="subtle"
                              color="red"
                              aria-label="Delete chat"
                              onClick={e => void removeSession(s.id, e)}
                            >
                              <IconTrash size={14} />
                            </ActionIcon>
                          </Tooltip>
                        </Group>
                      </Group>
                      <Group justify="space-between" align="center" mt={6}>
                        <Group gap={4} align="center">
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
      </Drawer>

      <AISettingsModal
        opened={settingsOpened}
        onClose={() => setSettingsOpened(false)}
        settings={settings}
        hasServerApiKey={hasServerApiKey}
        onSave={saveSettings}
        onServerApiKeySaved={saved => setHasServerApiKey(saved)}
      />
    </ViewShell>
  );
}
