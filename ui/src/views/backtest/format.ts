import { getHideBalancesState, money } from '../../utils/format';

export const colors = ['#6097ff', '#b798fb', '#f17eae', '#50c8df', '#6cbf8e', '#e6af59'];
export { fractionPercent as pct, ratio } from '../../utils/format';
const wholeEuros = new Intl.NumberFormat(undefined, {
  style: 'currency',
  currency: 'EUR',
  maximumFractionDigits: 0,
});
export const eur = (value: number) => (getHideBalancesState() ? '••••••' : wholeEuros.format(value));
export function budgetEUR(value: number) {
  const cents = Math.round(value * 100);
  return cents % 100 ? money(cents, 'EUR') : eur(cents / 100);
}
