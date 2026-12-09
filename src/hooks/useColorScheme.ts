import { useEffect, useState } from 'react';
import { ColorScheme } from '../types/market';

const STORAGE_KEY = 'right-side-ta-color-scheme';

export function useColorScheme() {
  const [scheme, setScheme] = useState<ColorScheme>(() => {
    if (typeof window === 'undefined') return 'us';
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return saved === 'cn' || saved === 'us' ? saved : 'us';
  });

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, scheme);
  }, [scheme]);

  const toggleScheme = () => setScheme((prev) => (prev === 'us' ? 'cn' : 'us'));

  return { scheme, toggleScheme };
}
