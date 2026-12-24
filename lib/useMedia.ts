'use client';
import { useCallback, useSyncExternalStore } from 'react';

// PHONE: a screen too small for tools, map and settings side by side. TOUCH: worked with fingers (phones and tablets).
export const PHONE = '(max-width: 820px), (max-height: 500px) and (max-width: 1000px) and (pointer: coarse)';
export const TOUCH = '(pointer: coarse)';

// Follows a media query, also when the phone is turned. False while the page is made on the server.
export function useMedia(query: string): boolean {
  const watch = useCallback((changed: () => void) => {
    const m = window.matchMedia(query);
    m.addEventListener('change', changed);
    return () => m.removeEventListener('change', changed);
  }, [query]);
  return useSyncExternalStore(watch, () => window.matchMedia(query).matches, () => false);
}
