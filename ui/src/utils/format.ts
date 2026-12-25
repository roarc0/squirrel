import type { Account, Holding, InstrumentType } from '../api';

type Numeric = string | number;

export const n = (value: Numeric | undefined) => (value === '' || value === undefined ? 0 : Number(value));
export const minor = (value: Numeric | undefined) => Math.round(n(value) * 100);
export const bps = (value: Numeric | undefined) => Math.round(n(value) * 100);

export const localDateISO = (date = new Date()) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export const percent = (value: number | undefined) =>
  value === undefined || !Number.isFinite(value) ? '—' : `${(value / 100).toFixed(2)}%`;

export const fractionPercent = (value?: number) =>
  value === undefined || !Number.isFinite(value)
    ? '—'
    : `${(Math.abs(value) < 0.00005 ? 0 : value * 100).toFixed(2)}%`;
export const ratio = (value?: number) =>
  value === undefined || !Number.isFinite(value) ? '—' : value.toFixed(2);

let hideBalancesGlobal = typeof localStorage !== 'undefined' && localStorage.getItem('squirrel.hideBalances') === 'true';

export const setHideBalancesState = (hidden: boolean) => {
  hideBalancesGlobal = hidden;
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem('squirrel.hideBalances', String(hidden));
  }
};

export const getHideBalancesState = (): boolean => hideBalancesGlobal;

export const currencySymbol = (currency: string = 'EUR'): string => {
  const curr = currency || 'EUR';
  try {
    const parts = new Intl.NumberFormat(undefined, { style: 'currency', currency: curr, currencyDisplay: 'narrowSymbol' }).formatToParts(0);
    const sym = parts.find(p => p.type === 'currency')?.value;
    return sym ?? curr;
  } catch {
    return curr;
  }
};

const formatters = new Map<string, Intl.NumberFormat>();

function formatMoney(value: number | undefined, currency: string, compact: boolean) {
  if (value === undefined || !Number.isFinite(value)) return '—';
  if (hideBalancesGlobal) return '••••••';
  const curr = currency || 'EUR';
  const key = curr + (compact ? ':compact' : ':standard');
  const units = value === 0 ? 0 : value / 100;
  let formatter = formatters.get(key);
  if (!formatter) {
    const options: Intl.NumberFormatOptions = compact
      ? { notation: 'compact', maximumFractionDigits: 1 }
      : { maximumFractionDigits: 2 };
    try {
      formatter = new Intl.NumberFormat(undefined, { style: 'currency', currency: curr, ...options });
      formatters.set(key, formatter);
    } catch {
      return `${curr} ${units.toLocaleString(undefined, compact ? options : { ...options, minimumFractionDigits: 2 })}`;
    }
  }
  return formatter.format(units);
}

export const money = (value: number | undefined, currency: string) => formatMoney(value, currency, false);
export const compactMoney = (value: number, currency: string) => formatMoney(value, currency, true);

export const signedMoney = (value: number | undefined, currency: string) =>
  (!hideBalancesGlobal && value !== undefined && Number.isFinite(value) && value > 0 ? '+' : '') + money(value, currency);

export function signedPercent(points: number | undefined, digits = 2) {
  if (points === undefined || !Number.isFinite(points)) return '—';
  const text = points.toFixed(digits);
  return Number(text) === 0 ? (0).toFixed(digits) + '%' : (points > 0 ? '+' : '') + text + '%';
}

export function fundSize(m: number) { return m >= 1000 ? `€${(m / 1000).toFixed(1)}b` : `€${m}m`; }

export const changeColor = (value: number) => value > 0 ? 'var(--gain)' : value < 0 ? 'var(--loss)' : 'dimmed';

export const missingCostBasis = (value: number, invested: number) => value > 0 && invested === 0;

export const investedMoney = (invested: number, current: number, currency: string) =>
  invested > 0 || current === 0 ? money(invested, currency) : '—';

export const instrumentLabels: Record<InstrumentType, string> = {
  etf: 'ETF',
  etp: 'ETP',
  etc: 'ETC',
  etn: 'ETN',
  fund: 'Fund',
  stock: 'Stock',
  bond: 'Bond',
  crypto: 'Crypto',
  commodity: 'Commodity',
  real_estate: 'Real estate',
  other: 'Other',
};

export const label = (value: string) =>
  value.replaceAll('_', ' ').replace(/^./, character => character.toUpperCase());

export function relativeDate(dateString: string | undefined | null, now: number = Date.now()): string {
  if (!dateString) return '—';
  const timestamp = new Date(dateString).getTime();
  if (isNaN(timestamp)) return '—';
  const diffSec = Math.round((now - timestamp) / 1000);
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  const diffDays = Math.floor(diffSec / 86400);
  if (diffDays === 1) return 'yesterday';
  if (diffDays < 30) return `${diffDays}d ago`;
  if (diffDays < 365) {
    const months = Math.floor(diffDays / 30.4);
    return `${Math.max(1, months)}mo ago`;
  }
  const years = Math.floor(diffDays / 365);
  const remainingMonths = Math.floor((diffDays % 365) / 30.4);
  return remainingMonths > 0 && years < 3 ? `${years}y ${remainingMonths}mo ago` : `${years}y ago`;
}


type CheckedAmounts = Pick<Account, 'balance_confirmed_at'> | Pick<Holding, 'account_id' | 'value_confirmed_at' | 'invested_confirmed_at'>;

export function confirmationTime(date: string | undefined, now: number) {
  const time = Date.parse(date ?? '');
  return time <= now + 60000 ? time : NaN;
}

export function checkAge(record: CheckedAmounts, now = Date.now()) {
  const dates = 'account_id' in record
    ? [record.value_confirmed_at, record.invested_confirmed_at]
    : [record.balance_confirmed_at];
  const times = dates.map(date => confirmationTime(date, now));
  if (times.some(time => !Number.isFinite(time))) {
    return { label: 'Unchecked · Review', review: true };
  }
  const oldest = times.indexOf(Math.min(...times));
  const review = now - times[oldest] >= 7 * 86400000;
  return { label: `Checked ${relativeDate(dates[oldest], now)}${review ? ' · Review' : ''}`, review };
}
