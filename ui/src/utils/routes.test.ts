import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRoute } from './routes.ts';

test('legacy links, saved tabs and direct navigation share a destination', () => {
  for (const [tab, section, subtab] of [
    ['drafts', 'sandbox'], ['geo', 'radar'],
    ['diagnostics', 'overview', 'diagnostics'], ['holdings', 'investments'], ['pac', 'investments'],
    ['rates', 'market'], ['advisor', 'consultant'],
  ]) {
    for (const route of [parseRoute('/' + tab), parseRoute('/', '?tab=' + tab), parseRoute(tab)]) {
      assert.equal(route.section, section);
      assert.equal(route.subtab, subtab);
    }
  }
  assert.equal(parseRoute('/', '?similarity=1').section, 'instruments');
  for (const tab of ['pac', 'holdings', 'radar', 'sandbox', 'backtest']) {
    const section = ['pac', 'holdings'].includes(tab) ? 'investments' : tab;
    assert.deepEqual(parseRoute('/investments/' + tab, '?tab=advisor'), { section });
    assert.deepEqual(parseRoute('/', '?tab=investments&subtab=' + tab), { section });
    assert.equal(parseRoute('/' + section).section, section);
  }
  assert.equal(parseRoute('/instruments/IE00BK5BQT80').subtab, 'IE00BK5BQT80');
});
