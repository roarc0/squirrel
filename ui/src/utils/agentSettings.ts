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

function preferredSettings(raw: string, cfg?: AIConfigResponse): AISettings {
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

export function runningLocalModel(endpoint: string, cfg?: AIConfigResponse) {
  const local = endpoint.replace('://localhost:', '://127.0.0.1:').replace(/\/+$/, '');
  if (cfg?.local_ready && !cfg.local_preparing && cfg.local_endpoint === local && cfg.local_model) {
    return { model: cfg.local_model, contextSize: cfg.local_context_size };
  }
}

export function agentSettings(raw: string, cfg?: AIConfigResponse): AISettings {
  const settings = preferredSettings(raw, cfg);
  const live = settings.provider === 'local' && runningLocalModel(settings.endpoint, cfg);
  return live ? { ...settings, model: live.model, contextSize: live.contextSize || settings.contextSize } : settings;
}

export function agentStatus(raw: string, cfg?: AIConfigResponse) {
  if (!cfg) return { color: 'gray', label: 'Local agent status unknown' };
  const settings = preferredSettings(raw, cfg);
  if (settings.provider !== 'local') return { color: 'gray', label: 'Local agent not selected' };
  if (cfg.local_preparing) return { color: 'orange', label: 'Preparing local agent' };
  if (!cfg.local_model) return { color: 'red', label: 'Local agent offline' };
  if (!cfg.local_ready) return { color: 'orange', label: 'Local agent not ready' };
  const live = runningLocalModel(settings.endpoint, cfg);
  return live ? { color: 'green', label: `Local agent ready · ${live.model}` }
    : { color: 'orange', label: 'Local server does not match Agent endpoint' };
}
