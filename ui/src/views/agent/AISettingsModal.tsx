import { useState, useEffect } from 'react';
import {
  Alert,
  Box,
  Button,
  Group,
  Modal,
  Autocomplete,
  PasswordInput,
  Progress,
  Select,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import type { AIConfigResponse } from '../../api';
import { agentSettings, localSettings, runningLocalModel, type AISettings } from '../../utils/agentSettings';
import type { AIModelInfo, OllamaModelInfo } from './api';
import {
  listAIModels,
  downloadAIModel,
  listOllamaModels,
  loadOllamaModel,
  restartLocalServer,
  updateAIConfig,
} from './api';

export function AISettingsModal({
  opened,
  onClose,
  settings,
  config,
  refreshAI,
  hasServerApiKey,
  onSave,
  onServerApiKeySaved,
}: {
  opened: boolean;
  onClose: () => void;
  settings: AISettings;
  config?: AIConfigResponse;
  refreshAI: () => Promise<AIConfigResponse | undefined>;
  hasServerApiKey: boolean;
  onSave: (newSettings: AISettings) => void;
  onServerApiKeySaved: (hasKey: boolean) => void;
}) {
  const [provider, setProvider] = useState(settings.provider);
  const [endpoint, setEndpoint] = useState(settings.endpoint);
  const [model, setModel] = useState(settings.model);
  const [apiKey, setApiKey] = useState(settings.apiKey);
  const [contextSize, setContextSize] = useState(settings.contextSize || localSettings.contextSize);

  const [availableModels, setAvailableModels] = useState<AIModelInfo[]>([]);
  const [ollamaModels, setOllamaModels] = useState<OllamaModelInfo[]>([]);
  const [ollamaLoading, setOllamaLoading] = useState(false);
  const [ollamaLoadNotice, setOllamaLoadNotice] = useState('');
  const [ollamaLoadError, setOllamaLoadError] = useState('');
  const [localServerLoading, setLocalServerLoading] = useState(false);
  const [localServerError, setLocalServerError] = useState('');
  const [downloadInput, setDownloadInput] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [downloadNotice, setDownloadNotice] = useState('');
  const [downloadError, setDownloadError] = useState('');
  const [serverSaveLoading, setServerSaveLoading] = useState(false);
  const [serverSaveNotice, setServerSaveNotice] = useState('');
  const [serverSaveError, setServerSaveError] = useState('');

  const loadModels = async () => {
    try {
      const models = await listAIModels();
      setAvailableModels(models);
    } catch {
      /* optional */
    }
  };

  const fetchOllamaModels = async (ep: string) => {
    try {
      const models = await listOllamaModels(ep);
      setOllamaModels(models);
    } catch {
      setOllamaModels([]);
    }
  };

  const handleLoadOllamaModel = async () => {
    setOllamaLoading(true);
    setOllamaLoadError('');
    setOllamaLoadNotice('');
    try {
      const res = await loadOllamaModel(endpoint, model, contextSize);
      if (res.success) {
        setOllamaLoadNotice(res.message);
      } else {
        setOllamaLoadError(res.message || 'Failed to load model');
      }
    } catch (cause) {
      setOllamaLoadError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setOllamaLoading(false);
    }
  };

  const handleSaveToServer = async () => {
    setServerSaveLoading(true);
    setServerSaveError('');
    setServerSaveNotice('');
    try {
      const patch: Parameters<typeof updateAIConfig>[0] = {
        provider,
        endpoint,
        model,
        context_size: contextSize,
      };
      // Only send api_key if the user typed a new one.
      if (apiKey) {
        patch.api_key = apiKey;
      }
      const result = await updateAIConfig(patch);
      setServerSaveNotice('Saved to squirrel.yaml');
      onServerApiKeySaved(result.has_api_key);
      // Clear the in-memory key after successful server save.
      setApiKey('');
    } catch (cause) {
      setServerSaveError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setServerSaveLoading(false);
    }
  };

  useEffect(() => {
    if (!opened) return;
    setProvider(settings.provider);
    setEndpoint(settings.endpoint);
    setModel(settings.model);
    setApiKey(settings.apiKey);
    setContextSize(settings.contextSize || localSettings.contextSize);
    setServerSaveNotice('');
    setServerSaveError('');
    setLocalServerError('');
    void loadModels();
    if (settings.provider === 'ollama') {
      void fetchOllamaModels(settings.endpoint);
    }
    const interval = setInterval(() => {
      void loadModels();
    }, 1000);
    return () => clearInterval(interval);
  }, [opened]);

  const selected = availableModels.find(m => m.id === model);
  const local = provider === 'local';
  const live = runningLocalModel(endpoint, config);
  const changing = local && (live?.model !== model || live.contextSize !== contextSize);
  const busy = localServerLoading || serverSaveLoading || downloading;

  const saveForChat = async () => {
    const next = { provider, endpoint, model, apiKey, contextSize };
    if (!local) return onSave(next);
    if (!selected?.is_downloaded) return;
    setLocalServerLoading(true);
    setLocalServerError('');
    try {
      const url = new URL(endpoint);
      if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(url.hostname) || !url.port || url.pathname.replace(/\/$/, '') !== '/v1' || url.search || url.hash || url.username || url.password) {
        throw new Error('Use a loopback URL such as ' + localSettings.endpoint);
      }
      if (changing) {
        const res = await restartLocalServer(selected.filename, contextSize, Number(url.port));
        if (!res.success) throw new Error(res.message || 'Failed to load model');
      }
      const ready = runningLocalModel(endpoint, await refreshAI());
      if (ready?.model !== model || ready.contextSize !== contextSize) {
        throw new Error('Could not confirm the loaded model and context. Check the local server and retry.');
      }
      onSave(next);
    } catch (cause) {
      setLocalServerError(cause instanceof Error ? cause.message : String(cause));
      void refreshAI();
    } finally {
      setLocalServerLoading(false);
    }
  };

  const handleProviderChange = (val: string | null) => {
    const next = (val as AISettings['provider']) || 'local';
    setProvider(next);
    if (next !== provider) setApiKey('');
    if (next === 'local') {
      const local = config?.provider === 'local' ? agentSettings('', config) : localSettings;
      setEndpoint(local.endpoint);
      setModel(local.model);
      setContextSize(local.contextSize);
    } else if (next === 'ollama') {
      const ollamaEndpoint = 'http://localhost:11434/v1';
      setEndpoint(ollamaEndpoint);
      setModel('qwen2.5:3b');
      void fetchOllamaModels(ollamaEndpoint);
    } else if (next === 'openai') {
      setEndpoint('https://api.openai.com/v1');
      if (!model || !model.startsWith('gpt-')) {
        setModel('gpt-4o-mini');
      }
    }
  };

  const handleDownload = async (targetName = downloadInput) => {
    const query = targetName.trim();
    if (!query) return;
    setDownloading(true);
    setDownloadError('');
    setDownloadNotice('');
    try {
      const res = await downloadAIModel(query);
      if (res.success) {
        setDownloadNotice(res.message);
        setDownloadInput('');
        await loadModels();
        if (res.modelId) {
          setModel(res.modelId);
        }
      }
    } catch (cause) {
      setDownloadError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setDownloading(false);
    }
  };

  const localModels = [true, false].map(installed => ({
    group: installed ? 'Installed' : 'Available to download',
    items: availableModels.filter(m => m.is_downloaded === installed).map(m => ({ value: m.id, label: m.name })),
  })).filter(group => group.items.length);

  return (
    <Modal opened={opened} onClose={() => { if (!localServerLoading) onClose(); }} withCloseButton={!localServerLoading} title="Agent settings" size="md">
      <Stack gap="md">
        {downloadError && <Alert color="red" withCloseButton onClose={() => setDownloadError('')}>{downloadError}</Alert>}
        {downloadNotice && <Alert color="teal" withCloseButton onClose={() => setDownloadNotice('')}>{downloadNotice}</Alert>}

        <Select
          label="Provider" disabled={busy} allowDeselect={false}
          value={provider}
          data={[
            { value: 'local', label: 'Local · llama.cpp' },
            { value: 'ollama', label: 'Local Ollama (http://localhost:11434/v1)' },
            { value: 'openai', label: 'OpenAI API (https://api.openai.com/v1)' },
            { value: 'custom', label: 'Custom OpenAI-compatible API' },
          ]}
          onChange={handleProviderChange}
        />

        {provider === 'local' ? (
          <Select label="Model" disabled={busy} placeholder="Choose a local model" searchable allowDeselect={false}
            data={localModels} value={model}
            onChange={value => {
              if (value) setModel(value);
              setLocalServerError('');
            }}
          />
        ) : (
          <Autocomplete label="Model" value={model} onChange={setModel}
            data={provider === 'ollama' ? ollamaModels.map(m => m.name) : ['gpt-4o-mini', 'gpt-4o']} />
        )}
        <Select
          label="Context window" disabled={busy}
          value={String(contextSize)}
          data={[
            { value: '4096', label: '4,096 Tokens (4K)' },
            { value: '8192', label: '8,192 Tokens (8K)' },
            { value: '16384', label: '16,384 Tokens (16K)' },
            { value: '32768', label: '32,768 Tokens (32K default)' },
            { value: '65536', label: '65,536 Tokens (64K)' },
            { value: '131072', label: '131,072 Tokens (128K)' },
          ]}
          onChange={val => val && setContextSize(Number(val))}
        />

        {provider === 'local' && (
          <Stack gap="xs">
            {localServerError && <Alert color="red">{localServerError}</Alert>}
            {live && <Text size="xs" c="dimmed">Running · {live.model}{live.contextSize && ` · ${live.contextSize.toLocaleString()} tokens`}</Text>}
            {selected && !selected.is_downloaded && (
              <>
                <Button variant="light" loading={downloading || selected.is_downloading}
                  disabled={busy || config?.local_preparing} onClick={() => void handleDownload(model)}>
                  Download model
                </Button>
                {selected.is_downloading && <Progress aria-label="Model download" value={selected.download_percent} animated />}
              </>
            )}
            {changing && selected?.is_downloaded && <Text size="xs" c="dimmed">
              This changes the shared local server. Save to Config File to use it on startup.
            </Text>}
          </Stack>
        )}
        {provider === 'ollama' && (
          <Box>
            {ollamaLoadError && (
              <Alert color="red" mb="xs" withCloseButton onClose={() => setOllamaLoadError('')}>
                {ollamaLoadError}
              </Alert>
            )}
            {ollamaLoadNotice && (
              <Alert color="teal" mb="xs" withCloseButton onClose={() => setOllamaLoadNotice('')}>
                {ollamaLoadNotice}
              </Alert>
            )}
            <Group gap="xs">
              <Button
                size="xs"
                variant="light"
                color="teal"
                loading={ollamaLoading}
                onClick={handleLoadOllamaModel}
              >
                Load Model with Context
              </Button>
              <Button
                size="xs"
                variant="subtle"
                onClick={() => void fetchOllamaModels(endpoint)}
              >
                Refresh Models
              </Button>
            </Group>
            <Text size="xs" c="dimmed" mt={4}>
              Preloads <Text span ff="monospace">{model}</Text> in Ollama with {contextSize >= 1024 ? `${Math.round(contextSize / 1024)}K` : contextSize} token context window. Required when the model is already loaded with a smaller context.
            </Text>
          </Box>
        )}

        <details open={provider !== 'local'}>
          <summary style={{ cursor: 'pointer' }}>Connection and server defaults</summary>
          <Stack gap="sm" mt="sm">
            <TextInput
              label="API endpoint" disabled={busy}
              placeholder={localSettings.endpoint}
              value={endpoint}
              onChange={e => { setEndpoint(e.currentTarget.value); setApiKey(''); }}
            />

            {provider !== 'ollama' && (
              <PasswordInput
                label="API key"
                description={hasServerApiKey ? 'An API key is stored in squirrel.yaml. Enter a new value to replace it, or leave blank to keep the existing key.' : 'Kept in memory for this page only. Use "Save to Config File" below to persist in squirrel.yaml.'}
                placeholder={hasServerApiKey ? '(saved)' : 'sk-...'}
                value={apiKey}
                onChange={e => setApiKey(e.currentTarget.value)}
              />
            )}

            <Text size="xs" c="dimmed">Save these defaults for all users in squirrel.yaml. This also stores any API key you entered.</Text>
            {serverSaveError && <Alert color="red" mb="sm" withCloseButton onClose={() => setServerSaveError('')}>{serverSaveError}</Alert>}
            {serverSaveNotice && <Alert color="teal" mb="sm" withCloseButton onClose={() => setServerSaveNotice('')}>{serverSaveNotice}</Alert>}
            <Button
              size="sm"
              variant="default"
              loading={serverSaveLoading}
              disabled={busy || (local && changing)}
              onClick={() => void handleSaveToServer()}
            >
              Save to Config File
            </Button>
          </Stack>
        </details>

        {provider === 'local' && <details>
          <summary style={{ cursor: 'pointer' }}>Download a custom model</summary>
          <Group align="end" gap="xs">
            <TextInput
              label="Hugging Face repository or GGUF URL"
              value={downloadInput}
              onChange={e => setDownloadInput(e.currentTarget.value)}
              style={{ flex: 1 }}
            />
            <Button
              color="teal"
              loading={downloading}
              disabled={!downloadInput.trim() || busy}
              onClick={() => handleDownload()}
            >
              Download
            </Button>
          </Group>
        </details>}

        <Group justify="end">
          <Button variant="default" disabled={localServerLoading} onClick={onClose}>Cancel</Button>
          <Button color="teal" loading={localServerLoading}
            disabled={busy || !model.trim() || !endpoint.trim() || (local && (!selected?.is_downloaded || config?.local_preparing))}
            onClick={() => void saveForChat()}>
            {changing ? (live ? 'Switch model' : 'Start model') : 'Save for chat'}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
