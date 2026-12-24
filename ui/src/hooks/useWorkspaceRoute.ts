import { useEffect, useState } from 'react';
import { parseRoute, type RouteState } from '../utils/routes';
import { updateProfile } from './useProfile';
import { warmPage } from '../pages';

export const locationRoute = () => parseRoute(location.pathname, location.search);

export function useWorkspaceRoute(saved: string) {
  const [route, setRoute] = useState(locationRoute);
  useEffect(() => {
    const back = () => setRoute(locationRoute());
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, []);
  useEffect(() => {
    const query = new URLSearchParams(location.search);
    if (location.pathname === '/' && !query.has('tab') && !query.has('similarity')) setRoute(parseRoute(saved));
  }, [saved]);

  const push = (next: RouteState, remember: boolean, accountId?: number) => {
    const {section, subtab} = next;
    const path = [section, subtab].filter(Boolean).join('/');
    const url = new URL(location.href);
    if (remember && url.pathname !== '/' + path) url.searchParams.delete('isin');
    url.pathname = '/' + path;
    if (accountId !== undefined) {
      url.searchParams.set('accounts', String(accountId));
      url.searchParams.delete('currency');
    }
    url.searchParams.delete('tab');
    url.searchParams.delete('subtab');
    history.pushState({}, '', url);
    window.dispatchEvent(new Event('querychange'));
    setRoute(next);
    if (remember) updateProfile({active_tab: path});
  };

  const navigate = (value: string | null, accountId?: number) => {
    const next = parseRoute(value || 'overview');
    warmPage(next.section);
    push(next, true, accountId);
  };
  const openSubtab = (section: string, subtab: string) =>
    push({section, subtab: section === 'overview' && subtab === 'overview' ? undefined : subtab}, false);
  return {route, navigate, openSubtab};
}
