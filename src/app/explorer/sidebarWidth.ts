import { useEffect, useState } from 'react';

const KEY = 'markdownmap.sidebarWidth';
export const DEFAULT_SIDEBAR_WIDTH = 260;
const MIN = 160;
const MAX = 600;

const clamp = (w: number) => Math.round(Math.min(MAX, Math.max(MIN, w)));

/** Explorer width, remembered between sessions. */
export function useSidebarWidth(): [number, (w: number) => void] {
  const [width, setWidth] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(KEY));
      return saved ? clamp(saved) : DEFAULT_SIDEBAR_WIDTH;
    } catch {
      return DEFAULT_SIDEBAR_WIDTH;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(KEY, String(width));
    } catch {
      // not remembered
    }
  }, [width]);
  return [width, (w) => setWidth(clamp(w))];
}
