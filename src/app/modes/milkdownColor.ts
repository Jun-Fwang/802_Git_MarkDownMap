import { hardbreakSchema } from '@milkdown/kit/preset/commonmark';
import type { EditorView } from '@milkdown/kit/prose/view';
import { $markSchema, $remark } from '@milkdown/kit/utils';
import { remarkColorSpans } from '../../core/markdown/colorTree';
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
