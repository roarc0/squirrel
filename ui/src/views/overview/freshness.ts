import type { Account, Holding } from '../../api';
import { confirmationTime } from '../../utils/format.ts';

export const scopes = {portfolio:'Portfolio', cash:'Cash', value:'Market value', invested:'Cost basis'};
export type Scope = keyof typeof scopes;

export function freshness(accounts: Account[], holdings: Holding[], currency:string, scope:Scope, now = Date.now()) {
  const groups = [
    {label:'Last 30 days',color:'green'},
    {label:'Over 30 days',color:'orange'},
    {label:'Unchecked',color:'red'},
  ].map(item => ({...item, amount:0, accountIds:[] as number[], holdingIds:[] as number[]}));
  const bucket = (date?:string) => {
    const time = confirmationTime(date,now);
    return groups[!Number.isFinite(time) ? 2 : now - time > 30 * 86400000 ? 1 : 0];
  };
  const active = new Set<number>();
  for (const account of accounts) {
    if (account.archived || account.currency !== currency) continue;
    active.add(account.id);
    if (scope === 'portfolio' || scope === 'cash') {
      const group = bucket(account.balance_confirmed_at);
      group.amount += account.balance_minor;
      group.accountIds.push(account.id);
    }
  }
  if (scope !== 'cash') for (const h of holdings) {
    if (!active.has(h.account_id)) continue;
    const group = bucket(scope === 'invested' ? h.invested_confirmed_at : h.value_confirmed_at);
    // Weight both checks by market value so missing cost basis still counts.
    group.amount += h.value_minor;
    group.holdingIds.push(h.id);
  }
  const total = groups.reduce((sum,g) => sum + g.amount,0);
  return groups.map(g => ({...g, count:g.accountIds.length + g.holdingIds.length,
    share:total ? 100 * g.amount / total : undefined}));
}
