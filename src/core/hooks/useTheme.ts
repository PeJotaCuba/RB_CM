import { useEffect, useState } from 'react';
import type { ThemePreference } from '../types';

const THEME_STORAGE_KEY = 'radiocontrol_theme_pref';

function applyThemeClass(pref: ThemePreference) {
  const root = document.documentElement;
  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const shouldDark = pref === 'dark' || (pref === 'system' && prefersDark);

  if (shouldDark) {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
}

export function useTheme() {
  const [theme, setThemeState] = useState<ThemePreference>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY) as ThemePreference | null;
      if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
    } catch {
      // ignore
    }
    return 'light';
  });

  useEffect(() => {
    applyThemeClass(theme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }

    if (theme === 'system') {
      const media = window.matchMedia('(prefers-color-scheme: dark)');
      const onChange = () => applyThemeClass('system');
      media.addEventListener('change', onChange);
      return () => media.removeEventListener('change', onChange);
    }
  }, [theme]);

  const setTheme = (next: ThemePreference) => {
    setThemeState(next);
  };

  const toggleTheme = () => {
    const isCurrentlyDark = document.documentElement.classList.contains('dark');
    setThemeState(isCurrentlyDark ? 'light' : 'dark');
  };

  return { theme, setTheme, toggleTheme };
}
