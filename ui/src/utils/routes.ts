export type RouteState = { section: string; subtab?: string };

const sections = ['overview', 'accounts', 'investments', 'backtest', 'sandbox', 'instruments', 'market', 'agent', 'btp', 'settings'];
const aliases = new Map<string, RouteState>([
  ['diagnostics', { section: 'overview', subtab: 'diagnostics' }],
  ['holdings', { section: 'investments' }],
  ['pac', { section: 'investments' }],
  ['drafts', { section: 'sandbox' }],
  ['geo', { section: 'investments', subtab: 'radar' }],
  ['radar', { section: 'investments', subtab: 'radar' }],
  ['advisor', { section: 'agent' }],
  ['consultant', { section: 'agent' }],
  ['rates', { section: 'market' }],
]);

export function parseRoute(path: string, search = ''): RouteState {
  const [section, subtab] = path.split('/').filter(Boolean);
  const params = new URLSearchParams(search);
  const resolve = (name: string, tab?: string) => {
    if (name === 'investments') {
      if (tab === 'radar') return { section: name, subtab: tab };
      return { section: tab === 'backtest' || tab === 'sandbox' ? tab : name };
    }
    return aliases.get(name) ?? (sections.includes(name) ? { section: name, subtab: tab } : undefined);
  };
  return resolve(section, subtab)
    ?? resolve(params.get('tab') ?? '', params.get('subtab') ?? undefined)
    ?? { section: params.has('similarity') ? 'instruments' : 'overview' };
}
