import { useCallback, useContext, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { blockEdit, renderBlocks, type RenderedBlock } from '../../core/markdown/blocks';
import {
  buildCallout,
  calloutColor,
  calloutIcon,
  parseCalloutSource,
  setCalloutColor,
  unwrapCallout,
  wrapInCallout,
  type CalloutColor,
} from '../../core/markdown/callout';
import {
  headingLevels,
  sectionEdit,
  splitSections,
  wrapBlockInCallout,
  type Section,
} from '../../core/markdown/sections';
import {
  deleteTableColumns,
  deleteTableRows,
  insertTableColumn,
  insertTableRow,
  pasteTableCells,
  setTableCell,
  tableCells,
  cellEditText,
} from '../../core/markdown/table';
import { applyBold, toggleBold } from '../../core/markdown/bold';
import { renderMarkdown } from '../../core/markdown/render';
import { cellRect, parseTsv, toHtmlTable, toTsv, type CellPos } from '../../core/markdown/tableClipboard';
import { richCellRuns, runsToMarkdown, type Run } from '../../core/markdown/richCell';
import { applyTextColor, COLOR_VALUES, colorFromCss, type TextColor } from '../../core/markdown/textColor';
import type { FoldState } from '../../core/outline/fold';
import type { Range } from '../../core/outline/outline';
import type { TextEdit } from '../../core/treeOps/treeOps';
import { ImageBaseContext, showLocalImages } from '../localImages';
import { ColorPick } from '../ColorPick';
import { COLOR_KEYS, colorPickPlace, isColorChordKey, isModifierKey } from '../colorKeys';
import { openExternal } from '../platform';
import { BlockEditor, type BlockEditorHandle } from './BlockEditor';
import { BlockMenu, type BlockMenuState, type TableOp } from './BlockMenu';
import { selectionMarkdown } from './copyMarkdown';
import {
  applyColumnWidths,
  cellAt,
  cellPosition,
  dragColumnEdge,
  loadColumnWidths,
  resizeEdgeAt,
  saveColumnWidths,
} from './tableEditing';

export interface EditFlushHandle {
  /** Finishes an in-progress block edit synchronously (before save / file switch / close). */
  flush(): void;
  /** Opens the view's find / replace bar (Preview, P-24). */
  openSearch?(): void;
}

interface BlockListProps {
  /** The whole document; offsets in edits are always document offsets. */
  text: string;
  /** Show only the blocks inside this source range (a mind-map card); whole document if omitted. */
  range?: Range;
  onEdit: (edit: TextEdit) => void;
  handle: Ref<EditFlushHandle>;
  /** Offer "add a block at the end" (whole-document preview only). */
  appendable?: boolean;
  /** Headings can be folded (whole-document preview only, PRD P-13). */
  fold?: FoldState;
  onToggleFold?: (key: string) => void;
}

/** The cell to edit next, and where its caret goes. */
type NextCell = { row: number; col: number; atStart?: boolean };

/** Keys that move to another cell (some only from the start / end of the text). */
const MOVE_KEYS = new Set(['Enter', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

/** The length of a range's text, a `<br>` counting as one line break. */
function textLength(range: globalThis.Range): number {
  const part = range.cloneContents();
  return (part.textContent ?? '').length + part.querySelectorAll('br').length;
}

/** A cell's text, its `<br>`s as line breaks. */
function cellText(el: HTMLElement): string {
  let text = '';
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeType === Node.TEXT_NODE) text += n.nodeValue ?? '';
    else if (n.nodeName === 'BR') text += '\n';
  }
  return text;
}

/** Selection start / end as offsets in `el`'s text (null: the selection is elsewhere). */
function selectionOffsets(el: HTMLElement): [number, number] | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  if (!el.contains(range.startContainer) || !el.contains(range.endContainer)) return null;
  const before = document.createRange();
  before.selectNodeContents(el);
  before.setEnd(range.startContainer, range.startOffset);
  const start = textLength(before);
  return [start, start + textLength(range)];
}

/**
 * A formatted cell's content as runs of text (PRD P-21). Bold comes from `<b>`/`<strong>`
 * (what Ctrl+B adds) and colour from the colour spans and `<font>` (what Ctrl+K adds);
 * any other colour is no colour.
 */
function domRuns(el: HTMLElement): Run[] {
  const runs: Run[] = [];
  const walk = (node: Node, bold: boolean, color: TextColor | null) => {
    for (const n of node.childNodes) {
      if (n.nodeType === Node.TEXT_NODE) {
        runs.push({ text: (n.nodeValue ?? '').replace(/\u00a0/g, ' '), bold, color });
        continue;
      }
      if (!(n instanceof HTMLElement)) continue;
      if (n.tagName === 'BR') {
        runs.push({ text: '\n', bold, color });
        continue;
      }
      let b = bold;
      if (n.tagName === 'B' || n.tagName === 'STRONG') b = true;
      const weight = n.style.fontWeight;
      if (weight) b = weight === 'bold' || Number(weight) >= 600;
      const css = n.tagName === 'FONT' ? n.getAttribute('color') : n.style.color;
      const c = css ? colorFromCss(css) : color;
      // A line the browser wrapped in its own block.
      if ((n.tagName === 'DIV' || n.tagName === 'P') && runs.length)
        runs.push({ text: '\n', bold: false, color: null });
      walk(n, b, c);
    }
  };
  walk(el, false, null);
  return runs;
}

/** A plain-text paste into a formatted cell (no foreign formatting comes in with it). */
function pastePlain(e: ClipboardEvent) {
  e.preventDefault();
  document.execCommand('insertText', false, e.clipboardData?.getData('text/plain') ?? '');
}

/** Sets `el`'s text and selects `[from, to)` in it. */
function setCellText(el: HTMLElement, value: string, from: number, to: number) {
  // Through the editing commands, so that Ctrl+Z takes it back: setting the text itself
  // would also clear the cell's undo history.
  window.getSelection()?.selectAllChildren(el);
  const done = document.execCommand(value ? 'insertText' : 'delete', false, value);
  if (!done || cellText(el) !== value) el.textContent = value;
  selectTextRange(el, from, to);
}

/** Where offset `offset` of `el`'s text is in the DOM (a `<br>` counting as one). */
function domPoint(el: HTMLElement, offset: number): [Node, number] {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let local = offset;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeType === Node.TEXT_NODE) {
      const length = (n as Text).length;
      if (local <= length) return [n, local];
      local -= length;
    } else if (n.nodeName === 'BR') {
      if (local === 0) return [n.parentNode!, Array.prototype.indexOf.call(n.parentNode!.childNodes, n) as number];
      local -= 1;
    }
  }
  return [el, el.childNodes.length];
}

