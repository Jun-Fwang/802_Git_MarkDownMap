import { hardbreakSchema } from '@milkdown/kit/preset/commonmark';
import type { Node as PmNode } from '@milkdown/kit/prose/model';
import type { EditorView } from '@milkdown/kit/prose/view';
import { $markSchema, $remark } from '@milkdown/kit/utils';
import { remarkColorSpans } from '../../core/markdown/colorTree';
import { parseTsv } from '../../core/markdown/tableClipboard';
import { COLOR_VALUES, TEXT_COLORS, type TextColor } from '../../core/markdown/textColor';

/**
 * Text colour and `<br>` in the section editor (PRD P-19, P-21): what the table cells do,
 * outside tables too. Colour spans are shown in colour instead of as their tags.
 */

const asColor = (value: unknown): TextColor =>
  (TEXT_COLORS as unknown[]).includes(value) ? (value as TextColor) : 'red';

/** Markdown `<span style="color:…">` ↔ the `textColor` tree node (colorTree.ts). */
const remarkTextColor = $remark('remarkTextColor', () => remarkColorSpans);

/** The editor's colour mark. */
export const textColorSchema = $markSchema('textColor', () => ({
  attrs: { color: { default: 'red', validate: 'string' } },
  parseDOM: [
    {
      tag: 'span[data-text-color]',
      getAttrs: (dom) => ({ color: asColor((dom as HTMLElement).dataset.textColor) }),
    },
  ],
  toDOM: (mark) => {
    const color = asColor(mark.attrs.color);
    return ['span', { 'data-text-color': color, style: `color: ${COLOR_VALUES[color]}` }, 0];
  },
  parseMarkdown: {
    match: (node) => node.type === 'textColor',
    runner: (state, node, markType) => {
      state.openMark(markType, { color: asColor((node.data as { color?: unknown } | undefined)?.color) });
      state.next(node.children);
      state.closeMark(markType);
    },
  },
  toMarkdown: {
    match: (mark) => mark.type.name === 'textColor',
    runner: (state, mark) => {
      state.withMark(mark, 'textColor', undefined, { data: { color: asColor(mark.attrs.color) } });
    },
  },
}));

/**
 * Line breaks remember whether they were written as `<br>`, and are written back that
 * way: the document's own `<br>` stays, and one in a table cell must be `<br>`.
 */
const hardbreakHtml = hardbreakSchema.extendSchema((prev) => (ctx) => {
  const base = prev(ctx);
  return {
    ...base,
    attrs: { ...base.attrs, html: { default: false, validate: 'boolean' } },
    parseMarkdown: {
      match: base.parseMarkdown.match,
      runner: (state, node, type) => {
        const data = node.data as { isInline?: boolean; html?: boolean } | undefined;
        state.addNode(type, { isInline: Boolean(data?.isInline), html: Boolean(data?.html) });
      },
    },
    toMarkdown: {
      match: base.toMarkdown.match,
      runner: (state, node) => {
        if (node.attrs.html) state.addNode('html', undefined, '<br>');
        else base.toMarkdown.runner(state, node);
      },
    },
  };
});

export const colorPlugins = [remarkTextColor, textColorSchema, hardbreakHtml].flat();

/** Gives the selection a colour (null: takes it away); with nothing selected, the next typing. */
export function colorSelection(view: EditorView, color: TextColor | null) {
  const type = view.state.schema.marks.textColor;
  if (!type) return;
  const { from, to, empty } = view.state.selection;
  const tr = view.state.tr;
  if (empty) {
    tr.removeStoredMark(type);
    if (color) tr.addStoredMark(type.create({ color }));
  } else {
    tr.removeMark(from, to, type);
    if (color) tr.addMark(from, to, type.create({ color }));
  }
  view.dispatch(tr.scrollIntoView());
}

/**
 * Shift+Enter / Ctrl+Enter: a line break in the same paragraph. In a table cell it is written as `<br>`
 * (a `\` line end would break the table); elsewhere as markdown's own line break.
 * False in a code block (Enter there already starts a line).
 */
export function insertLineBreak(view: EditorView): boolean {
  const { state } = view;
  const { $from } = state.selection;
  const type = state.schema.nodes.hardbreak;
  if (!type || $from.parent.type.spec.code || !$from.parent.isTextblock) return false;
  let inCell = false;
  for (let d = $from.depth; d > 0; d--) if (/table_?cell|table_?header/i.test($from.node(d).type.name)) inCell = true;
  // The break takes no colour or bold: those marks would be written around it.
  view.dispatch(state.tr.replaceSelectionWith(type.create({ html: inCell }), false).scrollIntoView());
  return true;
}

/**
 * Cells copied from a spreadsheet, pasted in a table cell (PRD P-23): written into that
 * cell and the ones right of and below it, as in Excel; rows and columns are added at the
 * end as needed (pasted as such, they would split the table). False: not in a table cell,
 * or one cell's text (pasted as text).
 */
export function pasteCellsInTable(view: EditorView, text: string): boolean {
  const values = parseTsv(text);
  if (!values) return false;
  const { state } = view;
  const { schema } = state;
  const { $from } = state.selection;
  let d = $from.depth;
  while (d > 0 && !/^table_(cell|header)$/.test($from.node(d).type.name)) d--;
  if (d < 2 || $from.node(d - 2).type.name !== 'table') return false;
  const table = $from.node(d - 2);
  const row = $from.index(d - 2);
  const col = $from.index(d - 1);
  const n = schema.nodes;
  const header = table.child(0);
  const width = Math.max(header.childCount, col + values[0].length);
  const alignment = (c: number) => header.maybeChild(c)?.attrs.alignment ?? 'left';
  const content = (value: string) =>
    n.paragraph.create(
      null,
      value
        .split('\n')
        .flatMap((line, i) => [
          ...(i ? [n.hardbreak.create({ html: true })] : []),
          ...(line ? [schema.text(line)] : []),
        ]),
    );
  const rows: PmNode[] = [];
  for (let r = 0; r < Math.max(table.childCount, row + values.length); r++) {
    const old = r < table.childCount ? table.child(r) : null;
    const type = r === 0 ? n.table_header : n.table_cell;
    const cells: PmNode[] = [];
    for (let c = 0; c < width; c++) {
      const value = c >= col ? values[r - row]?.[c - col] : undefined;
      const existing = old?.maybeChild(c);
      const attrs = existing?.attrs ?? { alignment: alignment(c) };
      if (value !== undefined) cells.push(type.create(attrs, content(value)));
      else cells.push(existing ?? type.createAndFill(attrs)!);
    }
    rows.push((old?.type ?? n.table_row).create(old?.attrs, cells));
  }
  const pos = $from.before(d - 2);
  view.dispatch(state.tr.replaceWith(pos, pos + table.nodeSize, table.type.create(table.attrs, rows)).scrollIntoView());
  return true;
}
