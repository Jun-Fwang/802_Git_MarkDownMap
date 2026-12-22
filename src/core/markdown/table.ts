/**
 * Editing a GFM table in its markdown source (PRD P-17): the Preview edits a table's cells
 * in place, and adds or removes rows and columns. Only the lines that change are rewritten,
 * so the rest of the table keeps the spacing it was written with (P-9).
 *
 * Rows are numbered as shown: 0 is the header, 1… the body rows (the delimiter line
 * `| --- |` is not a row). Columns come from the delimiter line.
 */

interface Row {
  indent: string;
  /** The line starts / ends with a pipe. */
  lead: boolean;
  trail: boolean;
  /** Cell sources, trimmed. */
  cells: string[];
}

/** Splits one table line at its unescaped pipes. */
function parseRow(line: string): Row {
  const indent = /^\s*/.exec(line)![0];
  let body = line.slice(indent.length).replace(/\s+$/, '');
  const lead = body.startsWith('|');
  if (lead) body = body.slice(1);
  const trail = /(^|[^\\])\|$/.test(body);
  if (trail) body = body.slice(0, -1);
  const cells: string[] = [];
  let cell = '';
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === '\\' && i + 1 < body.length) {
      cell += c + body[i + 1];
      i++;
    } else if (c === '|') {
      cells.push(cell.trim());
      cell = '';
    } else cell += c;
  }
  cells.push(cell.trim());
  return { indent, lead, trail, cells };
}

function formatRow(row: Row): string {
  // Without outer pipes an empty first or last cell would vanish: add them then.
  const pipes = row.lead || row.trail || row.cells[0] === '' || row.cells[row.cells.length - 1] === '';
  const inner = row.cells.join(' | ');
  return pipes ? `${row.indent}| ${inner} |` : `${row.indent}${inner}`;
}

interface Table {
  lines: string[];
  /** Line break used by the source. */
  eol: string;
  /** Trailing line break(s) of the source, kept as they were. */
  end: string;
  columns: number;
}

function parseTable(source: string): Table | null {
  const end = /(\r?\n)*$/.exec(source)![0];
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const lines = source.slice(0, source.length - end.length).split(/\r?\n/);
  if (lines.length < 2) return null;
  const delimiter = parseRow(lines[1]);
  if (!delimiter.cells.every((c) => /^:?-+:?$/.test(c))) return null;
  return { lines, eol, end, columns: delimiter.cells.length };
}

const lineOf = (row: number) => (row === 0 ? 0 : row + 1);

const build = (t: Table) => t.lines.join(t.eol) + t.end;

/**
 * A cell's text as it may be stored: one line, its pipes escaped. A table row is one
 * line, so a line break inside the cell (Ctrl+Enter) is stored as `<br>`, which GFM
 * viewers show as a line break.
 */
export function escapeCell(value: string): string {
  const lines = value.split(/\r?\n/).map((line) => (line.trim() ? line : ''));
  while (lines.length && !lines[0]) lines.shift();
  while (lines.length && !lines[lines.length - 1]) lines.pop();
  return (
    lines
      // A table cell drops spaces at its edges (and at a line's edges after `<br>`):
      // keep the ones typed there as `&nbsp;`, which every viewer shows.
      .map((line) => line.replace(/^[ \t]+|[ \t]+$/g, (s) => '&nbsp;'.repeat(s.length)))
      .join('<br>')
      .replace(/(?<!\\)\|/g, '\\|')
  );
}

