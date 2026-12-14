/**
 * Tables in the Preview (PRD P-17, P-18): where a rendered cell sits in its table, and
 * column widths set by dragging a column's right edge. Widths are a view setting: they are
 * kept by the app (per file and table), never written into the markdown.
 */

/** Row (0 = header) and column of a rendered `<th>` / `<td>`. */
export function cellPosition(cell: HTMLTableCellElement): { row: number; col: number } | null {
  const tr = cell.parentElement as HTMLTableRowElement | null;
  const table = cell.closest('table');
  if (!tr || !table) return null;
  const inHead = tr.parentElement?.tagName === 'THEAD';
  const bodyRows = [...table.querySelectorAll(':scope > tbody > tr')];
  const row = inHead ? 0 : bodyRows.indexOf(tr) + 1;
  if (!inHead && row === 0) return null;
  return { row, col: cell.cellIndex };
}

/** The rendered cell at a row and column of a table. */
export function cellAt(table: HTMLTableElement, row: number, col: number): HTMLTableCellElement | null {
  const tr =
    row === 0 ? table.querySelector(':scope > thead > tr') : table.querySelectorAll(':scope > tbody > tr')[row - 1];
  return ((tr as HTMLTableRowElement | undefined)?.cells[col] as HTMLTableCellElement | undefined) ?? null;
}

// ----- column widths ------------------------------------------------------------------------

const WIDTHS_KEY = 'markdownmap.tableWidths';
/** At most this many files keep their widths (the oldest are dropped). */
const MAX_FILES = 200;
const MIN_WIDTH = 40;

type Stored = Record<string, Record<string, number[]>>;

/** Unsaved files have no path: their widths are kept for this run only. */
const unsaved = new Map<string, number[]>();

function readStore(): Stored {
  try {
    const raw = localStorage.getItem(WIDTHS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? (parsed as Stored) : {};
  } catch {
    return {};
  }
}

export function loadColumnWidths(docPath: string | null, table: number): number[] | undefined {
  if (!docPath) return unsaved.get(String(table));
  const widths = readStore()[docPath]?.[String(table)];
  return Array.isArray(widths) && widths.every((w) => typeof w === 'number') ? widths : undefined;
}

export function saveColumnWidths(docPath: string | null, table: number, widths: number[]) {
  if (!docPath) {
    unsaved.set(String(table), widths);
    return;
  }
  const store = readStore();
  // Re-inserted last: the most recently changed file is the last key.
  const file = { ...store[docPath], [String(table)]: widths };
  delete store[docPath];
  store[docPath] = file;
  const paths = Object.keys(store);
  for (const old of paths.slice(0, Math.max(0, paths.length - MAX_FILES))) delete store[old];
  try {
    localStorage.setItem(WIDTHS_KEY, JSON.stringify(store));
  } catch {
    // Storage unavailable: the widths still apply until the table is redrawn.
  }
}

/** Sets the table's column widths (a `<colgroup>` and a fixed layout); none: natural widths. */
export function applyColumnWidths(table: HTMLTableElement, widths: number[] | undefined) {
  let group = table.querySelector<HTMLTableColElement>(':scope > colgroup');
  const columns = table.rows[0]?.cells.length ?? 0;
  if (!widths || widths.length !== columns) {
    group?.remove();
    table.style.removeProperty('table-layout');
    table.style.removeProperty('width');
    return;
  }
  if (!group) {
    group = document.createElement('colgroup');
    table.prepend(group);
  }
  while (group.children.length < columns) group.appendChild(document.createElement('col'));
  while (group.children.length > columns) group.lastElementChild!.remove();
  widths.forEach((w, i) => ((group.children[i] as HTMLElement).style.width = `${w}px`));
  table.style.tableLayout = 'fixed';
  table.style.width = `${widths.reduce((a, b) => a + b, 0)}px`;
}

/** How close (px) to a cell's right edge the pointer must be to drag the column. */
const EDGE = 5;

/** The column whose right edge is under the pointer, if any. */
export function resizeEdgeAt(
  target: EventTarget | null,
  clientX: number,
): { table: HTMLTableElement; col: number } | null {
  const cell = (target as Element | null)?.closest?.<HTMLTableCellElement>('th, td');
  const table = cell?.closest<HTMLTableElement>('[data-table] > table');
  if (!cell || !table) return null;
  const r = cell.getBoundingClientRect();
  if (clientX >= r.right - EDGE && clientX <= r.right + 1) return { table, col: cell.cellIndex };
  if (clientX <= r.left + EDGE && cell.cellIndex > 0) return { table, col: cell.cellIndex - 1 };
  return null;
}

/**
 * Drags the right edge of column `col` from `startX`; `onDone` gets the final widths.
 * The other columns keep their widths, so the table grows or shrinks.
 */
export function dragColumnEdge(
  table: HTMLTableElement,
  col: number,
  startX: number,
  onDone: (widths: number[]) => void,
) {
  const first = table.rows[0];
  if (!first) return;
  // Rounded up: a column even a fraction narrower than drawn would wrap its text.
  const start = [...first.cells].map((c) => Math.ceil(c.getBoundingClientRect().width));
  let widths = start;
  applyColumnWidths(table, widths);
  document.body.classList.add('resizing-columns');
  const onMove = (e: PointerEvent) => {
    widths = start.map((w, i) => (i === col ? Math.max(MIN_WIDTH, Math.round(w + e.clientX - startX)) : w));
    applyColumnWidths(table, widths);
  };
  const onUp = () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    document.body.classList.remove('resizing-columns');
    onDone(widths);
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
}
