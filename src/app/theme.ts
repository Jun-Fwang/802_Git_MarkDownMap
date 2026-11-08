import { useEffect, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { isDesktop } from '../core/fs';

export type ThemePref = 'system' | 'light' | 'dark';

export const THEME_LABEL: Record<ThemePref, string> = { system: '시스템 설정', light: '라이트', dark: '다크' };
export const nextTheme = (pref: ThemePref): ThemePref =>
  pref === 'system' ? 'light' : pref === 'light' ? 'dark' : 'system';

const query = () => window.matchMedia?.('(prefers-color-scheme: dark)');

/**
 * Applies the theme preference (PRD C-6) to the page (CSS variables via
 * data-theme) and the native title bar, and returns whether dark is in effect.
 */
export function useTheme(pref: ThemePref): boolean {
  const [systemDark, setSystemDark] = useState(() => query()?.matches ?? false);

  useEffect(() => {
    const q = query();
    if (!q) return;
    const onChange = () => setSystemDark(q.matches);
    q.addEventListener('change', onChange);
    return () => q.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (pref === 'system') delete root.dataset.theme;
    else root.dataset.theme = pref;
    if (isDesktop) void getCurrentWindow().setTheme(pref === 'system' ? null : pref);
  }, [pref]);

  return pref === 'dark' || (pref === 'system' && systemDark);
}
