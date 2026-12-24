import { useEffect, useRef, useState } from 'react';
import type { SortDirection } from '../components/DataTable';

export function useBackendRows<T>(
  fetcher: (sortParam: string) => Promise<T[]>,
  source: T[],
  initialSort = '',
  initialDirection: SortDirection = 'asc'
) {
  const [rows, setRows] = useState(source);
  const [sort, setSort] = useState(initialSort);
  const [direction, setDirection] = useState<SortDirection>(initialDirection);
  const [sortError, setSortError] = useState('');
  const latest = useRef(0);
  useEffect(() => {
    latest.current++;
    setRows(source);
    setSort(initialSort);
    setDirection(initialDirection);
    setSortError('');
  }, [source, initialSort, initialDirection]);
  const sortRows = async (key: string, next: SortDirection) => {
    const request = ++latest.current;
    try {
      const result = await fetcher(key ? `${key}:${next}` : '');
      if (request !== latest.current) return;
      setRows(result);
      setSort(key || initialSort);
      setDirection(key ? next : initialDirection);
      setSortError('');
    } catch (cause) {
      if (request === latest.current) setSortError(cause instanceof Error ? cause.message : String(cause));
    }
  };
  return { rows, setRows, sort, direction, sortError, sortRows };
}
