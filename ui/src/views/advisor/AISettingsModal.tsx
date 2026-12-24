import { useState, useEffect } from 'react';
import {
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Divider,
  Group,
  Modal,
  Paper,
  PasswordInput,
  Progress,
  Select,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import type { AIModelInfo, OllamaModelInfo } from './api';
import {
  listAIModels,
  downloadAIModel,
  listOllamaModels,
  loadOllamaModel,
  restartLocalServer,
  getAIConfig,
  updateAIConfig,
} from './api';


export type AISettings = {
  provider: 'local' | 'ollama' | 'openai' | 'custom';
  endpoint: string;
  model: string;
  apiKey: string;
  contextSize: number;
};

export function AISettingsModal({
  opened,
  onClose,
  settings,
  hasServerApiKey,
  onSave,
  onServerApiKeySaved,
}: {
  opened: boolean;
  onClose: () => void;
  settings: AISettings;
  hasServerApiKey: boolean;
  onSave: (newSettings: AISettings) => void;
  onServerApiKeySaved: (hasKey: boolean) => void;
}) {
  const [provider, setProvider] = useState(settings.provider);
  const [endpoint, setEndpoint] = useState(settings.endpoint);
  const [model, setModel] = useState(settings.model);
  const [apiKey, setApiKey] = useState(settings.apiKey);
  const [contextSize, setContextSize] = useState(settings.contextSize || 16384);

  const [availableModels, setAvailableModels] = useState<AIModelInfo[]>([]);
  const [ollamaModels, setOllamaModels] = useState<OllamaModelInfo[]>([]);
  const [ollamaLoading, setOllamaLoading] = useState(false);
  const [ollamaLoadNotice, setOllamaLoadNotice] = useState('');
  const [ollamaLoadError, setOllamaLoadError] = useState('');
  const [localServerLoading, setLocalServerLoading] = useState(false);
  const [localServerNotice, setLocalServerNotice] = useState('');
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
    setContextSize(settings.contextSize || 16384);
    setServerSaveNotice('');
    setServerSaveError('');
    // Also refresh server config to get latest has_api_key state.
    getAIConfig().then(cfg => {
      onServerApiKeySaved(cfg.has_api_key);
    }).catch(() => { /* optional */ });
    void loadModels();
    if (settings.provider === 'ollama') {
      void fetchOllamaModels(settings.endpoint);
    }
    const interval = setInterval(() => {
      void loadModels();
    }, 1000);
    return () => clearInterval(interval);
  }, [opened, settings]);

  const handleRestartLocalServer = async () => {
    const found = availableModels.find(m => m.id === model);
    const filename = found?.filename ?? (model.endsWith('.gguf') ? model : model + '.gguf');
    setLocalServerLoading(true);
    setLocalServerError('');
    setLocalServerNotice('');
    try {
      const portNum = endpoint.match(/:(\d+)/)?.[1];
      const res = await restartLocalServer(filename, contextSize, portNum ? Number(portNum) : 8080);
      if (res.success) {
        setLocalServerNotice(res.message);
      } else {
        setLocalServerError(res.message || 'Failed to restart server');
      }
    } catch (cause) {
      setLocalServerError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setLocalServerLoading(false);
    }
  };

  const handleProviderChange = (val: string | null) => {
    const next = (val as AISettings['provider']) || 'local';
    setProvider(next);
    if (next === 'local') {
      setEndpoint('http://localhost:8080/v1');
    } else if (next === 'ollama') {
      const ollamaEndpoint = 'http://localhost:11434/v1';
      setEndpoint(ollamaEndpoint);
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

  const modelOptions = provider === 'ollama'
    ? [
        {
          group: ollamaModels.length > 0 ? 'Ollama Models (from running instance)' : 'Ollama Models',
          items: ollamaModels.length > 0
            ? ollamaModels.map(m => ({
                value: m.name,
                label: `${m.name} (${m.size_bytes > 0 ? `${(m.size_bytes / (1024 * 1024 * 1024)).toFixed(1)}GB` : 'local'})`,
              }))
            : [
                { value: 'llama3.2', label: 'llama3.2' },
                { value: 'qwen2.5:3b', label: 'qwen2.5:3b' },
                { value: 'deepseek-r1:7b', label: 'deepseek-r1:7b' },
              ],
        },
      ]
    : [
        {
          group: 'Downloaded Local GGUF Models (./data/models/)',
          items: availableModels
            .filter(m => m.is_downloaded)
            .map(m => ({
              value: m.id,
              label: `✓ ${m.name} (${m.size_bytes > 0 ? `${(m.size_bytes / (1024 * 1024 * 1024)).toFixed(1)}GB` : 'Saved'})`,
            })),
        },
        {
          group: 'Recommended Open-Weights Math & Reasoning Models',
          items: availableModels
            .filter(m => !m.is_downloaded)
            .map(m => ({
              value: m.id,
              label: m.is_downloading ? `⏳ [${m.download_percent}%] ${m.name}` : `⬇️ ${m.name}`,
            })),
        },
        {
          group: 'Standard Cloud Models',
          items: [
            { value: 'gpt-4o-mini', label: 'OpenAI gpt-4o-mini' },
            { value: 'gpt-4o', label: 'OpenAI gpt-4o' },
          ],
        },
      ].filter(g => g.items.length > 0);

  return (
    <Modal opened={opened} onClose={onClose} title="Portfolio Advisor & Model Settings" size="lg">
      <Stack gap="md">
        {downloadError && <Alert color="red" withCloseButton onClose={() => setDownloadError('')}>{downloadError}</Alert>}
        {downloadNotice && <Alert color="teal" withCloseButton onClose={() => setDownloadNotice('')}>{downloadNotice}</Alert>}

        <Paper withBorder p="md" radius="md">
          <Text fw={700} size="sm" mb={4}>Select Active AI Model & Server Context</Text>
          <Text size="xs" c="dimmed" mb="sm">
            Choose an enabled open-weights model or select a custom model downloaded into <Text span ff="monospace">./data/models/</Text>.
          </Text>

          <Stack gap="sm">
            <Select
              label="Active AI Model"
              placeholder="Pick or type model ID..."
              searchable
              data={modelOptions}
              value={model}
              onChange={val => {
                if (val) {
                  setModel(val);
                  const found = availableModels.find(m => m.id === val);
                  if (found && !found.is_downloaded && !found.is_downloading) {
                    void handleDownload(val);
                  }
                }
              }}
            />

            <Select
              label="Context Window Limit (Tokens)"
              description="Maximum context window allocated for prompt trajectory & portfolio context. Automatic trajectory pruning prevents overflow errors."
              value={String(contextSize)}
              data={[
                { value: '4096', label: '4,096 Tokens (4K)' },
                { value: '8192', label: '8,192 Tokens (8K)' },
                { value: '16384', label: '16,384 Tokens (16K - Recommended Default)' },
                { value: '32768', label: '32,768 Tokens (32K)' },
                { value: '65536', label: '65,536 Tokens (64K)' },
                { value: '131072', label: '131,072 Tokens (128K)' },
              ]}
              onChange={val => val && setContextSize(Number(val))}
            />

            <Select
              label="AI Provider & API Engine"
              value={provider}
              data={[
                { value: 'local', label: 'Local OpenAI Server (llama-server / Metal GPU @ http://localhost:8080/v1)' },
                { value: 'ollama', label: 'Local Ollama (http://localhost:11434/v1)' },
                { value: 'openai', label: 'OpenAI API (https://api.openai.com/v1)' },
                { value: 'custom', label: 'Custom OpenAI-Compatible API Endpoint' },
              ]}
              onChange={handleProviderChange}
            />

            <TextInput
              label="API Endpoint URL"
              placeholder="http://localhost:8080/v1"
              value={endpoint}
              onChange={e => setEndpoint(e.currentTarget.value)}
            />

            {provider !== 'ollama' && (
              <PasswordInput
                label="API Key (Optional for local servers)"
                description={hasServerApiKey ? 'An API key is stored in squirrel.yaml. Enter a new value to replace it, or leave blank to keep the existing key.' : 'Kept in memory for this page only. Use "Save to Config File" below to persist in squirrel.yaml.'}
                placeholder={hasServerApiKey ? '(saved)' : 'sk-...'}
                value={apiKey}
                onChange={e => setApiKey(e.currentTarget.value)}
              />
            )}

            {provider === 'local' && (
              <Box>
                {localServerError && (
                  <Alert color="red" mb="xs" withCloseButton onClose={() => setLocalServerError('')}>
                    {localServerError}
                  </Alert>
                )}
                {localServerNotice && (
                  <Alert color="teal" mb="xs" withCloseButton onClose={() => setLocalServerNotice('')}>
                    {localServerNotice}
                  </Alert>
                )}
                <Button
                  size="xs"
                  variant="light"
                  color="blue"
                  loading={localServerLoading}
                  onClick={handleRestartLocalServer}
                >
                  Reload Server with Model & Context
                </Button>
                <Text size="xs" c="dimmed" mt={4}>
                  Kills and restarts llama-server with <Text span ff="monospace">{availableModels.find(m => m.id === model)?.filename ?? model}</Text> and {contextSize >= 1024 ? `${Math.round(contextSize / 1024)}K` : contextSize} token context. Server will be unavailable for ~5–10 seconds.
                </Text>
              </Box>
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
          </Stack>
        </Paper>

        <Paper withBorder p="md" radius="md" style={{ backgroundColor: 'rgba(32, 201, 151, 0.04)' }}>
          <Text fw={700} size="sm" mb={4}>🧠 Recommended Reasoning & Financial Math Models</Text>
          <Text size="xs" c="dimmed" mb="md">
            Open-weights models with chain-of-thought verification for portfolio math, fee drag calculations, and zero hallucinations.
          </Text>

          <Stack gap="sm" mb="md">
            {availableModels.map(m => {
              const isSelected = model === m.id;
              return (
                <Card key={m.id} withBorder padding="xs" radius="sm">
                  <Group justify="space-between" align="start">
                    <Box style={{ flex: 1 }}>
                      <Group gap={6} align="center">
                        <Text fw={700} size="xs">{m.name}</Text>
                        {m.is_downloaded && <Badge color="teal" size="xs" variant="light">✓ Downloaded</Badge>}
                        {isSelected && <Badge color="blue" size="xs">Active Model</Badge>}
                      </Group>
                      <Text size="xs" c="dimmed" mt={2}>{m.description}</Text>
                      {m.is_downloaded && m.size_bytes > 0 && (
                        <Text size="xs" c="dimmed" ff="monospace" mt={2}>
                          📁 {m.filename} ({(m.size_bytes / (1024 * 1024 * 1024)).toFixed(1)} GB)
                        </Text>
                      )}
                    </Box>

                    <Box style={{ textAlign: 'right' }}>
                      {m.is_downloaded ? (
                        <Button
                          size="xs"
                          variant={isSelected ? 'filled' : 'outline'}
                          color={isSelected ? 'blue' : 'teal'}
                          onClick={() => setModel(m.id)}
                        >
                          {isSelected ? 'Active' : 'Use Model'}
                        </Button>
                      ) : m.is_downloading ? (
                        <Badge color="orange" size="sm" variant="filled">
                          Downloading {m.download_percent}%
                        </Badge>
                      ) : (
                        <Button
                          size="xs"
                          color="teal"
                          variant="light"
                          loading={downloading}
                          onClick={() => void handleDownload(m.id)}
                        >
                          📥 Download
                        </Button>
                      )}
                    </Box>
                  </Group>

                  {m.is_downloading && (
                    <Stack gap={4} mt="xs">
                      <Group justify="space-between" align="center">
                        <Text size="xs" fw={700} c="teal">Downloading model file into ./data/models/...</Text>
                        <Text size="xs" fw={700} c="teal">{m.download_percent}%</Text>
                      </Group>
                      <Progress value={m.download_percent} animated color="teal" size="sm" radius="xl" />
                    </Stack>
                  )}
                </Card>
              );
            })}
          </Stack>

          <Divider my="sm" label="Download Custom Model" labelPosition="center" />

          <Text size="xs" c="dimmed" mb="xs">
            Enter a Hugging Face repository (e.g. <Text span ff="monospace">Qwen/Qwen2.5-Math-7B-Instruct-GGUF</Text>) or direct GGUF URL:
          </Text>
          <Group align="end" gap="xs">
            <TextInput
              placeholder="e.g. Qwen/Qwen2.5-Math-7B-Instruct-GGUF"
              value={downloadInput}
              onChange={e => setDownloadInput(e.currentTarget.value)}
              style={{ flex: 1 }}
            />
            <Button
              color="teal"
              loading={downloading}
              disabled={!downloadInput.trim()}
              onClick={() => handleDownload()}
            >
              Download Custom
            </Button>
          </Group>
        </Paper>

        <Paper withBorder p="md" radius="md">
          <Text fw={700} size="sm" mb={4}>Persist to Config File (squirrel.yaml)</Text>
          <Text size="xs" c="dimmed" mb="sm">
            Save provider, endpoint, model, context size, and API key to the server config file so settings survive restarts.
            The API key is never returned to the browser — only whether one is stored.
          </Text>
          {serverSaveError && <Alert color="red" mb="sm" withCloseButton onClose={() => setServerSaveError('')}>{serverSaveError}</Alert>}
          {serverSaveNotice && <Alert color="teal" mb="sm" withCloseButton onClose={() => setServerSaveNotice('')}>{serverSaveNotice}</Alert>}
          <Button
            size="sm"
            color="violet"
            loading={serverSaveLoading}
            onClick={() => void handleSaveToServer()}
          >
            Save to Config File
          </Button>
        </Paper>

        <Group justify="end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            color="teal"
            onClick={() =>
              onSave({
                provider,
                endpoint,
                model,
                apiKey,
                contextSize,
              })
            }
          >
            Save AI Settings
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
