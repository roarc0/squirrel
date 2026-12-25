import type { AccountDraft } from './review';
import type { InputRow } from './statement';

export type TypedDraft = {
  accountId:number; inputs:Record<string,InputRow>; expected:string; withGain:boolean; record:boolean; closeDate:string;
};
export type ReviewDraft = {
  drafts:AccountDraft[]; saveSnapshot:boolean; observedOn:string; typed?:TypedDraft;
};
const key = (user:string) => 'squirrel.review.v1.'+user;

export function readDraft(user:string): ReviewDraft | undefined {
  try {
    const json = sessionStorage.getItem(key(user));
    if (!json) return;
    const data = JSON.parse(json,(_,v) => v && typeof v === 'object' && typeof v.int64 === 'string' ? BigInt(v.int64) : v);
    if (Array.isArray(data?.drafts)) return data;
  } catch { return; }
}

export function storeDraft(user:string, draft?:ReviewDraft) {
  try {
    if (!draft) sessionStorage.removeItem(key(user));
    else sessionStorage.setItem(key(user), JSON.stringify(draft,(field,v) => {
      if (field === 'notes' || field === 'ledgerError' || field === 'loading') return undefined;
      if (field === 'ledger' && v) return []; // Reload the ledger before resuming.
      return typeof v === 'bigint' ? {int64:String(v)} : v;
    }));
    return true;
  } catch { return false; }
}
