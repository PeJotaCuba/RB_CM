import { useEffect } from 'react';
import type { ThemePreference } from '../types';

const THEME_STORAGE_KEY = 'radiocontrol_theme_pref';

/**
 * SRG Música operates strictly in light mode for all profiles.
 */
export function useTheme() {
  useEffect(() => {
    document.documentElement.classList.remove('dark');
    try {
      localStorage.setItem(THEME_STORAGE_KEY, 'light');
    } catch {
      // ignore storage restrictions
    }
  }, []);

  const theme: ThemePreference = 'light';
  const setTheme = (_next: ThemePreference) => {
    document.documentElement.classList.remove('dark');
  };
  const toggleTheme = () => {
    document.documentElement.classList.remove('dark');
  };

  return { theme, setTheme, toggleTheme };
}
