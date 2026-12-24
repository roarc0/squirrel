import test from 'node:test';
import assert from 'node:assert/strict';
import type { Account, Holding, Instrument } from '../../../api';
import { focusReview, reviewPortfolio, reviewUpdates, startReview } from './review.ts';
import { statementTable, statementRows } from './statementTable.ts';
import { previewStatement, readMoney, reconcile } from './statement.ts';

const first = 'IE00BK5BQT80', second = 'IE00B4L5Y983';
function parseStatement(text: string, movements: boolean) {
  const table = statementTable(text, movements);
  return statementRows(table, table.columns, 'EUR');
}

function account() {
  const [draft] = startReview([{id:7, name:'Demo', currency:'EUR', balance_minor:6000} as Account],
    [first, second].map((instrument_isin, i) => ({ id:i+1, instrument_id:10+i, account_id:7, instrument_isin,
      instrument_name:'Fund ' + (i+1), value_minor:i ? 0 : 10000, invested_minor:i ? 0 : 11000, tax_bps:2600 } as Holding)));
  return draft;
}

test('reads statement amounts in cents and refuses ambiguous decimals or other currencies', () => {
  for (const raw of ['€ 1.234,56','1,234.56 EUR','1 234,56','1234.56','1234,56','1\u202f234.56']) {
    assert.equal(readMoney(raw, 'EUR'), 123456, raw);
  }
  assert.equal(readMoney('-0,01','EUR'), -1);
  for (const raw of ['', '1,200','1.200','1.0025','$5','1 1','15 USD','1e3','1.2.3','1,23,45','10000000000.01']) {
    assert.equal(readMoney(raw,'EUR'),undefined,raw);
  }
});

test('pasting changes only matched positions, a signed loss derives the basis, and zero stays visible', () => {
  const original = account();
  const inputs = parseStatement('ISIN\tValue\tGain\n'+first+'\t200,15\t-10,02\n'+second+'\t0\t', false);
  const {draft} = previewStatement(original,inputs);
  assert.equal(original.positions[0].value, 100);
  const review = reviewPortfolio([draft!]);
  const updates = reviewUpdates(review);
  assert.equal(updates.holdingUpdates[0].investedMinor,21017n);
  assert.equal(updates.holdingUpdates[1].confirmValue,true);
  assert.equal(updates.holdingUpdates[1].investedMinor,undefined);
  assert.equal(updates.holdingUpdates[1].confirmInvested,false);
  assert.equal(focusReview(review.groups,'pending').groups[0].positions.length,2);
  assert.deepEqual([updates.accountUpdates,updates.actions,updates.activity],[[],[],[]]);
});

test('an optional total excludes cash and flags an extra zero without fixing it automatically', () => {
  const source = account();
  const {draft} = previewStatement(source,parseStatement(first+';2.000,00\nCash;0',false));
  assert.deepEqual(reconcile(draft!,'200'),{total:200000,difference:180000,suspects:['Fund 1']});
  assert.equal(draft!.positions[0].value,2000);
  assert.equal(draft!.balance,0);
  assert.equal(reconcile(draft!,'2000')!.difference,0);
  assert.equal(reconcile(draft!,'-2')!.difference,undefined);
});

test('unmatched, negative, malformed and repeated rows block the batch without changing pending edits', () => {
  const source = account();
  for (const line of ['missing;12',second+';-15',second+';20;22',first+';23',second+';1,100']) {
    assert.equal(previewStatement(source,parseStatement(first+';200\n'+line,false)).draft,undefined);
  }
  source.positions[0].value = 1200;
  assert.equal(previewStatement(source,[{key:first,value:'900'}]).draft,undefined);
  assert.equal(source.positions[0].value,1200);
  assert.equal(previewStatement(account(),[{key:first,value:'20',gain:'21'}]).draft,undefined);
});

