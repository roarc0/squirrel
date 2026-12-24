import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRoute } from './routes.ts';

test('legacy links, saved tabs and direct navigation share a destination', () => {
  for (const [tab, section, subtab] of [
    ['drafts', 'investments', 'sandbox'], ['geo', 'investments', 'radar'],
    ['diagnostics', 'overview', 'diagnostics'], ['holdings', 'investments', 'holdings'],
    ['rates', 'market'], ['advisor', 'consultant'],
  ]) {
    for (const route of [parseRoute('/' + tab), parseRoute('/', '?tab=' + tab), parseRoute(tab)]) {
      assert.equal(route.section, section);
      assert.equal(route.subtab, subtab);
    }
  }
  assert.equal(parseRoute('/', '?similarity=1').section, 'instruments');
  assert.equal(parseRoute('/investments/pac', '?tab=advisor').subtab, 'pac');
  assert.equal(parseRoute('/instruments/IE00BK5BQT80').subtab, 'IE00BK5BQT80');
});
