import { IconChartLine, IconFlask, IconActivity, IconFileCertificate } from '@tabler/icons-react';

const tools = [
  { key: 'market', label: 'Market Context', icon: IconActivity, description: 'ECB rates, €STR, inflation benchmarks and yield curves', keywords: ['market', 'rates', 'ecb', 'estr', 'inflation', 'benchmarks', 'yields'] },
  { key: 'btp', label: 'BTP Rank', icon: IconFileCertificate, description: 'Italian sovereign bond yields and rankings', keywords: ['btp', 'bonds', 'yield curve', 'ytm', 'italy', 'sovereign'] },
  { key: 'backtest', label: 'Backtest', icon: IconChartLine, description: 'Replay a PAC or custom allocation through historical markets', keywords: ['history', 'performance', 'simulation'] },
  { key: 'sandbox', label: 'Sandbox', icon: IconFlask, description: 'Experiment with model portfolios and target weights', keywords: ['drafts', 'simulation', 'rebalancing', 'model'] },
];

export function visibleTools(enableBtp: boolean) {
  return tools.filter(tool => tool.key !== 'btp' || enableBtp);
}
