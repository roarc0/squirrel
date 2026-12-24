import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { guideSource, parseGuide, searchGuide } from './guide.ts';

const markdown = readFileSync(new URL('../../../../docs/investing-guide.md', import.meta.url), 'utf8');
const topics = parseGuide(markdown);

test('the guide index and headings agree and published topic links stay stable', () => {
  const ids = topics.map(t => t.id);
  assert.equal(ids.length, [...markdown.matchAll(/^## /gm)].length);
  assert.deepEqual(ids, [...markdown.matchAll(/\]\(#([a-z0-9-]+)\)/g)].map(m => m[1]));
  assert.deepEqual(ids, ['goals-and-risk', 'cash-reserve', 'inflation', 'allocation', 'monthly-pac', 'overlap',
    'etfs', 'costs', 'currencies', 'bonds-and-btps', 'gain-and-cash-flows', 'return-measures', 'benchmarks', 'drawdown', 'backtests']);
  assert.equal(new Set(topics.map(t => t.group)).size, 5);
  for (const t of topics) {
    assert.ok(t.paragraphs.length >= 2);
    assert.doesNotMatch(t.excerpt, /https?:|\*\*|\]\(/);
    assert.ok(t.excerpt && Buffer.byteLength(t.title + '\n' + t.excerpt) <= 4096);
  }
});

test('local search finds terms inside examples, names and aliases without indexing URLs', () => {
  for (const [q, id] of [['  XiRr ', 'return-measures'], ['drift', 'allocation'], ['net gain', 'gain-and-cash-flows'],
    ['overlap', 'overlap'], ['3 percentage points', 'overlap'], ['TER', 'costs']])
    assert.equal(searchGuide(topics, q)[0]?.id, id, q);
  assert.deepEqual(searchGuide(topics, 'https:'), []);
});

test('all guide sources resolve explicitly and untrusted links are inert', () => {
  for (const t of topics) for (const [, link] of t.paragraphs.join(' ').matchAll(/\]\(([^)]+)\)/g))
    assert.ok(guideSource(link), link);
  assert.equal(guideSource('../README.md#overview'), 'https://github.com/roarc0/squirrel/blob/main/README.md#overview');
  for (const link of ['javascript:alert(1)', '//www.justetf.com', '../settings', 'http://www.justetf.com',
    'https://www.justetf.com.invalid', 'https://user@www.justetf.com', 'https://www.justetf.com:1234'])
    assert.equal(guideSource(link), undefined);
});