test('daily movements skip identical saved totals, block conflicts and stay distinct from manual values', () => {
  const source = account();
  const date = '2024-01-31';
  source.ledger = [{isin:first, observedOn:date, kind:'contribution', amountMinor:1000n}];
  const buy = first+','+date+',buy,10';
  const rows = parseStatement('isin,date,type,amount\n'+buy+'\n'+first+','+date+',dividend,2.50',true);
  const {draft,count} = previewStatement(source,rows);
  assert.equal(count,1);
  const updates = reviewUpdates(reviewPortfolio([draft!]));
  assert.equal(updates.activity.length,1);
  assert.equal(updates.activity[0].entry.kind,'dividend');
  assert.equal(updates.activity[0].entry.amountMinor,250n);
  assert.deepEqual(updates.holdingUpdates,[]);
  for (const text of [buy, buy+'0', buy+'\n'+buy, first+','+date+',unknown,10',first+',2024-02-31,fee,10']) {
    assert.equal(previewStatement(source,parseStatement(text,true)).draft,undefined);
  }
  const closing = previewStatement(source,[{key:second,value:'0'}],date);
  assert.equal(reviewUpdates(reviewPortfolio([closing.draft!])).activity[0].entry.amountMinor,0n);
  assert.equal(source.positions[1].activity,undefined);
});

test('the total includes untouched holdings, excludes cash and survives changes to the draft', () => {
  const source = account();
  const {draft} = previewStatement(source,[{key:second,value:'75'}]);
  draft!.statementTotal = 17500;
  draft!.balance = 1500;
  assert.deepEqual(reviewUpdates(reviewPortfolio([draft!])).statementTotals,
    [{accountId:7n,currency:'EUR',investmentsMinor:17500n}]);
  draft!.positions[1].value = 74.99;
  assert.throws(() => reviewUpdates(reviewPortfolio([draft!])));
  draft!.positions[1].value = 0;
  const pending = focusReview(reviewPortfolio([draft!]).groups,'pending');
  assert.equal(pending.groups[0].mismatch,true);
});

test('conflicts stay pending until reviewed and a correction counts only once in the return', () => {
  const source = account();
  const date = '2024-01-15';
  source.ledger = [
    {id: 20n, isin:first, observedOn:'2024-01-01', kind:'valuation', amountMinor:7500n},
    {id: 21n, isin:first, observedOn:date, kind:'contribution', amountMinor:1000n},
  ];
  source.positions[0].activity = [{kind:'valuation',observedOn:'2024-01-31',amount:''}];
  const inputs = parseStatement(first+';'+date+';buy;6,25\n'+first+';'+date+';dividend;1',true);
  const preview = previewStatement(source, inputs);
  assert.equal(preview.draft,undefined);
  const {key, saved} = preview.rows[0].conflict!;
  assert.equal(saved,1000);
  for (const [choice,total] of [['keep',1000],['replace',625],['combine',1625]] as const) {
    const {draft,count} = previewStatement(source, inputs, undefined, {[key]:choice});
    assert.equal(count,choice === 'keep' ? 1 : 2);
    const review = reviewPortfolio([draft!]);
    const changes = reviewUpdates(review);
    const movement = changes.activity.find(a => a.entry.kind === 'contribution');
    if (choice === 'keep') assert.equal(movement,undefined);
    else {
      assert.equal(movement?.entry.id,21n);
      assert.equal(movement?.expectedAmountMinor,1000n);
      assert.equal(movement?.entry.amountMinor,BigInt(total));
    }
    assert.equal(review.groups[0].positions[0].activity?.period?.gain,2600-total);
    assert.deepEqual([changes.accountUpdates,changes.holdingUpdates],[[],[]]);
    assert.equal(source.ledger[1].amountMinor,1000n);
    assert.equal(source.positions[0].activity?.length,1);
  }
  const combine = {[key]:'combine' as const};
  for (const value of ['0','5','10000000000'])
    assert.equal(previewStatement(source,[{...inputs[0],value}],undefined,combine).draft,undefined);
  assert.equal(previewStatement(source,[inputs[0],inputs[0]],undefined,combine).draft,undefined);
  const combined = previewStatement(source,inputs,undefined,combine).draft!;
  combined.ledger = source.ledger.map(e => ({...e,amountMinor:99n}));
  assert.throws(() => reviewUpdates(reviewPortfolio([combined])));
  assert.equal(previewStatement(source,[{key:first,value:'300'}],'2024-01-01',combine).draft,undefined);
});

