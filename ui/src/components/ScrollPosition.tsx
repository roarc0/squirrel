import { useLayoutEffect, useRef } from 'react';

// Mount inside Suspense so restoration waits for the destination's layout.
export function ScrollPosition({ page, pending }: { page: string; pending: boolean }) {
  const positions = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    if (pending) return;
    const previous = history.scrollRestoration;
    history.scrollRestoration = 'manual';
    window.scrollTo(0, positions.current.get(page) ?? 0);
    const remember = () => positions.current.set(page, window.scrollY);
    window.addEventListener('scroll', remember, { passive: true });
    return () => {
      window.removeEventListener('scroll', remember);
      history.scrollRestoration = previous;
    };
  }, [page, pending]);
  return null;
}