/** A cell's source as it is edited: its `<br>`s as line breaks and `&nbsp;`s as spaces. */
export function cellEditText(raw: string): string {
  return raw.replace(/<br\s*\/?>/gi, '\n').replace(/&nbsp;|&#160;|&#xa0;/gi, ' ');
}

/** Every cell's markdown source, row by row (rows padded / cut to the column count). */
export function tableCells(source: string): string[][] | null {
  const t = parseTable(source);
  if (!t) return null;
  return t.lines
    .filter((_, i) => i !== 1)
    .map((line) => {
      const cells = parseRow(line).cells.slice(0, t.columns);
      while (cells.length < t.columns) cells.push('');
      return cells;
    });
}

/** The table with one cell changed (null: not a table, or no such cell). */
export function setTableCell(source: string, row: number, col: number, value: string): string | null {
  const t = parseTable(source);
  const index = lineOf(row);
  if (!t || row < 0 || index >= t.lines.length || col < 0 || col >= t.columns) return null;
  const r = parseRow(t.lines[index]);
  while (r.cells.length < t.columns) r.cells.push('');
  const cell = escapeCell(value);
  if (r.cells[col] === cell) return source;
  r.cells[col] = cell;
  t.lines[index] = formatRow(r);
  return build(t);
}

/** An empty body row inserted so that it becomes row `at` (1 … body rows + 1). */
export function insertTableRow(source: string, at: number): string | null {
  const t = parseTable(source);
  if (!t || at < 1 || lineOf(at) > t.lines.length) return null;
  const header = parseRow(t.lines[0]);
  t.lines.splice(lineOf(at), 0, formatRow({ ...header, cells: Array<string>(t.columns).fill('') }));
  return build(t);
}

/** The table without body row `row` (the header cannot be removed). */
export function deleteTableRow(source: string, row: number): string | null {
  return deleteTableRows(source, row, row);
}

/**
 * Rows `first` … `last` deleted (several cells selected, M206 43번). The header row stays:
 * a range starting at it deletes from the first body row. Null when no body row is in it.
 */
export function deleteTableRows(source: string, first: number, last: number): string | null {
  const t = parseTable(source);
  const from = Math.max(1, first);
  if (!t || last < from || lineOf(from) >= t.lines.length) return null;
  t.lines.splice(lineOf(from), Math.min(last, t.lines.length - 2) - from + 1);
  return build(t);
}

/** Rewrites every line with its cells changed by `change` (the delimiter line too). */
function changeColumns(t: Table, change: (cells: string[], delimiter: boolean) => void) {
  t.lines = t.lines.map((line, i) => {
    const r = parseRow(line);
    r.cells = r.cells.slice(0, t.columns);
    while (r.cells.length < t.columns) r.cells.push(i === 1 ? '---' : '');
    change(r.cells, i === 1);
    return formatRow(r);
  });
  return build(t);
}

/** An empty column inserted so that it becomes column `at` (0 … columns). */
export function insertTableColumn(source: string, at: number): string | null {
  const t = parseTable(source);
  if (!t || at < 0 || at > t.columns) return null;
  return changeColumns(t, (cells, delimiter) => cells.splice(at, 0, delimiter ? '---' : ''));
}

/**
 * Cells pasted from a spreadsheet (PRD P-23) into the table from cell (`row`, `col`) on,
 * right and down, over what is there; rows and columns are added at the end as needed.
 * Null: not a table, or no such cell.
 */
export function pasteTableCells(source: string, row: number, col: number, values: string[][]): string | null {
  let out = source;
  const cells = tableCells(out);
  if (!cells || row < 0 || row >= cells.length || col < 0 || col >= cells[0].length) return null;
  const width = Math.max(0, ...values.map((r) => r.length));
  for (let c = cells[0].length; c < col + width; c++) out = insertTableColumn(out, c) ?? out;
  for (let r = cells.length; r < row + values.length; r++) out = insertTableRow(out, r) ?? out;
  values.forEach((cellsOfRow, r) =>
    cellsOfRow.forEach((value, c) => (out = setTableCell(out, row + r, col + c, value) ?? out)),
  );
  return out;
}

/** The table without column `col` (the last column cannot be removed). */
export function deleteTableColumn(source: string, col: number): string | null {
  return deleteTableColumns(source, col, col);
}

/** Columns `first` … `last` deleted. Null when that would leave no column, or none is in it. */
export function deleteTableColumns(source: string, first: number, last: number): string | null {
  const t = parseTable(source);
  if (!t || first < 0 || last < first || first >= t.columns) return null;
  const count = Math.min(last, t.columns - 1) - first + 1;
  if (count >= t.columns) return null;
  return changeColumns(t, (cells) => cells.splice(first, count));
}

/** A delimiter cell's alignment, the way two writings of the same line compare equal. */
const alignment = (cell: string) => (cell.startsWith(':') ? 'l' : '') + (cell.endsWith(':') ? 'r' : '');
const ALIGNED: Record<string, string> = { '': '---', l: ':---', r: '---:', lr: ':---:' };

/**
 * A table edited by the section editor (PRD P-9): the editor writes the whole table again,
 * padded to its widest cells. `initial` is its writing of `original` before the edit, `final`
 * after it. Rows equal in `initial` and `final` (matched in order) keep their line from
 * `original`; the others are written plainly (`| a | b |`). Null when `original` and
 * `initial` do not have the same rows (they cannot be matched line by line).
 */
export function mergeTableEdit(original: string, initial: string, final: string): string | null {
  const o = parseTable(original);
  const a = parseTable(initial);
  const b = parseTable(final);
  if (!o || !a || !b || o.lines.length !== a.lines.length) return null;
  const key = (line: string, i: number) => {
    const cells = parseRow(line).cells;
    return (i === 1 ? cells.map(alignment) : cells).join('\u0000');
  };
  const ka = a.lines.map(key);
  const kb = b.lines.map(key);
  const n = ka.length;
  const m = kb.length;
  const lcs = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      lcs[i][j] =
        ka[i] === kb[j] && (i === 1) === (j === 1) ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
  const keep = new Array<number>(m).fill(-1);
  for (let i = 0, j = 0; i < n && j < m;) {
    if (ka[i] === kb[j] && (i === 1) === (j === 1)) {
      keep[j] = i;
      i++;
      j++;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) i++;
    else j++;
  }
  const style = parseRow(o.lines[0]);
  const lines = b.lines.map((line, j) => {
    if (keep[j] >= 0) return o.lines[keep[j]];
    const cells = parseRow(line).cells;
    return formatRow({
      indent: style.indent,
      lead: style.lead,
      trail: style.trail,
      cells: j === 1 ? cells.map((c) => ALIGNED[alignment(c)]) : cells,
    });
  });
  return lines.join(o.eol) + o.end;
}
