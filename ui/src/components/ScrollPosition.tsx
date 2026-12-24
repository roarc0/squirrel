import { useLayoutEffect, useRef } from 'react';

// Mount inside Suspense so restoration waits for the destination's layout.
export function ScrollPosition({ page }: { page: string }) {
  const positions = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const previous = history.scrollRestoration;
    history.scrollRestoration = 'manual';
    window.scrollTo(0, positions.current.get(page) ?? 0);
    const remember = () => positions.current.set(page, window.scrollY);
    window.addEventListener('scroll', remember, { passive: true });
    return () => {
      window.removeEventListener('scroll', remember);
      history.scrollRestoration = previous;
    };
  }, [page]);
  return null;
}
