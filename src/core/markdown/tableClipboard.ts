/**
 * Copying a range of table cells (PRD P-20): as tab-separated text and as an HTML table,
 * the two forms Excel, Google Sheets and Word take when pasting.
 */

export interface CellPos {
  row: number;
  col: number;
}

/** The rectangle spanned by two cells: its top-left and bottom-right corners. */
export function cellRect(a: CellPos, b: CellPos): { top: number; left: number; bottom: number; right: number } {
  return {
    top: Math.min(a.row, b.row),
    left: Math.min(a.col, b.col),
    bottom: Math.max(a.row, b.row),
    right: Math.max(a.col, b.col),
  };
}

/**
 * Tab-separated rows. A cell with a tab, line break or quote is quoted (its quotes
 * doubled), which spreadsheets read as one cell with lines in it.
 */
export function toTsv(rows: string[][]): string {
  return rows
    .map((cells) => cells.map((c) => (/[\t\n\r"]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join('\t'))
    .join('\n');
}

/**
 * An HTML table of rendered cells (their inner HTML). A `<br>` stays inside its cell in
 * Excel only with `mso-data-placement:same-cell`; other programs ignore that style.
 */
export function toHtmlTable(rows: string[][], header: boolean): string {
  const body = rows
    .map((cells, i) => {
      const tag = header && i === 0 ? 'th' : 'td';
      const inner = cells
        .map((c) => `<${tag}>${c.replace(/<br\s*\/?>/gi, '<br style="mso-data-placement:same-cell">')}</${tag}>`)
        .join('');
      return `<tr>${inner}</tr>`;
    })
    .join('');
  return `<table>${body}</table>`;
}

/**
 * Cells copied from a spreadsheet (PRD P-23): tab-separated rows, a quoted cell may hold
 * tabs, line breaks and doubled quotes. Rows are padded to the widest one; the line break
 * after the last row is not a row. A single cell (no tab, no line break) is null: it is
 * pasted into a cell as text.
 */
export function parseTsv(text: string): string[][] | null {
  const src = text.replace(/\r\n?/g, '\n').replace(/\n$/, '');
  if (!/[\t\n]/.test(src)) return null;
  const rows: string[][] = [];
  let row: string[] = [];
  let i = 0;
  for (;;) {
    let cell = '';
    if (src[i] === '"') {
      // Quoted: up to the closing quote; "" is a quote.
      i++;
      while (i < src.length) {
        if (src[i] === '"') {
          if (src[i + 1] === '"') {
            cell += '"';
            i += 2;
            continue;
          }
          i++;
          break;
        }
        cell += src[i++];
      }
    }
    while (i < src.length && src[i] !== '\t' && src[i] !== '\n') cell += src[i++];
    row.push(cell);
    if (i >= src.length) break;
    if (src[i++] === '\n') {
      rows.push(row);
      row = [];
    }
  }
  rows.push(row);
  const width = Math.max(...rows.map((r) => r.length));
  for (const r of rows) while (r.length < width) r.push('');
  return rows;
}
