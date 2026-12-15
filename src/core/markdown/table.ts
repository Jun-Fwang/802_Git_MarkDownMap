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
  const t = parseTable(source);
  if (!t || row < 1 || lineOf(row) >= t.lines.length) return null;
  t.lines.splice(lineOf(row), 1);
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

/** The table without column `col` (the last column cannot be removed). */
export function deleteTableColumn(source: string, col: number): string | null {
  const t = parseTable(source);
  if (!t || t.columns < 2 || col < 0 || col >= t.columns) return null;
  return changeColumns(t, (cells) => cells.splice(col, 1));
}
