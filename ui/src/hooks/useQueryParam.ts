import { useMemo, useSyncExternalStore } from 'react';

function subscribe(notify: () => void) {
  window.addEventListener('popstate', notify);
  window.addEventListener('querychange', notify);
  return () => {
    window.removeEventListener('popstate', notify);
    window.removeEventListener('querychange', notify);
  };
}

// Read the URL directly so a mounted tab never overwrites a restored Back/Forward entry.
export function useQueryParam(key: string, fallback = ''): [string, (v: string) => void] {
  const value = useSyncExternalStore(subscribe, () => new URLSearchParams(location.search).get(key) || fallback);
  const set = (next: string) => {
    const url = new URL(location.href);
    if (!next || next === fallback) url.searchParams.delete(key);
    else url.searchParams.set(key, next);
    history.replaceState(history.state, '', url);
    window.dispatchEvent(new Event('querychange'));
  };
  return [value, set];
}

export function useQueryParamInt(key: string, fallback: number): [number, (v: number) => void] {
  const [str, setStr] = useQueryParam(key, String(fallback));
  return [parseInt(str, 10) || fallback, (value) => setStr(String(value))];
}

export function useQueryParamArray(key: string): [string[], (v: string[]) => void] {
  const [str, setStr] = useQueryParam(key);
  return [useMemo(() => str.split(',').filter(Boolean), [str]), (values) => setStr(values.join(','))];
}
