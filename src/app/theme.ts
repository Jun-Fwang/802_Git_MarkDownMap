import { useEffect, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { isDesktop } from '../core/fs';

export type ThemePref = 'system' | 'light' | 'dark';

export const THEME_LABEL: Record<ThemePref, string> = { system: '시스템 설정', light: '라이트', dark: '다크' };

/** Width of the document column in the Editor and the Preview (PRD C-16). */
export type DocWidth = 'narrow' | 'normal' | 'wide' | 'full';

export const DOC_WIDTHS: readonly DocWidth[] = ['narrow', 'normal', 'wide', 'full'];

export const DOC_WIDTH_LABEL: Record<DocWidth, string> = { narrow: '좁게', normal: '보통', wide: '넓게', full: '전체' };

const DOC_WIDTH_CSS: Record<DocWidth, string> = { narrow: '720px', normal: '860px', wide: '1200px', full: 'none' };

/** Sets the `--doc-width` CSS variable that the document column uses. */
export function useDocWidth(width: DocWidth) {
  useEffect(() => {
    document.documentElement.style.setProperty('--doc-width', DOC_WIDTH_CSS[width]);
  }, [width]);
}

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
