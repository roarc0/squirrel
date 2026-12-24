import { minor } from '../../../utils/format.ts';
import { labels } from '../performance/performance.ts';
import type { AccountDraft } from './review.ts';

type Difference = {
  label: string; currency: string; original: number; saved: number; draft: number;
  selectable: boolean; combined?: number; close?: string;
};

// Rebuild from fresh identities. A confirmation of an old amount is never permission to write it back.
export function recoverReview(previous: AccountDraft[], latest: AccountDraft[], choices: boolean[]) {
  const differences: Difference[] = [];
  let ready = true;
  const drafts: AccountDraft[] = previous.map(old => {
    const next = latest.find(d => d.account.id === old.account.id);
    const {name,currency} = old.account;
    if (!next || next.account.currency !== currency)
      throw new Error(name + ' is unavailable or changed currency. Keep this draft open while you check the account.');

    function choose(label:string, original:number, saved:number, draft:number, combined?:number, close?:string) {
      if (original === saved) return true;
      const selectable = (original !== draft || !!close) && saved !== draft;
      const choice = choices[differences.length];
      differences.push({label:name + ' · ' + label,currency,original,saved,draft,selectable,combined,close});
      if (selectable && choice === undefined) ready = false;
      return selectable && choice === true;
    }
    const keepCash = choose('Cash',old.account.balance_minor,next.account.balance_minor,minor(old.balance));
    const positions = old.positions.map(p => {
      const current = next.positions.find(row => row.instrumentId === p.instrumentId);
      const h = p.original;
      if (!h && !current) return p;
      const saved = current?.original;
      if (!h || !saved || saved.id !== h.id || saved.instrument_isin !== h.instrument_isin)
        throw new Error(name + ' · ' + p.name + ' was removed or replaced. Check the position before continuing.');
      const priceChanged = saved.value_minor !== h.value_minor;
      const basisChanged = saved.invested_minor !== h.invested_minor;
      if (p.action && (priceChanged || basisChanged || h.pac_bps !== saved.pac_bps || h.updated_at !== saved.updated_at))
        throw new Error('Undo the pending action on ' + p.name + ' and compare again before applying it to the changed position.');
      const close = p.activity?.find(row => row.kind === 'valuation')?.observedOn;
      const keepValue = choose(p.name + ' · Value',h.value_minor,saved.value_minor,minor(p.value),undefined,close);
      const keepBasis = choose(p.name + ' · Invested',h.invested_minor,saved.invested_minor,minor(p.invested));
      const activity = p.activity?.flatMap(row => {
        if (row.kind === 'valuation' && !keepValue && saved.value_minor !== minor(p.value)) return [];
        const c = row.correction;
        if (!c) return [row];
        const e = next.ledger?.find(e => e.id === c.id && e.isin === p.isin && e.kind === row.kind && e.observedOn === row.observedOn);
        if (e?.amountMinor === undefined) throw new Error('The saved movement is missing. Check the statement again.');
        const total = minor(row.amount), latestTotal = Number(e.amountMinor);
        const combined = c.choice === 'combine' ? latestTotal + total - Number(c.saved) : undefined;
        if (!choose([p.name,row.observedOn,labels[row.kind]].join(' · '),Number(c.saved),latestTotal,total,combined)) return [];
        return [{...row,amount:(combined ?? total)/100,correction:{...c,saved:e.amountMinor}}];
      });
      return {...p,original:saved,activity,
        value:keepValue ? p.value : saved.value_minor/100, invested:keepBasis ? p.invested : saved.invested_minor/100,
        returnEdit:priceChanged || basisChanged ? undefined : p.returnEdit,
        confirmed:false, confirmValue:!priceChanged && (p.confirmed || p.confirmValue),
        confirmInvested:!basisChanged && (p.confirmed || p.confirmInvested)};
    });
    positions.push(...next.positions.filter(p => !old.positions.some(o => o.instrumentId === p.instrumentId)));
    return {...next,positions,statementTotal:old.statementTotal,
      balance:keepCash ? old.balance : next.balance, confirmed:keepCash && old.confirmed};
  });
  drafts.push(...latest.filter(d => !previous.some(o => o.account.id === d.account.id)));
  return {drafts,differences,ready};
}
