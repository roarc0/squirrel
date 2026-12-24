import type { Account, Holding } from '../../api';

// Round the running total in ID order so a fully allocated account spends exactly its budget.
export function monthlyAllocations(holdings: Pick<Holding, 'id' | 'account_id' | 'pac_bps'>[], accounts: Map<number, Pick<Account, 'pac_amount_minor'>>) {
  const shares = new Map<number, number>();
  const amounts = new Map<number, number>();
  for (const { id, account_id, pac_bps } of [...holdings].sort((a, b) => a.id - b.id)) {
    const budget = accounts.get(account_id)?.pac_amount_minor ?? 0;
    const before = shares.get(account_id) ?? 0;
    const after = before + (pac_bps ?? 0);
    amounts.set(id, Math.round(budget * after / 10000) - Math.round(budget * before / 10000));
    shares.set(account_id, after);
  }
  return amounts;
}

export function contributionCosts(items: { itemMonthlyMinor: number; terBps: number }[]) {
  const allocated = items.reduce((sum, item) => sum + item.itemMonthlyMinor, 0);
  const fees = items.reduce((sum, item) => sum + item.itemMonthlyMinor * item.terBps, 0);
  return { allocated, weightedTER: allocated ? fees / allocated : 0, annualFees: Math.round(fees * 12 / 10000) };
}

/**
 * Calculates the unallocated PAC share in basis points (0-10000) for a given account.
 * If currentHoldingId is provided, that holding's current allocation is excluded so
 * that editing a holding allows reallocating up to its current share plus any leftover unallocated budget.
 */
export function availablePacBps(
  accountId: number,
  holdings: Holding[],
  currentHoldingId?: number
): number {
  const accountHoldings = holdings.filter(
    h => h.account_id === accountId && (!currentHoldingId || h.id !== currentHoldingId)
  );
  const usedBps = accountHoldings.reduce((sum, h) => sum + (h.pac_bps ?? 0), 0);
  return Math.max(0, 10000 - usedBps);
}

/**
 * Calculates the unallocated PAC share as a percentage (0-100) for a given account.
 */
export function availablePacPercent(
  accountId: number,
  holdings: Holding[],
  currentHoldingId?: number
): number {
  return availablePacBps(accountId, holdings, currentHoldingId) / 100;
}

// Always use every position in the account. Search and class filters affect rows only.
export function accountPlan(account: Pick<Account, 'id' | 'pac_amount_minor'>, holdings: Pick<Holding, 'id' | 'account_id' | 'pac_bps' | 'pac_frequency' | 'ter_bps'>[]) {
  const budget = account.pac_amount_minor ?? 0;
  const share = holdings.reduce((sum, h) => sum + (h.pac_bps ?? 0), 0);
  const monthly = holdings.filter(h => !h.pac_bps || !h.pac_frequency || h.pac_frequency === 'monthly');
  const amounts = monthlyAllocations(monthly, new Map([[account.id, account]]));
  const costs = contributionCosts(monthly.map(h => ({ itemMonthlyMinor: amounts.get(h.id) ?? 0, terBps: h.ter_bps ?? 0 })));
  const remaining = monthly.length === holdings.length ? budget - costs.allocated : undefined;
  return { ...costs, amounts, budget, share, remaining };
}
