import test from 'node:test';
import assert from 'node:assert/strict';
import { allocationLabels } from './dashboard.ts';

test('targets are independent from current weight, including unset, zero, and empty accounts', () => {
  assert.deepEqual(allocationLabels(250, 1000), { actual: '25.00%', target: 'Unset', drift: '—' });
  assert.deepEqual(allocationLabels(250, 1000, 0), { actual: '25.00%', target: '0.00%', drift: '+25.00 pp' });
  assert.deepEqual(allocationLabels(0, 1000, 1500), { actual: '0.00%', target: '15.00%', drift: '-15.00 pp' });
  assert.deepEqual(allocationLabels(0, 0, 1500), { actual: '—', target: '15.00%', drift: '—' });
  assert.deepEqual(allocationLabels(1, 3, 3333), { actual: '33.33%', target: '33.33%', drift: '0.00 pp' });
});