/** Selects `[from, to)` of `el`'s text. */
function selectTextRange(el: HTMLElement, from: number, to: number) {
  const range = document.createRange();
  range.setStart(...domPoint(el, from));
  range.setEnd(...domPoint(el, to));
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
}

/** Types `insert` over the selection of the cell being edited. */
function insertCellText(el: HTMLElement, insert: string) {
  const offsets = selectionOffsets(el);
  if (!offsets) return;
  const value = cellText(el);
  let text = value.slice(0, offsets[0]) + insert + value.slice(offsets[1]);
  const caret = offsets[0] + insert.length;
  // A line break at the very end shows no new line unless something follows it.
  if (insert === '\n' && caret === text.length) text += '\n';
  setCellText(el, text, caret, caret);
}

/** Ctrl+B in a cell: `**` around the selection, or taken away (PRD C-17); bold shown in a formatted cell. */
function boldInCell(el: HTMLElement, rich: boolean) {
  if (rich) {
    document.execCommand('styleWithCSS', false, 'false');
    document.execCommand('bold');
    return;
  }
  const offsets = selectionOffsets(el);
  if (!offsets) return;
  const value = cellText(el);
  const edit = toggleBold(value, offsets[0], offsets[1]);
  setCellText(el, applyBold(value, edit), edit.selFrom, edit.selTo);
}

/** Ctrl+K → R / G / B in a cell: the selected text coloured, or its colour taken away (PRD P-19). */
function colorInCell(el: HTMLElement, rich: boolean, color: TextColor | null) {
  if (rich) {
    // No colour: the cell's own text colour, which domRuns reads as none.
    document.execCommand('styleWithCSS', false, 'false');
    document.execCommand('foreColor', false, color ? COLOR_VALUES[color] : getComputedStyle(el).color);
    return;
  }
  const offsets = selectionOffsets(el);
  if (!offsets) return;
  const value = cellText(el);
  const edit = applyTextColor(value, offsets[0], offsets[1], color);
  setCellText(el, applyBold(value, edit), edit.selFrom, edit.selTo);
}

/**
 * Whether the caret is on the cell's first (`up`) or last line, counting lines that
 * wrap: there ↑ / ↓ go to the next cell instead of to another line of the cell.
 */
function onEdgeLine(el: HTMLElement, up: boolean): boolean {
  const offsets = selectionOffsets(el);
  if (!offsets) return true;
  const value = cellText(el).replace(/\n$/, '');
  const caret = Math.min(up ? offsets[0] : offsets[1], value.length);
  if (up ? value.slice(0, caret).includes('\n') : value.slice(caret).includes('\n')) return false;
  const rect = caretRect(el, up ? offsets[0] : offsets[1]);
  if (!rect) return true;
  const box = el.getBoundingClientRect();
  const style = getComputedStyle(el);
  const line = parseFloat(style.lineHeight) || rect.height;
  return up
    ? rect.top - (box.top + parseFloat(style.paddingTop)) < line / 2
    : box.bottom - parseFloat(style.paddingBottom) - rect.bottom < line / 2;
}

/**
 * Where a caret at `offset` of `el`'s text is drawn. Measured in the text node itself: a
 * caret placed on the cell element (as on entering a cell) has no box of its own.
 */
function caretRect(el: HTMLElement, offset: number): DOMRect | null {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let node: Text | null = null;
  let local = offset;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeType === Node.TEXT_NODE) {
      const t = n as Text;
      if (local <= t.length) {
        node = t;
        break;
      }
      local -= t.length;
    } else if (n.nodeName === 'BR') {
      // At the start of an empty line: the line break's own box.
      if (local === 0) return (n as Element).getClientRects()[0] ?? null;
      local -= 1;
    }
  }
  if (!node) return null;
  local = Math.min(local, node.length);
  const range = document.createRange();
  range.setStart(node, local);
  range.collapse(true);
  const rect = range.getClientRects()[0];
  if (rect) return rect;
  // No box for the bare caret: the character next to it is on the same line.
  if (local > 0 && node.data[local - 1] !== '\n') {
    range.setStart(node, local - 1);
    range.setEnd(node, local);
    const rects = range.getClientRects();
    return rects[rects.length - 1] ?? null;
  }
  if (local < node.length) {
    range.setStart(node, local);
    range.setEnd(node, local + 1);
    return range.getClientRects()[0] ?? null;
  }
  return null;
}

/** The caret's offset in `el`'s text, or null when text is selected or the caret is elsewhere. */
function caretOffset(el: HTMLElement): number | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || !sel.isCollapsed || !el.contains(sel.anchorNode)) return null;
  const range = document.createRange();
  range.selectNodeContents(el);
  range.setEnd(sel.anchorNode!, sel.anchorOffset);
  return textLength(range);
}

/** What is being edited: a heading section (P-15), or the content of one callout (P-14). */
interface Editing {
  kind: 'section' | 'callout';
  from: number;
  to: number;
  /** The point that was clicked, relative to what was clicked: the caret goes there. */
  caret?: { x: number; y: number };
  /** Height of what was clicked (kept while the editor starts). */
  height?: number;
  /** The Preview's html of what was clicked (shown while the editor starts). */
  snapshot?: string;
}

const NOTHING_HIDDEN: ReadonlySet<number> = new Set();

/** Puts the fold button inside a heading's element (the block's html is a single `<hN>`). */
function withFoldButton(html: string, folded: boolean, title: string) {
  const label = folded ? `${title} 펼치기` : `${title} 접기`;
  const button = `<button type="button" class="fold-toggle" aria-expanded="${!folded}" aria-label="${escapeAttr(label)}" title="${folded ? '펼치기' : '접기'}"></button>`;
  return html.replace(/^<h[1-6][^>]*>/, (open) => open + button);
}

/** Puts the callout's 🎨 button inside its box (the block's html is a single callout `<div>`). */
function withColorButton(html: string) {
  const button = '<button type="button" class="callout-color-btn" aria-label="콜아웃 배경색" title="배경색"></button>';
  return html.replace(/^<div class="callout"[^>]*>/, (open) => open + button);
}

/** "표 복사" on a table (shown while one of its cells is edited, PRD P-17). */
function withCopyButton(html: string) {
  return (
    '<button type="button" class="table-copy-btn" title="표 전체를 복사 (엑셀·워드에는 표로, 마크다운 편집기에는 마크다운으로 붙여넣기)">표 복사</button>' +
    html
  );
}

/**
 * Puts a table on the clipboard twice: as HTML (Excel, Word and mail take it as a table)
 * and as its markdown (plain-text editors, this app's Editor).
 */
const copyTable = (markdown: string) => writeClipboard(markdown, renderMarkdown(markdown));

