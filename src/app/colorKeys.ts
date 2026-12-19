import type { TextColor } from '../core/markdown/textColor';

/** The colour keys after Ctrl+K (by key position, so they work with the Korean layout too). */
export const COLOR_KEYS: Record<string, TextColor | null> = {
  KeyR: 'red',
  KeyG: 'green',
  KeyB: 'blue',
  KeyX: null,
  Digit0: null,
};

/** Keys that only modify the next key: they neither pick a colour nor close the buttons. */
export const isModifierKey = (e: KeyboardEvent) => ['Control', 'Shift', 'Alt', 'Meta'].includes(e.key);

/** Ctrl+K (or Cmd+K), the first key of the colour chord (PRD P-19). */
export const isColorChordKey = (e: KeyboardEvent) =>
  (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.code === 'KeyK' || e.key.toLowerCase() === 'k');

/** Where to show the buttons: right of and above `rect` (below it near the top of the window). */
export function colorPickPlace(rect: { top: number; right: number; bottom: number }) {
  const above = rect.top - 36;
  return { x: rect.right + 4, y: above >= 4 ? above : rect.bottom + 6 };
}
