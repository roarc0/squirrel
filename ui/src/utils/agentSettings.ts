import type { AIConfigResponse } from '../api';

export type AISettings = {
  provider: 'local' | 'ollama' | 'openai' | 'custom';
  endpoint: string;
  model: string;
  apiKey: string;
  contextSize: number;
};

export const localSettings: AISettings = {
  provider: 'local',
  endpoint: 'http://127.0.0.1:7342/v1',
  model: 'gemma-4-12b-it',
  apiKey: '',
  contextSize: 32768,
};

export function agentSettings(raw: string, cfg?: AIConfigResponse): AISettings {
  const defaults = cfg ? {
    provider: cfg.provider as AISettings['provider'],
    endpoint: cfg.endpoint,
    model: cfg.model,
    apiKey: '',
    contextSize: cfg.context_size,
  } : localSettings;
  if (!raw) return defaults;
  try {
    const saved = JSON.parse(raw);
    // Retire only the old built-in local presets. Keep explicit provider and endpoint choices.
    if (saved.provider === 'local' && /^http:\/\/(localhost|127\.0\.0\.1):8080\/v1\/?$/.test(saved.endpoint)
        && ['deepseek-r1-distill-qwen-7b', 'qwen3-8b'].includes(saved.model)) {
      return defaults.provider === 'local' ? defaults : localSettings;
    }
    return { ...localSettings, ...saved, apiKey: '', contextSize: Number(saved.contextSize) || localSettings.contextSize };
  } catch {
    return localSettings;
  }
}

export function agentStatus(raw: string, cfg?: AIConfigResponse) {
  if (!cfg) return { color: 'gray', label: 'Local agent status unknown' };
  const settings = agentSettings(raw, cfg);
  if (settings.provider !== 'local') return { color: 'gray', label: 'Local agent not selected' };
  const endpoint = settings.endpoint.replace('://localhost:', '://127.0.0.1:').replace(/\/$/, '');
  if (cfg.local_preparing) return { color: 'orange', label: 'Preparing local agent' };
  if (!cfg.local_model) return { color: 'gray', label: 'Local agent offline' };
  if (!cfg.local_ready) return { color: 'orange', label: 'Local agent not ready' };
  if (cfg.local_endpoint !== endpoint || cfg.local_model !== settings.model) {
    return { color: 'orange', label: 'Local server does not match Agent settings' };
  }
  return { color: 'green', label: `Local agent ready · ${settings.model}` };
}
