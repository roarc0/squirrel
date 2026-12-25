import type { InstrumentRiskMetrics } from '../pb/v1/instrument_pb';
import { fractionPercent, ratio } from './format.ts';

export function riskMetrics(m?: InstrumentRiskMetrics, maxDrawdown = m?.maxDrawdown) {
  return {
    volatility: {
      label: 'Volatility', value: fractionPercent(m?.volatility), detail: 'Annualized variation in daily returns',
      help: 'Sample standard deviation of daily returns, annualized with 365.25 calendar days.',
    },
    sharpe: {
      label: 'Sharpe ratio', value: ratio(m?.sharpe),
      detail: m?.sharpe === undefined ? 'Undefined when volatility is zero' : 'Excess return per unit of volatility',
      help: 'Annualized mean excess return divided by volatility. Undefined at zero volatility.',
    },
    sortino: {
      label: 'Sortino ratio', value: ratio(m?.sortino),
      detail: m?.sortino === undefined ? 'Undefined when downside deviation is zero' : 'Return above target per unit of downside risk',
      help: 'Annualized mean return above target divided by downside deviation. Undefined with no downside.',
    },
    calmar: {
      label: 'Calmar ratio', value: ratio(m?.calmar),
      detail: m?.calmar === undefined ? 'Needs ≥1 year and a nonzero drawdown' : 'CAGR divided by maximum drawdown',
      help: 'CAGR divided by maximum drawdown over this window. Needs one year and a nonzero drawdown.',
    },
    drawdown: {
      label: 'Max drawdown', value: fractionPercent(maxDrawdown), detail: 'Largest peak-to-trough loss in this window',
      help: 'Largest peak-to-trough loss in the time-weighted index.',
    },
    ulcer: {
      label: 'Ulcer index', value: fractionPercent(m?.ulcerIndex), detail: 'Root mean square of drawdowns',
      help: 'Root mean square of percentage drawdowns. This measure is not annualized.',
    },
    downside: {
      label: 'Downside deviation', value: fractionPercent(m?.downsideDeviation), detail: 'Annualized shortfall below the target',
      help: 'Annualized root mean squared shortfall below target over all daily returns.',
    },
    cagr: {
      label: 'CAGR', value: fractionPercent(m?.cagr),
      detail: m?.cagr === undefined ? 'Needs at least one year of history' : 'Compounded annual growth rate',
      help: 'Annualized time-weighted compound return. Needs at least one year.',
    },
  };
}
