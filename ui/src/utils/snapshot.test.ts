import test from 'node:test';
import assert from 'node:assert/strict';
import { investedBasis, shownReturn } from './snapshot.ts';

test('a rounded return, a price change or a total loss cannot reset cost basis', () => {
  for (const value_minor of [0, 12345678]) {
    const h = { invested_minor: 9876543, value_minor };
    assert.equal(investedBasis(h, value_minor, shownReturn(h)), h.invested_minor);
    assert.equal(investedBasis(h, value_minor + 1, shownReturn(h)), h.invested_minor);
    assert.equal(investedBasis(h, 150, 50), 100);
  }
});

test('changing value previews the new return and keeps the original basis to the cent', () => {
  const h = { invested_minor: 9876543, value_minor: 12345678 };
  assert.equal(shownReturn(h, 19753086), 100);
  assert.equal(investedBasis(h, 17777333, shownReturn(h, 17777333)), h.invested_minor);
  assert.equal(investedBasis(h, 0, 25), h.invested_minor);
  const empty = { invested_minor: 0, value_minor: 0 };
  assert.equal(shownReturn(empty), '');
  assert.equal(investedBasis(empty, 10000, 0), 10000);
});
