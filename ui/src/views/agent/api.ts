import { systemClient } from '../../api';
import { getToken } from '../../auth';
import type { ChatSessionData as Session } from '../../pb/v1/system_pb.js';

export type AIModelInfo = {
  id: string;
  name: string;
  filename: string;
  size_bytes: number;
  is_downloaded: boolean;
  source_url: string;
  description: string;
  download_percent: number;
  is_downloading: boolean;
};

export async function listAIModels(): Promise<AIModelInfo[]> {
  const res = await systemClient.listAIModels({});
  return (res.models ?? []).map((m) => ({
    id: m.id,
    name: m.name,
    filename: m.filename,
    size_bytes: Number(m.sizeBytes ?? 0),
    is_downloaded: Boolean(m.isDownloaded),
    source_url: m.sourceUrl ?? '',
    description: m.description ?? '',
    download_percent: Number(m.downloadPercent ?? 0),
    is_downloading: Boolean(m.isDownloading),
  }));
}

export async function downloadAIModel(modelName: string): Promise<{ success: boolean; message: string; modelId: string }> {
  const res = await systemClient.downloadAIModel({ modelName });
  return {
    success: Boolean(res.success),
    message: res.message ?? '',
    modelId: res.modelId ?? '',
  };
}

export type OllamaModelInfo = {
  name: string;
  size_bytes: number;
  modified_at: string;
};

export async function listOllamaModels(endpoint: string): Promise<OllamaModelInfo[]> {
  const res = await systemClient.listOllamaModels({ endpoint });
  return (res.models ?? []).map((m) => ({
    name: m.name,
    size_bytes: Number(m.sizeBytes ?? 0),
    modified_at: m.modifiedAt ?? '',
  }));
}

export async function loadOllamaModel(endpoint: string, model: string, contextSize: number): Promise<{ success: boolean; message: string }> {
  const res = await systemClient.loadOllamaModel({ endpoint, model, contextSize });
  return {
    success: Boolean(res.success),
    message: res.message ?? '',
  };
}

export async function restartLocalServer(modelFilename: string, contextSize: number, port?: number): Promise<{ success: boolean; message: string; actualNCtx: number }> {
  const res = await systemClient.restartLocalServer({ modelFilename, contextSize, port: port ?? 8080 });
  return {
    success: Boolean(res.success),
    message: res.message ?? '',
    actualNCtx: Number(res.actualNCtx ?? 0),
  };
}

export type StreamChatChunk = {
  deltaText: string;
  isMcpToolCall: boolean;
  toolName: string;
  toolArgsJson: string;
  toolResultJson: string;
  done: boolean;
  actualNCtx: number;
};

export async function* streamChat(
  req: { sessionId: string; resumeOnly: true } | {
    resumeOnly?: false;
    allowWebSearch: boolean;
    provider: string;
    endpoint: string;
    model: string;
    apiKey: string;
    contextSize?: number;
    messages: { role: string; content: string }[];
    portfolioContextJson: string;
    sessionId?: string;
  },
  options?: { signal?: AbortSignal }
): AsyncIterable<StreamChatChunk> {
  const stream = systemClient.streamChat(req, options);
  let done = false;
  for await (const chunk of stream) {
    done = chunk.done;
    if (chunk.errorMessage) {
      throw new Error(chunk.errorMessage);
    }
    yield {
      deltaText: chunk.deltaText ?? '',
      isMcpToolCall: Boolean(chunk.isMcpToolCall),
      toolName: chunk.toolName ?? '',
      toolArgsJson: chunk.toolArgsJson ?? '',
      toolResultJson: chunk.toolResultJson ?? '',
      done: Boolean(chunk.done),
      actualNCtx: Number(chunk.actualNCtx ?? 0),
    };
  }
  if (!done) throw new Error("Chat interrupted. Reopen this conversation to reconnect.");
}

export async function stopChatSession(sessionId: string): Promise<boolean> {
  const res = await systemClient.stopChatSession({ sessionId });
  return Boolean(res.success);
}

export async function getChatStatus(sessionId: string, signal?: AbortSignal): Promise<{ isGenerating: boolean; sessionId: string; actualNCtx: number }> {
  const res = await systemClient.getChatStatus({ sessionId }, { signal });
  return {
    isGenerating: Boolean(res.isGenerating),
    sessionId: res.sessionId ?? '',
    actualNCtx: Number(res.actualNCtx ?? 0),
  };
}

export type ChatMessageData = {
  id: string;
  role: string;
  content: string;
  timestamp: string;
  tool_calls_json?: string;
};

export type ChatSessionData = {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  messages: ChatMessageData[];
  message_count: number;
};

function toChatSession(s: Session): ChatSessionData {
  return {
    id: s.id ?? '',
    title: s.title ?? 'New Conversation',
    created_at: s.createdAt ?? '',
    updated_at: s.updatedAt ?? '',
    messages: s.messages.map(m => ({
      id: m.id ?? '',
      role: m.role ?? '',
      content: m.content ?? '',
      timestamp: m.timestamp ?? '',
      tool_calls_json: m.toolCallsJson ?? '',
    })),
    message_count: Number(s.messageCount ?? 0),
  };
}

export async function listChatSessions(): Promise<ChatSessionData[]> {
  const res = await systemClient.listChatSessions({});
  return res.sessions.map(toChatSession);
}

export async function getChatSession(id: string, signal?: AbortSignal): Promise<ChatSessionData | null> {
  const res = await systemClient.getChatSession({ id }, { signal });
  return res.session ? toChatSession(res.session) : null;
}

export async function saveChatSession(id: string, title: string, messages: ChatMessageData[]): Promise<ChatSessionData | null> {
  const res = await systemClient.saveChatSession({
    id,
    title,
    messages: messages.map(m => ({
      id: m.id,
      role: m.role,
      content: m.content,
      timestamp: m.timestamp,
      toolCallsJson: m.tool_calls_json ?? '',
    })),
  });
  return res.session ? toChatSession(res.session) : null;
}

export async function renameChatSession(id: string, title: string) {
  const res = await systemClient.saveChatSession({ id, title, renameOnly: true });
  if (!res.success) throw new Error('Could not rename this conversation.');
}

export async function deleteChatSession(id: string): Promise<boolean> {
  const res = await systemClient.deleteChatSession({ id });
  return Boolean(res.success);
}

export type AIConfigResponse = {
  provider: string;
  endpoint: string;
  model: string;
  context_size: number;
  has_api_key: boolean;
};

export async function getAIConfig(): Promise<AIConfigResponse> {
  const res = await fetch('/api/config/ai', { headers: getToken() ? { Authorization: `Bearer ${getToken()}` } : {} });
  if (!res.ok) throw new Error(`getAIConfig: ${res.status}`);
  return res.json();
}

export async function updateAIConfig(patch: {
  provider?: string;
  endpoint?: string;
  model?: string;
  api_key?: string;
  context_size?: number;
}): Promise<AIConfigResponse> {
  const res = await fetch('/api/config/ai', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}) },
    body: JSON.stringify(patch),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `updateAIConfig: ${res.status}`);
  }
  return res.json();
}
