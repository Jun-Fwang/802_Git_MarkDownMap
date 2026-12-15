/**
 * Ctrl+B in the source editor and in a table cell (PRD C-17): bold on or off for the
 * selected text, written as `**…**`.
 */
export interface BoldEdit {
  /** The text from `from` to `to` becomes `insert`. */
  from: number;
  to: number;
  insert: string;
  /** The selection afterwards: the same text, now (not) bold. */
  selFrom: number;
  selTo: number;
}

const MARK = '**';

/**
 * Bold toggled for `text[from, to)`. Already bold (the selection starts and ends with
 * `**`, or sits right between them) → the marks are removed; otherwise they are added.
 * With nothing selected `****` is inserted and the caret goes between them.
 */
export function toggleBold(text: string, from: number, to: number): BoldEdit {
  const selected = text.slice(from, to);
  if (selected.length >= 2 * MARK.length && selected.startsWith(MARK) && selected.endsWith(MARK)) {
    const inner = selected.slice(MARK.length, -MARK.length);
    return { from, to, insert: inner, selFrom: from, selTo: from + inner.length };
  }
  if (to > from && text.slice(from - MARK.length, from) === MARK && text.slice(to, to + MARK.length) === MARK) {
    const start = from - MARK.length;
    return { from: start, to: to + MARK.length, insert: selected, selFrom: start, selTo: start + selected.length };
  }
  return {
    from,
    to,
    insert: MARK + selected + MARK,
    selFrom: from + MARK.length,
    selTo: from + MARK.length + selected.length,
  };
}

/** `text` with the edit applied. */
export const applyBold = (text: string, e: BoldEdit) => text.slice(0, e.from) + e.insert + text.slice(e.to);
