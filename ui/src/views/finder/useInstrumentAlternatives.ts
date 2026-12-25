import { useMemo } from 'react';
import { getInstrumentAlternatives, type InstrumentAlternative } from '../../api';
import { useRead } from '../../hooks/useRead';

const empty: InstrumentAlternative[] = [];

export function useInstrumentAlternatives(id?: number) {
  const read = useMemo(() => id ? (signal: AbortSignal) => getInstrumentAlternatives(id, signal) : undefined, [id]);
  const { data, error, retry } = useRead(read);
  return { alternatives: data ?? empty, loading: !!id && !data && !error, error, retry };
}
