import { IconChartLine, IconFlask, IconRadar2 } from '@tabler/icons-react';

export const tools = [
  { key: 'radar', label: 'Geo & FX Radar', icon: IconRadar2, description: 'Explore country and currency exposure', keywords: ['geo', 'fx', 'currency', 'geography', 'exposure', 'usd', 'eur'] },
  { key: 'backtest', label: 'Backtest', icon: IconChartLine, description: 'Replay a PAC or custom allocation through historical markets', keywords: ['history', 'performance', 'simulation'] },
  { key: 'sandbox', label: 'Sandbox', icon: IconFlask, description: 'Experiment with model portfolios and target weights', keywords: ['drafts', 'simulation', 'rebalancing', 'model'] },
];