/** Text and HTML on the clipboard together. */
async function writeClipboard(text: string, html: string): Promise<boolean> {
  try {
    await navigator.clipboard.write([
      new ClipboardItem({
        'text/plain': new Blob([text], { type: 'text/plain' }),
        'text/html': new Blob([html], { type: 'text/html' }),
      }),
    ]);
    return true;
  } catch {
    // Older webviews: the copy command, with both formats set on its event.
    const onCopy = (e: ClipboardEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      e.clipboardData?.setData('text/plain', text);
      e.clipboardData?.setData('text/html', html);
    };
    document.addEventListener('copy', onCopy, true);
    try {
      return document.execCommand('copy');
    } finally {
      document.removeEventListener('copy', onCopy, true);
    }
  }
}

/** Selected cells of one table (PRD P-20): the table block, and the cells the drag began and ended on. */
interface CellRange {
  from: number;
  a: CellPos;
  b: CellPos;
}

const CELL_SELECTOR = '[data-table][data-from] > table th, [data-table][data-from] > table td';
const cellOf = (target: EventTarget | null) =>
  target instanceof Element ? target.closest<HTMLTableCellElement>(CELL_SELECTOR) : null;
const tableFromOf = (cell: Element) => Number(cell.closest<HTMLElement>('[data-table][data-from]')?.dataset.from);

/** A rendered cell's text: its `<br>`s as line breaks, `&nbsp;`s as spaces. */
function cellPlainText(cell: HTMLTableCellElement | null): string {
  if (!cell) return '';
  const copy = cell.cloneNode(true) as HTMLElement;
  for (const br of copy.querySelectorAll('br')) br.replaceWith('\n');
  return (copy.textContent ?? '').replace(/\u00a0/g, ' ');
}

/** Copies the selected cells as tab-separated text and as an HTML table (for Excel). */
async function copyCellRange(article: HTMLElement, range: CellRange): Promise<boolean> {
  const blockEl = article.querySelector<HTMLElement>(`[data-table][data-from="${range.from}"]`);
  const table = blockEl?.querySelector<HTMLTableElement>(':scope > table');
  if (!blockEl || !table) return false;
  const r = cellRect(range.a, range.b);
  const texts: string[][] = [];
  const htmls: string[][] = [];
  for (let row = r.top; row <= r.bottom; row++) {
    const cells = Array.from({ length: r.right - r.left + 1 }, (_, i) => cellAt(table, row, r.left + i));
    texts.push(cells.map(cellPlainText));
    htmls.push(cells.map((c) => c?.innerHTML ?? ''));
  }
  const ok = await writeClipboard(toTsv(texts), toHtmlTable(htmls, r.top === 0));
  if (ok) {
    blockEl.classList.add('cells-copied');
    window.setTimeout(() => blockEl.classList.remove('cells-copied'), 600);
  }
  return ok;
}

const isEditableTarget = (el: Element | null) =>
  !!el &&
  (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || (el as HTMLElement).isContentEditable);

const isCalloutHtml = (html: string) => html.startsWith('<div class="callout"');
const isTableHtml = (html: string) => html.startsWith('<table');

/** A table cell being edited in place (PRD P-17): its markdown source is shown while editing. */
interface CellEdit {
  el: HTMLTableCellElement;
  /** The table block's source range. */
  from: number;
  to: number;
  row: number;
  col: number;
  raw: string;
  /** The text the cell was given to edit (its `<br>`s as line breaks). */
  shown: string;
  html: string;
  /** Edited as it looks (bold, colours, line breaks; P-21), not as its markdown. */
  rich: boolean;
}

/** What the cell being edited holds now, as markdown (before escapeCell). */
const cellValue = (c: CellEdit) => (c.rich ? runsToMarkdown(domRuns(c.el)) : cellText(c.el).replace(/\u00a0/g, ' '));

