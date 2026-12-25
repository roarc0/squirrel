import test from 'node:test';
import assert from 'node:assert/strict';
import type { Account, Holding } from '../../api';
import { freshness } from './freshness.ts';

test('coverage weights independent checks by value, preserving zero entries without mixing accounts or currencies', () => {
  const now = Date.parse('2026-03-31T12:00Z'), recent = '2026-03-01T12:00Z', old = '2026-03-01T11:59Z';
  const accounts = [
    {id:1,currency:'EUR',balance_minor:800,balance_confirmed_at:recent},
    {id:2,currency:'USD',balance_minor:200},
    {id:3,currency:'EUR',archived:true,balance_minor:100},
  ] as Account[];
  const holdings = [
    {id:1,account_id:1,value_minor:120,value_confirmed_at:old,invested_confirmed_at:recent},
    {id:2,account_id:1,value_minor:80,value_confirmed_at:'bad',invested_confirmed_at:'2030-01-01'},
    {id:3,account_id:1,value_minor:0},
    {id:4,account_id:2,value_minor:200},
    {id:5,account_id:3,value_minor:300},
  ] as Holding[];
  const portfolio = freshness(accounts,holdings,'EUR','portfolio',now);
  assert.deepEqual(portfolio.map(g=>g.share),[80,12,8]);
  assert.deepEqual(portfolio[2].holdingIds,[2,3]);
  assert.deepEqual(freshness(accounts,holdings,'EUR','invested',now).map(g=>g.share),[60,0,40]);
  assert.deepEqual(freshness(accounts,holdings,'EUR','value',now).map(g=>g.share),[0,60,40]);
  assert.equal(freshness(accounts,[holdings[2]],'EUR','invested',now)[2].share,undefined);
  assert.deepEqual(freshness(accounts,holdings,'USD','cash',now)[2].accountIds,[2]);
});
