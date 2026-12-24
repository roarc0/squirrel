import test from 'node:test';
import assert from 'node:assert/strict';
import { agentSettings, agentStatus } from './agentSettings.ts';

const cfg = {
  provider: 'local', endpoint: 'http://127.0.0.1:7342/v1', model: 'test-model', context_size: 8192,
  has_api_key: false, local_ready: true, local_endpoint: 'http://127.0.0.1:7342/v1', local_model: 'test-model',
};

test('fresh and legacy local sessions use YAML settings, preserving custom choices', () => {
  for (const raw of ['', JSON.stringify({ provider: 'local', endpoint: 'http://localhost:8080/v1', model: 'deepseek-r1-distill-qwen-7b' })]) {
    assert.deepEqual(agentSettings(raw, cfg), {
      provider: 'local', endpoint: cfg.endpoint, model: cfg.model, contextSize: 8192, apiKey: '',
    });
  }
  const custom = {provider: 'custom', endpoint: 'https://example.invalid/v1', model: 'custom', contextSize: 4096};
  assert.deepEqual(agentSettings(JSON.stringify(custom), cfg), {...custom, apiKey: ''});
});

test('only a ready local model on the expected endpoint can show green', () => {
  assert.equal(agentStatus('', cfg).color, 'green');
  for (const patch of [{local_preparing:true}, {local_ready:false}, {local_model:''}, {local_endpoint:'http://localhost:9090/v1'}, {provider:'custom'}]) {
    assert.notEqual(agentStatus('', {...cfg, ...patch}).color, 'green');
  }
  assert.equal(agentStatus('', {...cfg, local_model:'other'}).label, 'Local agent ready · other');
});

test('offline is red only when the local agent is selected', () => {
  const offline = { ...cfg, local_ready: false, local_model: undefined, local_endpoint: undefined };
  assert.equal(agentStatus('', offline).color, 'red');
  assert.equal(agentStatus('', { ...offline, local_preparing: true }).color, 'orange');
  assert.equal(agentStatus('', { ...offline, provider: 'custom' }).color, 'gray');
  assert.equal(agentStatus('').color, 'gray');
});

test('chat follows the verified local model and context on the same endpoint', () => {
  const saved = JSON.stringify({provider:'local', model:'old', endpoint:'http://localhost:7342/v1/', contextSize:4096});
  const live = {...cfg, local_context_size:32768};
  assert.equal(agentSettings(saved,live).model, live.local_model);
  assert.equal(agentSettings(saved,live).contextSize, 32768);
  assert.equal(agentStatus(saved,live).color,'green');
  assert.equal(agentSettings(saved,{...live,local_ready:false}).model,'old');
  assert.equal(agentSettings(saved,{...live,local_endpoint:'http://127.0.0.1:9000/v1'}).model,'old');
});