const escapeAttr = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * The rendered document, edited as one piece (PRD P-15): a click anywhere edits all of it
 * (a folded heading splits it, and a long document is split at its top-level headings,
 * see splitSections) where it was clicked, so headings, lists and
 * paragraphs can be selected, deleted and pasted together (a click in a callout edits just that callout's content, P-14). Blocks
 * the user did not touch keep their text exactly as written (P-9). Used by the Preview
 * mode and the mind-map cards (M-9).
 */
export function BlockList({ text, range, onEdit, handle, appendable = false, fold, onToggleFold }: BlockListProps) {
  const allBlocks = useMemo(() => renderBlocks(text), [text]);
  const inRange = useMemo(
    () => (range ? allBlocks.filter((b) => b.from >= range[0] && b.to <= range[1]) : allBlocks),
    [allBlocks, range],
  );
  const levels = useMemo(() => headingLevels(text), [text]);
  const sections = useMemo(
    () => splitSections(inRange, levels, fold?.hidden ?? NOTHING_HIDDEN),
    [inRange, levels, fold],
  );
  /** Visible blocks, in order. */
  const blocks = useMemo(() => sections.flatMap((s) => s.blocks), [sections]);
  const [editing, setEditing] = useState<Editing | null>(null);
  const editorRef = useRef<BlockEditorHandle>(null);
  const articleRef = useRef<HTMLElement>(null);
  // Images next to the markdown file (PRD P-16): after every render, as blocks are redrawn.
  const imageBase = useContext(ImageBaseContext);
  /** Each table block's place among the document's tables (column widths are kept per table, P-18). */
  const tableIndex = useMemo(() => {
    const index = new Map<number, number>();
    for (const b of allBlocks) if (b.from >= 0 && isTableHtml(b.html)) index.set(b.from, index.size);
    return index;
  }, [allBlocks]);
  /** Where a left-button press started (screen, and relative to what was pressed), on what, in which text. */
  const pressed = useRef<{
    x: number;
    y: number;
    rel: { x: number; y: number };
    height: number;
    kind: Editing['kind'];
    from: number;
    base: string;
  } | null>(null);
  /** The last edit made here and the text it applied to. */
  const lastEdit = useRef<{ base: string; edit: TextEdit } | null>(null);

  // ----- table cells, edited in place (PRD P-17) -----
  const cellEdit = useRef<CellEdit | null>(null);
  const pendingCell = useRef<({ from: number } & NextCell) | null>(null);
  /** Clicks to ignore: the one ending a column drag. */
  const skipClick = useRef(false);
  /** Cells selected by dragging across them or Shift+click (P-20); Ctrl+C copies them. */
  const [cellRange, setCellRange] = useState<CellRange | null>(null);
  /** A press on a cell: becomes a cell selection once the pointer reaches another cell. */
  const cellDrag = useRef<{ from: number; a: CellPos; ranging: boolean } | null>(null);
  /** Ctrl+K was pressed in a cell: the next key picks a colour; the mini buttons are shown here (P-19). */
  const [colorPick, setColorPick] = useState<{ x: number; y: number } | null>(null);
  const colorChord = useRef(false);

  /** The latest render's cell handlers; the cell's listeners stay the same functions. */
  const cellHandlers = useRef<{
    key: (e: KeyboardEvent) => void;
    blur: () => void;
    paste: (e: ClipboardEvent) => void;
    pasteCells: (from: number, row: number, col: number, values: string[][]) => void;
  }>({
    key: () => {},
    blur: () => {},
    paste: () => {},
    pasteCells: () => {},
  });
  const cellListeners = useRef({
    key: (e: KeyboardEvent) => cellHandlers.current.key(e),
    blur: () => cellHandlers.current.blur(),
    paste: (e: ClipboardEvent) => cellHandlers.current.paste(e),
  });

  /** `atStart`: the caret goes to the start of the text (arriving with →), else the end. */
  const startCellEdit = (cell: HTMLTableCellElement, atStart = false) => {
    if (cellEdit.current?.el === cell) return;
    finishCellEdit(true);
    setCellRange(null);
    const blockEl = cell.closest<HTMLElement>('[data-table][data-from]');
    const block = blockEl && blocks.find((b) => b.from === Number(blockEl.dataset.from));
    const pos = cellPosition(cell);
    if (!block || !pos) return;
    const raw = tableCells(text.slice(block.from, block.to))?.[pos.row]?.[pos.col];
    if (raw === undefined) return;
    // Plain text, bold, colours and line breaks only: edited as it looks (P-21); else as markdown.
    const runs = richCellRuns(raw);
    const rich = runs !== null;
    const shown = rich ? runsToMarkdown(runs) : cellEditText(raw);
    cellEdit.current = { el: cell, from: block.from, to: block.to, ...pos, raw, shown, html: cell.innerHTML, rich };
    if (!rich) cell.textContent = shown;
    cell.classList.add('cell-editing');
    blockEl.classList.add('table-editing');
    // "표 복사" goes right of the table, or above its corner when the page has no room there.
    const page = blockEl.closest('.preview-scroll') ?? document.documentElement;
    const room = page.getBoundingClientRect().right - blockEl.getBoundingClientRect().right;
    blockEl.classList.toggle('copy-above', room < 90);
    if (rich) {
      // An address shown as a link is edited as its text (a click in it would open it).
      for (const a of cell.querySelectorAll('a')) a.replaceWith(...a.childNodes);
      cell.contentEditable = 'true';
    } else {
      try {
        cell.contentEditable = 'plaintext-only';
      } catch {
        cell.contentEditable = 'true';
      }
    }
    cell.addEventListener('keydown', cellListeners.current.key);
    cell.addEventListener('paste', cellListeners.current.paste);
    cell.addEventListener('blur', cellListeners.current.blur);
    cell.focus();
    const sel = window.getSelection();
    sel?.selectAllChildren(cell);
    if (atStart) sel?.collapseToStart();
    else sel?.collapseToEnd();
  };

  /** Ends the cell edit; saved unless `save` is false. `next`: the cell to edit afterwards. */
  const finishCellEdit = (save: boolean, next?: NextCell) => {
    const c = cellEdit.current;
    if (!c) return;
    cellEdit.current = null;
    closeColorPick();
    const value = cellValue(c);
    c.el.removeEventListener('keydown', cellListeners.current.key);
    c.el.removeEventListener('paste', cellListeners.current.paste);
    c.el.removeEventListener('blur', cellListeners.current.blur);
    c.el.removeAttribute('contenteditable');
    c.el.classList.remove('cell-editing');
    c.el.closest('[data-table]')?.classList.remove('table-editing', 'copy-above');
    // Put the rendered cell back first: an edit that renders the same html would not redraw it.
    c.el.innerHTML = c.html;
    const table = c.el.closest('table');
    // Unchanged text is not written back (a `<br/>` stays as it was written, P-9).
    const updated = save && value !== c.shown ? setTableCell(text.slice(c.from, c.to), c.row, c.col, value) : null;
    const changed = updated !== null && updated !== text.slice(c.from, c.to);
    if (next && table) {
      if (changed) pendingCell.current = { from: c.from, ...next };
      else {
        const cell = cellAt(table, next.row, next.col);
        if (cell) queueMicrotask(() => startCellEdit(cell, next.atStart));
      }
    }
    if (changed) apply({ from: c.from, to: c.to, insert: updated });
  };

  // Listeners on the cell itself: the article's React handlers would also see these.
  const onCellKey = (e: KeyboardEvent) => {
    const c = cellEdit.current;
    if (!c) return;
    const table = c.el.closest('table');
    const rows = table?.rows.length ?? 1;
    const cols = c.el.parentElement ? (c.el.parentElement as HTMLTableRowElement).cells.length : 1;
    let next: NextCell | undefined;
    if (colorChord.current && !isModifierKey(e)) {
      // The key after Ctrl+K: R / G / B colour the selection, X / 0 take its colour away.
      closeColorPick();
      if (e.code in COLOR_KEYS || e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (e.code in COLOR_KEYS) colorInCell(c.el, c.rich, COLOR_KEYS[e.code]);
        return;
      }
    }
    // Korean IME: a moving key while a syllable is being composed first commits it, and
    // the committed text lands after this keydown. Acting now would save the cell
    // without it and type it into the next cell, so the key waits for compositionend.
    if (e.isComposing || e.keyCode === 229) {
      if (MOVE_KEYS.has(e.key)) {
        e.preventDefault();
        e.stopPropagation();
        const key = new KeyboardEvent('keydown', { key: e.key, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey });
        c.el.addEventListener(
          'compositionend',
          () => setTimeout(() => cellEdit.current === c && cellHandlers.current.key(key), 0),
          { once: true },
        );
      }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      finishCellEdit(false);
      return;
    }
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !e.altKey && (e.code === 'KeyZ' || e.code === 'KeyY')) {
      // Nothing changed in this cell (yet, or any more): the cell is closed and the key goes
      // on to the document's undo / redo, which takes back an earlier cell's edit. Otherwise
      // the cell's own undo.
      if (cellValue(c) === c.shown) finishCellEdit(false);
      return;
    }
    if (e.key === 'Enter' && e.shiftKey && !mod && !e.altKey) {
      // Shift+Enter: a line break inside the cell, stored as `<br>` (a table row is one line),
      // the same key as outside tables (M206 34번).
      e.preventDefault();
      e.stopPropagation();
      if (c.rich) document.execCommand('insertLineBreak');
      else insertCellText(c.el, '\n');
      return;
    }
    if (isColorChordKey(e)) {
      e.preventDefault();
      e.stopPropagation();
      openColorPick(c.el);
      return;
    }
    if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      e.stopPropagation();
      boldInCell(c.el, c.rich);
      return;
    }
    if (e.key === 'Tab') {
      const step = e.shiftKey ? -1 : 1;
      const i = c.row * cols + c.col + step;
      if (i >= 0 && i < rows * cols) next = { row: Math.floor(i / cols), col: i % cols };
    } else if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const up = e.key === 'ArrowUp' || (e.key === 'Enter' && mod);
      if (e.key !== 'Enter') {
        // ↑ / ↓ move between the cell's own lines first; from its first / last line, to the next cell.
        if (e.shiftKey || e.altKey || mod || !onEdgeLine(c.el, up)) return;
      }
      const row = c.row + (up ? -1 : 1);
      if (row >= 0 && row < rows) next = { row, col: c.col };
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      // Inside the text the caret moves as usual; from its start / end, to the next cell.
      if (e.shiftKey || e.altKey || mod) return;
      const right = e.key === 'ArrowRight';
      const caret = caretOffset(c.el);
      const length = cellText(c.el).replace(/\n$/, '').length; // the extra one after a last line break
      if (caret === null || (right ? caret < length : caret > 0)) return;
      const col = c.col + (right ? 1 : -1);
      if (col < 0 || col >= cols) return;
      next = { row: c.row, col, atStart: right };
    } else return;
    e.preventDefault();
    e.stopPropagation();
    finishCellEdit(true, next);
  };
  const onCellBlur = () => finishCellEdit(true);
  // Cells copied from a spreadsheet go into this cell and the ones right of and below it,
  // as in Excel (P-23); one cell's text is pasted as text.
  const onCellPaste = (e: ClipboardEvent) => {
    const c = cellEdit.current;
    if (!c) return;
    const values = parseTsv(e.clipboardData?.getData('text/plain') ?? '');
    if (!values) {
      if (c.rich) pastePlain(e);
      return;
    }
    e.preventDefault();
    finishCellEdit(false);
    pasteCells(c.from, c.row, c.col, values);
  };
  /** Writes `values` into the table at `from` from cell (row, col) on, then selects them. */
  const pasteCells = (from: number, row: number, col: number, values: string[][]) => {
    const block = blocks.find((b) => b.from === from);
    const source = block && text.slice(block.from, block.to);
    const out = source !== undefined ? pasteTableCells(source, row, col, values) : null;
    if (!block || out === null) return;
    if (out !== source) apply({ from: block.from, to: block.to, insert: out });
    const b = { row: row + values.length - 1, col: col + values[0].length - 1 };
    setCellRange({ from, a: { row, col }, b });
  };

  /** Shows the R / G / B buttons next to the selected text (or the caret). */
  const openColorPick = (el: HTMLElement) => {
    const offsets = selectionOffsets(el);
    const sel = window.getSelection();
    let rect: DOMRect | null = sel && sel.rangeCount && offsets ? sel.getRangeAt(0).getBoundingClientRect() : null;
    if (!rect || (!rect.width && !rect.height)) rect = offsets ? caretRect(el, offsets[1]) : null;
    rect ??= el.getBoundingClientRect();
    colorChord.current = true;
    setColorPick(colorPickPlace(rect));
  };
  const closeColorPick = () => {
    colorChord.current = false;
    setColorPick(null);
  };
  const pickColor = (color: TextColor | null) => {
    const c = cellEdit.current;
    closeColorPick();
    if (c) colorInCell(c.el, c.rich, color);
  };
  useEffect(() => {
    cellHandlers.current = { key: onCellKey, blur: onCellBlur, paste: onCellPaste, pasteCells };
  });

  /** Row / column changes from the right-click menu. */
  const tableOp = (op: TableOp) => {
    const t = menu?.table;
    if (!t) return;
    finishCellEdit(true);
    // The cells move: what was selected is not there any more.
    setCellRange(null);
    const source = text.slice(t.from, t.to);
    const [top, bottom] = t.rows;
    const [left, right] = t.cols;
    const out =
      op === 'rowAbove'
        ? insertTableRow(source, Math.max(1, top))
        : op === 'rowBelow'
          ? insertTableRow(source, bottom + 1)
          : op === 'colLeft'
            ? insertTableColumn(source, left)
            : op === 'colRight'
              ? insertTableColumn(source, right + 1)
              : op === 'deleteRow'
                ? deleteTableRows(source, top, bottom)
                : deleteTableColumns(source, left, right);
    if (out !== null) replace(t.from, t.to, out);
  };

  /** Dragging a column's right edge sets its width (P-18). */
  const onPointerDown = (e: React.PointerEvent) => {
    cellDrag.current = null;
    if (e.button !== 0) return;
    const edge = resizeEdgeAt(e.target, e.clientX);
    const blockEl = edge?.table.closest<HTMLElement>('[data-table][data-from]');
    const n = blockEl ? tableIndex.get(Number(blockEl.dataset.from)) : undefined;
    if (edge && n !== undefined) {
      // No text selection, no editing: pointerdown's default also starts the mouse events.
      e.preventDefault();
      finishCellEdit(true);
      setCellRange(null);
      skipClick.current = true;
      dragColumnEdge(edge.table, edge.col, e.clientX, (widths) => saveColumnWidths(imageBase.docPath, n, widths));
      return;
    }
    const cell = cellOf(e.target);
    const pos = cell && cellPosition(cell);
    if (!cell || !pos) {
      setCellRange(null);
      return;
    }
    const from = tableFromOf(cell);
    if (e.shiftKey) {
      // Shift+click: from the cell being edited (or the selection's first cell) to this one.
      const c = cellEdit.current;
      const anchor = c && c.from === from ? { row: c.row, col: c.col } : cellRange?.from === from ? cellRange.a : null;
      if (anchor) {
        e.preventDefault();
        finishCellEdit(true);
        setCellRange({ from, a: anchor, b: pos });
        // The click comes after the button is released, which may be well after this press.
        skipClick.current = true;
        window.addEventListener('pointerup', ignoreNextClick, { once: true });
        return;
      }
    }
    setCellRange(null);
    cellDrag.current = { from, a: pos, ranging: false };
    window.addEventListener(
      'pointerup',
      () => {
        if (cellDrag.current?.ranging) ignoreNextClick();
        cellDrag.current = null;
      },
      { once: true },
    );
  };
  /** The click that ends a drag (it may land elsewhere, or not come at all). */
  const ignoreNextClick = () => {
    skipClick.current = true;
    window.setTimeout(() => (skipClick.current = false), 0);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const article = articleRef.current;
    if (article && !e.buttons) article.classList.toggle('column-edge', !!resizeEdgeAt(e.target, e.clientX));
    const drag = cellDrag.current;
    if (!drag || !(e.buttons & 1)) return;
    const cell = cellOf(e.target);
    const pos = cell && tableFromOf(cell) === drag.from ? cellPosition(cell) : null;
    if (!pos) return;
    if (!drag.ranging) {
      if (pos.row === drag.a.row && pos.col === drag.a.col) return; // still selecting text in the cell
      drag.ranging = true;
      finishCellEdit(true);
    }
    window.getSelection()?.removeAllRanges();
    setCellRange((r) => (r && r.b.row === pos.row && r.b.col === pos.col ? r : { from: drag.from, a: drag.a, b: pos }));
  };

  // While cells are selected: Ctrl+C copies them, Esc or a press outside the Preview clears them.
  useEffect(() => {
    if (!cellRange) return;
    const onKey = (e: KeyboardEvent) => {
      if (isEditableTarget(document.activeElement)) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        setCellRange(null);
      } else if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.code === 'KeyC' || e.key === 'c')) {
        const article = articleRef.current;
        if (!article) return;
        e.preventDefault();
        e.stopPropagation();
        void copyCellRange(article, cellRange);
      }
    };
    const onDown = (e: PointerEvent) => {
      if (!articleRef.current?.contains(e.target as Node)) setCellRange(null);
    };
    // Ctrl+V: cells from a spreadsheet go in from the selection's top-left cell (P-23);
    // one cell's text goes into every selected cell, as in Excel.
    const onPaste = (e: ClipboardEvent) => {
      if (isEditableTarget(document.activeElement)) return;
      const raw = e.clipboardData?.getData('text/plain') ?? '';
      if (!raw) return;
      e.preventDefault();
      const r = cellRect(cellRange.a, cellRange.b);
      const one = raw.replace(/\r?\n$/, '');
      const values =
        parseTsv(raw) ??
        Array.from({ length: r.bottom - r.top + 1 }, () => Array<string>(r.right - r.left + 1).fill(one));
      cellHandlers.current.pasteCells(cellRange.from, r.top, r.left, values);
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('paste', onPaste, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('paste', onPaste, true);
    };
  }, [cellRange]);

  useEffect(() => {
    const article = articleRef.current;
    if (!article) return;
    showLocalImages(article, imageBase);
    for (const el of article.querySelectorAll<HTMLElement>('[data-table][data-from]')) {
      const table = el.querySelector<HTMLTableElement>(':scope > table');
      const n = tableIndex.get(Number(el.dataset.from));
      if (table && n !== undefined) applyColumnWidths(table, loadColumnWidths(imageBase.docPath, n));
    }
    for (const el of article.querySelectorAll('.cell-selected')) el.classList.remove('cell-selected');
    const selTable =
      cellRange && article.querySelector<HTMLTableElement>(`[data-table][data-from="${cellRange.from}"] > table`);
    if (cellRange && selTable) {
      const r = cellRect(cellRange.a, cellRange.b);
      for (let row = r.top; row <= r.bottom; row++)
        for (let col = r.left; col <= r.right; col++) cellAt(selTable, row, col)?.classList.add('cell-selected');
    }
    article.classList.toggle('cells-selecting', !!cellRange);
    // After an edit moved to the next cell (Tab / Enter), that cell is edited once redrawn.
    const next = pendingCell.current;
    pendingCell.current = null;
    if (next) {
      const table = article.querySelector<HTMLTableElement>(`[data-table][data-from="${next.from}"] > table`);
      const cell = table && cellAt(table, next.row, next.col);
      if (cell) startCellEdit(cell, next.atStart);
    }
  });

  useImperativeHandle(handle, () => ({
    flush: () => {
      finishCellEdit(true);
      editorRef.current?.commit();
      setEditing(null);
    },
  }));

  const apply = (edit: TextEdit | null) => {
    if (!edit) return;
    lastEdit.current = { base: text, edit };
    onEdit(edit);
  };
  const saveSection = (s: { from: number; to: number }, initial: string, final: string) =>
    apply(sectionEdit(text, s.from, s.to, initial, final));
  /** A callout is edited without its `> ` prefixes and marker (P-14), which are put back. */
  const saveCallout = (b: { from: number; to: number }, initial: string, final: string) => {
    const callout = parseCalloutSource(text.slice(b.from, b.to));
    if (!callout) return;
    const out = final.trim() ? buildCallout(callout, final) : '';
    apply(blockEdit(text, b.from, b.to, buildCallout(callout, initial), out));
  };

  const appendCommit = (initial: string, final: string) => {
    const edit = blockEdit(text, text.length, text.length, initial, final);
    if (!edit || !edit.insert) return;
    // Separate the new block from the existing text by one blank line.
    const sep = !text.trim() ? '' : text.endsWith('\n\n') ? '' : text.endsWith('\n') ? '\n' : '\n\n';
    onEdit({ from: text.length, to: text.length, insert: sep + edit.insert + '\n' });
  };

  /** "표 복사": the table's markdown, with the cell being edited as it is now. */
  const copyWholeTable = async (button: HTMLButtonElement) => {
    const blockEl = button.closest<HTMLElement>('[data-table][data-from]');
    const block = blockEl && blocks.find((b) => b.from === Number(blockEl.dataset.from));
    if (!block) return;
    let source = text.slice(block.from, block.to);
    const c = cellEdit.current;
    if (c && c.from === block.from) {
      const value = cellValue(c);
      if (value !== c.shown) source = setTableCell(source, c.row, c.col, value) ?? source;
    }
    const ok = await copyTable(source.replace(/\s+$/, ''));
    button.textContent = ok ? '복사됨 ✓' : '복사 실패';
    window.setTimeout(() => (button.textContent = '표 복사'), 1500);
  };

  // Links open in the system browser; never navigate the app window.
  const onClick = (e: React.MouseEvent) => {
    if (skipClick.current) {
      skipClick.current = false;
      return;
    }
    const copyButton = (e.target as Element).closest<HTMLButtonElement>('.table-copy-btn');
    if (copyButton) {
      void copyWholeTable(copyButton);
      return;
    }
    const colorButton = (e.target as Element).closest<HTMLElement>('.callout-color-btn');
    if (colorButton) {
      const el = colorButton.closest<HTMLElement>('[data-block][data-from]');
      const block = blocks.find((b) => b.from === Number(el?.dataset.from));
      const r = colorButton.getBoundingClientRect();
      if (block) openMenu(r.left, r.bottom + 4, [], block);
      return;
    }
    const toggle = (e.target as Element).closest<HTMLElement>('.fold-toggle');
    if (toggle) {
      const from = Number(toggle.closest<HTMLElement>('[data-block][data-from]')?.dataset.from);
      const heading = fold?.headings.get(from);
      if (heading) onToggleFold?.(heading.key);
      return;
    }
    const link = (e.target as Element).closest('a[href]');
    if (!link) {
      const cell = (e.target as Element).closest<HTMLTableCellElement>(
        '[data-table][data-from] > table th, [data-table][data-from] > table td',
      );
      if (cell?.isConnected && !editing) startCellEdit(cell);
      return;
    }
    e.preventDefault();
    const href = link.getAttribute('href')!;
    if (/^https?:\/\//i.test(href)) void openExternal(href);
  };

  /** The element of what a press on `target` would edit, and its kind. */
  const editTargetOf = (target: Element): { el: HTMLElement; kind: Editing['kind'] } | null => {
    const calloutEl = target.closest('.callout')?.closest<HTMLElement>('[data-block][data-from]');
    if (calloutEl) return { el: calloutEl, kind: 'callout' };
    const sectionEl = target.closest<HTMLElement>('[data-section][data-section-from]');
    return sectionEl ? { el: sectionEl, kind: 'section' } : null;
  };
  const fromOf = (el: HTMLElement) => Number(el.dataset.sectionFrom ?? el.dataset.from);

  // A click (press and release in place) edits the section (or callout) with the caret
  // where it was clicked. It is the one pressed: the press closes an open editor first,
  // which may change the text and move what is below it.
  const onMouseDown = (e: React.MouseEvent) => {
    pressed.current = null;
    const target = e.target as Element;
    // The cell being edited keeps the focus (a blur would end its edit and hide the button).
    if (target.closest('.table-copy-btn')) {
      e.preventDefault();
      return;
    }
    if (e.button !== 0 || target.closest('a[href], .editing, input, button, [data-table]')) return;
    const hit = editTargetOf(target);
    if (!hit) return;
    const r = hit.el.getBoundingClientRect();
    pressed.current = {
      x: e.clientX,
      y: e.clientY,
      rel: { x: e.clientX - r.left, y: e.clientY - r.top },
      height: r.height,
      kind: hit.kind,
      from: fromOf(hit.el),
      base: text,
    };
  };
  const onMouseUp = (e: React.MouseEvent) => {
    const start = pressed.current;
    pressed.current = null;
    if (!start || e.button !== 0 || e.detail > 1) return;
    // Dragging selects text (to copy it) instead.
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 4) return;
    // The press closed an editor whose edit changed the text: what was pressed may have moved.
    let from = start.from;
    const last = lastEdit.current;
    if (start.base !== text && last?.base === start.base && from >= last.edit.to) {
      from += last.edit.insert.length - (last.edit.to - last.edit.from);
    }
    const found: { from: number; to: number } | undefined =
      start.kind === 'section' ? sections.find((s) => s.from === from) : blocks.find((b) => b.from === from);
    if (!found || found.from < 0) return;
    const shown =
      start.kind === 'section'
        ? articleRef.current?.querySelector(`[data-section][data-section-from="${found.from}"]:not(.editing)`)
        : null;
    // Relative to what was clicked, so the caret lands right even if the page moved meanwhile.
    setEditing({
      kind: start.kind,
      from: found.from,
      to: found.to,
      caret: start.rel,
      height: start.height,
      snapshot: shown?.innerHTML,
    });
  };

  // Callouts: right-click menu and the 🎨 button (PRD P-14).
  const [menu, setMenu] = useState<
    | (BlockMenuState & {
        range: [number, number];
        target?: RenderedBlock;
        /** The table and the rows / columns acted on: the cell clicked, or the selected range. */
        table?: { from: number; to: number; rows: [number, number]; cols: [number, number] };
      })
    | null
  >(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  const openMenu = (x: number, y: number, selected: RenderedBlock[], target?: RenderedBlock) => {
    const group = selected.length > 1 ? selected : target ? [target] : [];
    const callout = target ? parseCalloutSource(text.slice(target.from, target.to)) : null;
    setMenu({
      x,
      y,
      wrapCount: selected.length,
      single: !!target && !callout,
      callout: !!callout,
      color: callout ? calloutColor(callout.type, callout.color) : undefined,
      range: group.length ? [group[0].from, group[group.length - 1].to] : [0, 0],
      target,
    });
  };
  /** Editable blocks touched by the text selection, in document order. */
  const selectedBlocks = () => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount || !articleRef.current) return [];
    const r = sel.getRangeAt(0);
    if (!articleRef.current.contains(r.commonAncestorContainer)) return [];
    const froms = [...articleRef.current.querySelectorAll<HTMLElement>('[data-block][data-from]')]
      .filter((el) => r.intersectsNode(el))
      .map((el) => Number(el.dataset.from));
    return blocks.filter((b) => froms.includes(b.from));
  };
  const onContextMenu = (e: React.MouseEvent) => {
    if (editing || (e.target as Element).closest('a[href], .editing')) return;
    const el = (e.target as Element).closest<HTMLElement>('[data-block][data-from]');
    const target = el ? blocks.find((b) => b.from === Number(el.dataset.from)) : undefined;
    const cell = (e.target as Element).closest<HTMLTableCellElement>('th, td');
    const pos = cell && target && el?.hasAttribute('data-table') ? cellPosition(cell) : null;
    if (pos && target) {
      e.preventDefault();
      const columns = cell!.closest('table')!.rows[0]?.cells.length ?? 0;
      // A right-click inside the selected cells acts on all their rows / columns (M206 43번);
      // outside them, on the cell clicked (the selection goes, as in Excel).
      const r = cellRange?.from === target.from ? cellRange : null;
      const rows: [number, number] = r ? [Math.min(r.a.row, r.b.row), Math.max(r.a.row, r.b.row)] : [0, -1];
      const cols: [number, number] = r ? [Math.min(r.a.col, r.b.col), Math.max(r.a.col, r.b.col)] : [0, -1];
      const inside = pos.row >= rows[0] && pos.row <= rows[1] && pos.col >= cols[0] && pos.col <= cols[1];
      if (!inside) {
        if (cellRange) setCellRange(null);
        rows[0] = rows[1] = pos.row;
        cols[0] = cols[1] = pos.col;
      }
      const columnCount = cols[1] - cols[0] + 1;
      setMenu({
        x: e.clientX,
        y: e.clientY,
        wrapCount: 0,
        single: false,
        callout: false,
        range: [target.from, target.to],
        table: { from: target.from, to: target.to, rows, cols },
        tableInfo: {
          header: rows[0] === 0,
          rows: rows[1] - Math.max(1, rows[0]) + 1,
          columns: columnCount < columns ? columnCount : 0,
        },
      });
      return;
    }
    const selected = selectedBlocks();
    if (!target && selected.length < 2) return;
    e.preventDefault();
    openMenu(e.clientX, e.clientY, selected, target);
  };
  const replace = (from: number, to: number, insert: string | null) => {
    if (insert === null || insert === text.slice(from, to)) return;
    onEdit({ from, to, insert });
  };
  const wrap = () => {
    if (!menu) return;
    const [from, to] = menu.range;
    replace(from, to, wrapInCallout(text.slice(from, to)));
  };
  const recolor = (color: CalloutColor) => {
    const t = menu?.target;
    if (t) replace(t.from, t.to, setCalloutColor(text.slice(t.from, t.to), color));
  };
  const unwrap = () => {
    const t = menu?.target;
    if (t) replace(t.from, t.to, unwrapCallout(text.slice(t.from, t.to)));
  };
  /** "/ " → 콜아웃 while editing: the block the caret is in becomes a callout. */
  const makeCallout = (
    save: (initial: string, final: string) => void,
    initial: string,
    current: string,
    blockIndex: number,
  ) => {
    editorRef.current?.cancel();
    setEditing(null);
    if (current.trim()) save(initial, wrapBlockInCallout(current.replace(/\s+$/, ''), blockIndex));
  };

  // Copying rendered text puts its markdown on the clipboard (UPDATE_NEEDS round 3, item 6).
  const onCopy = (e: React.ClipboardEvent) => {
    const md = articleRef.current && selectionMarkdown(articleRef.current, text, blocks);
    if (md === null || md === undefined) return;
    e.preventDefault();
    e.clipboardData.setData('text/plain', md);
  };

  const appending = editing !== null && editing.from === text.length && blocks.every((b) => b.from !== text.length);

  const renderBlock = (block: RenderedBlock, i: number) => {
    if (editing?.kind === 'callout' && editing.from === block.from) {
      const callout = parseCalloutSource(text.slice(block.from, block.to));
      if (callout) {
        const save = (initial: string, final: string) => saveCallout(block, initial, final);
        return (
          <div
            key={`edit-${block.from}`}
            data-block
            data-from={block.from}
            className="preview-sub editing callout-editing"
            data-color={calloutColor(callout.type, callout.color)}
            data-icon={calloutIcon(callout.type)}
          >
            <BlockEditor
              source={callout.inner}
              caret={editing.caret}
              holdHeight={editing.height}
              onCommit={save}
              onRequestClose={() => setEditing(null)}
              onMakeCallout={(initial, current, index) => makeCallout(save, initial, current, index)}
              handle={editorRef}
            />
          </div>
        );
      }
    }
    const editable = block.from >= 0;
    const heading = editable ? fold?.headings.get(block.from) : undefined;
    const hiddenCount = heading ? fold?.hiddenCount.get(block.from) : undefined;
    const folded = hiddenCount !== undefined;
    let html = heading ? withFoldButton(block.html, folded, headingText(block.html)) : block.html;
    if (editable && isCalloutHtml(html)) html = withColorButton(html);
    const table = editable && isTableHtml(html);
    if (table) html = withCopyButton(html);
    return (
      <div
        key={`${i}-${block.from}`}
        data-block
        data-table={table ? '' : undefined}
        title={
          table
            ? '셀을 클릭해서 편집 (Tab·Enter·방향키로 셀 이동) · 셀을 끌어 여러 칸 선택 → Ctrl+C로 복사 · 엑셀에서 복사한 칸은 셀에서 Ctrl+V · 오른쪽 클릭: 행·열 추가/삭제 (여러 칸 선택 중이면 그 행·열 모두) · 열 경계를 끌어 너비 조절'
            : undefined
        }
        data-from={editable ? block.from : undefined}
        data-to={editable ? block.to : undefined}
        data-folded={folded ? hiddenCount : undefined}
        className={`preview-sub${heading ? ' foldable' : ''}`}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  };

  const renderSection = (s: Section, i: number) => {
    if (s.from < 0) {
      return (
        <div key={`gen-${i}`} className="preview-block">
          {s.blocks.map(renderBlock)}
        </div>
      );
    }
    if (editing?.kind === 'section' && editing.from === s.from) {
      const save = (initial: string, final: string) => saveSection(s, initial, final);
      return (
        <div key={`edit-${s.from}`} data-section data-section-from={s.from} className="preview-block editing">
          <BlockEditor
            source={text.slice(s.from, s.to)}
            caret={editing.caret}
            holdHeight={editing.height}
            placeholder={editing.snapshot}
            onCommit={save}
            onRequestClose={() => setEditing(null)}
            onMakeCallout={(initial, current, index) => makeCallout(save, initial, current, index)}
            handle={editorRef}
            tableWidths={s.blocks.flatMap((b) => {
              const n = tableIndex.get(b.from);
              if (n === undefined) return [];
              const widths = loadColumnWidths(imageBase.docPath, n);
              const columns = tableCells(text.slice(b.from, b.to))?.[0]?.length;
              return [widths && widths.length === columns ? widths : null];
            })}
          />
        </div>
      );
    }
    return (
      <div
        key={`${i}-${s.from}`}
        data-section
        data-section-from={s.from}
        className="preview-block editable"
        title="클릭해서 편집"
      >
        {s.blocks.map(renderBlock)}
      </div>
    );
  };

  return (
    <>
      <article
        className="markdown-body"
        ref={articleRef}
        onClick={onClick}
        onMouseDown={onMouseDown}
        onMouseUp={onMouseUp}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onCopy={onCopy}
        onContextMenu={onContextMenu}
      >
        {sections.length === 0 && !editing && (
          <p
            className="preview-empty"
            onClick={appendable ? () => setEditing({ kind: 'section', from: text.length, to: text.length }) : undefined}
          >
            {appendable ? '빈 문서입니다. 클릭해서 쓰기 시작하세요.' : '(내용 없음)'}
          </p>
        )}
        {sections.map(renderSection)}
        {appending && (
          <div className="preview-block editing">
            <BlockEditor
              source=""
              onCommit={appendCommit}
              onRequestClose={() => setEditing(null)}
              onMakeCallout={(initial, current, index) => makeCallout(appendCommit, initial, current, index)}
              handle={editorRef}
            />
          </div>
        )}
      </article>
      {colorPick && (
        // The cell keeps the focus (a blur would end its edit).
        <ColorPick x={colorPick.x} y={colorPick.y} onPick={pickColor} />
      )}
      {menu && (
        <BlockMenu
          menu={menu}
          onWrap={wrap}
          onColor={recolor}
          onUnwrap={unwrap}
          onTable={tableOp}
          onClose={closeMenu}
        />
      )}
      {appendable && sections.length > 0 && (
        // Kept in place (hidden) while editing: removing it shortened the page and made it jump.
        <button
          className="preview-append"
          style={editing ? { visibility: 'hidden' } : undefined}
          aria-hidden={editing ? true : undefined}
          tabIndex={editing ? -1 : undefined}
          onClick={() => setEditing({ kind: 'section', from: text.length, to: text.length })}
        >
          + 끝에 블록 추가
        </button>
      )}
    </>
  );
}

/** Plain text of a heading's html (for the fold button's label). */
function headingText(html: string) {
  return html
    .replace(/<[^>]*>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();
}