test('ordered headers map Italian statements and quoted separators without guessing a cost basis', () => {
  const csv = '\uFEFFNome,Valuta,ISIN,Controvalore,Costo\r\n"North, ""One""",EUR,'+first+',"1.250,50",450';
  const parsed = parseStatement(csv,false);
  const review = previewStatement(account(),parsed);
  assert.equal(review.rows[0].change,1150.5);
  assert.equal(review.draft!.positions[0].value,1250.5);
  assert.equal(review.draft!.positions[0].invested,110);
  assert.deepEqual(review.missing.map(p => p.isin), [second]);
  const updates = reviewUpdates(reviewPortfolio([review.draft!]));
  assert.equal(updates.holdingUpdates.length,1);
  assert.equal(updates.holdingUpdates[0].investedMinor,undefined);
  assert.equal(updates.holdingUpdates[0].confirmInvested,false);
  const activity = parseStatement('Tipo;Extra;Importo;ISIN;Data\nDividendo;"A;B";2,25;'+first+';2026-03-01',true);
  assert.equal(activity[0].kind,'dividend');
  assert.equal(activity[0].value,'2,25');
  assert.equal(activity[0].date,'2026-03-01');
});

test('missing, reused and invalid column choices, currency mismatches and malformed input block the batch', () => {
  const table = statementTable('ISIN;Value;Value;Currency\n'+first+';20;25;EUR',false);
  assert.equal(table.columns.value,undefined);
  for (const value of [undefined,0,-1,1.5,4]) {
    assert.ok(statementRows(table,{...table.columns,value},'EUR')[0].error);
  }
  assert.equal(statementRows(table,{...table.columns,value:2},'EUR')[0].value,'25');
  assert.ok(statementRows(table,{key:0,value:1},'EUR')[0].error);
  for (const text of [
    'ISIN;Value;Currency\n'+first+';80;USD',
    'ISIN;Value;Currency\n'+first+';80;',
    'ISIN;Value;Name\n'+first+';3;"unfinished',
    'ISIN;Value;Name\n'+first+';4;"bad"extra',
    'ISIN;Value;Name\n'+first+';4',
    'ISIN,Value\n'+first+',30,15',
    'ISIN;Value\n'+(first+';20\n').repeat(501),
    'X'.repeat(100001),
  ]) assert.ok(parseStatement(text,false)[0].error,text.slice(0,40));
});

test('new positions need a catalog match, explicit inclusion and basis, with no change to the original draft', () => {
  const original = account();
  const key = 'IE00B3RBWM25';
  const catalog = {instruments:[{id:20, name:'Pine', isin:key} as Instrument],
    defaultTaxBps:2600, additions:new Map<string,string>()};
  const run = (values: string) => previewStatement(original,parseStatement(values,false),undefined,{},catalog);
  assert.equal(run(key+';75').draft,undefined);
  catalog.additions.set(key,'');
  assert.equal(run(key+';75').draft,undefined);
  assert.equal(run('ISIN;Value;Gain\n'+key+';75;-5').draft!.positions.at(-1)?.invested,80);
  catalog.additions.set(key,'0');
  assert.equal(run(key+';75\n'+key+';0').draft,undefined);
  const updates = reviewUpdates(reviewPortfolio([run(key+';75').draft!]));
  assert.deepEqual(updates.additions,[{accountId:7n,instrumentId:20n,currency:'EUR',valueMinor:7500n,investedMinor:0n,taxBps:2600n}]);
  assert.equal(original.positions.length,2);
  assert.equal(updates.holdingUpdates.length,0);
});
