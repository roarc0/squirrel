import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRoute } from './routes.ts';

test('legacy links, saved tabs and direct navigation share a destination', () => {
  for (const [tab, section, subtab] of [
    ['drafts', 'sandbox'], ['geo', 'investments', 'analysis'], ['radar', 'investments', 'analysis'],
    ['diagnostics', 'overview', 'diagnostics'], ['holdings', 'investments'], ['pac', 'investments'],
    ['rates', 'market'], ['advisor', 'agent'], ['consultant', 'agent'], ['agent', 'agent'],
  ]) {
    for (const route of [parseRoute('/' + tab), parseRoute('/', '?tab=' + tab), parseRoute(tab)]) {
      assert.equal(route.section, section);
      assert.equal(route.subtab, subtab);
    }
  }
  assert.equal(parseRoute('/', '?similarity=1').section, 'instruments');
  for (const tab of ['pac', 'holdings', 'radar', 'analysis', 'sandbox', 'backtest']) {
    const section = ['backtest', 'sandbox'].includes(tab) ? tab : 'investments';
    const expected = ['radar', 'analysis'].includes(tab) ? { section, subtab: 'analysis' } : { section };
    assert.deepEqual(parseRoute('/investments/' + tab, '?tab=advisor'), expected);
    assert.deepEqual(parseRoute('/', '?tab=investments&subtab=' + tab), expected);
    assert.equal(parseRoute('/' + section).section, section);
  }
  for (const tab of ['performance', 'targets']) {
    assert.deepEqual(parseRoute('/investments/' + tab), { section: 'investments', subtab: tab });
  }
  assert.equal(parseRoute('/instruments/IE00BK5BQT80').subtab, 'IE00BK5BQT80');
});
