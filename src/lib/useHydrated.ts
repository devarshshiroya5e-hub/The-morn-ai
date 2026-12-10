import { useEffect, useState } from 'react';

/**
 * Returns false during server rendering and the first client render, then true
 * after hydration. Use it to start entrance animations only on the client so the
 * prerendered HTML is fully visible and matches the first client render.
 */
export const useHydrated = (): boolean => {
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setHydrated(true);
  }, []);

  return hydrated;
};
