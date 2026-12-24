import { percent } from '../../utils/format.ts';

// Compare to the weight inside the whole account, before row filters. A PAC share
// and the weight across all accounts in this currency have different denominators.
export function allocationLabels(value: number, total: number, target?: number) {
  const actual = total ? Math.round(value * 10000 / total) : undefined;
  const drift = actual === undefined || target === undefined ? undefined : actual - target;
  return {
    actual: percent(actual),
    target: target === undefined ? 'Unset' : percent(target),
    drift: drift === undefined ? '—' : `${drift > 0 ? '+' : ''}${(drift / 100).toFixed(2)} pp`,
  };
}
