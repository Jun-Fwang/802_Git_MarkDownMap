import type { Element, ElementContent, Root as HastRoot } from 'hast';
import type { Html } from 'mdast';
import type { BoldEdit } from './bold';
import { htmlLineBreak } from './lineBreak';

/**
 * Text colours (PRD P-19): red, green and blue, written as
 * `<span style="color:red">…</span>`, which Obsidian, Typora and other viewers show too.
 * Only these exact spans are rendered; other raw HTML stays dropped.
 */
export type TextColor = 'red' | 'green' | 'blue';

export const TEXT_COLORS: TextColor[] = ['red', 'green', 'blue'];

/** Shown colours, readable on light and dark backgrounds. */
export const COLOR_VALUES: Record<TextColor, string> = { red: '#e03131', green: '#2f9e44', blue: '#1c7ed6' };

const OPEN = /^<span\s+style\s*=\s*"\s*color\s*:\s*(red|green|blue)\s*;?\s*"\s*>$/i;
const CLOSE = /^<\/span\s*>$/i;

const openTag = (color: TextColor) => `<span style="color:${color}">`;
const CLOSE_TAG = '</span>';

/** Which of the colours a CSS colour (`#e03131`, `rgb(224, 49, 49)`, `red`) is shown as, or null. */
export function colorFromCss(value: string): TextColor | null {
  const v = value.trim().toLowerCase().replace(/;$/, '');
  if ((TEXT_COLORS as string[]).includes(v)) return v as TextColor;
  const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(v);
  const hex = rgb
    ? '#' +
      rgb
        .slice(1, 4)
        .map((n) => Number(n).toString(16).padStart(2, '0'))
        .join('')
    : v;
  return TEXT_COLORS.find((c) => COLOR_VALUES[c] === hex) ?? null;
}

/** The colour of an opening tag (`<span style="color:red">`), or null. */
export function colorOfTag(tag: string): TextColor | null {
  const m = OPEN.exec(tag.trim());
  return m ? (m[1].toLowerCase() as TextColor) : null;
}

/**
 * Raw HTML handler for rendering: a bare `<br>` (lineBreak.ts), and a colour span's opening
 * or closing tag as a marker element, which rehypeTextColor pairs up. Other HTML is dropped.
 */
export function htmlInline(state: unknown, node: Html): Element | undefined {
  const br = htmlLineBreak(state, node);
  if (br) return br;
  const color = colorOfTag(node.value);
  if (color) return { type: 'element', tagName: 'span', properties: { [MARK]: color }, children: [] };
  if (CLOSE.test(node.value.trim()))
    return { type: 'element', tagName: 'span', properties: { [MARK]: '' }, children: [] };
  return undefined;
}

const MARK = 'dataTextColor';

/**
 * Rehype plugin: each colour marker and the closing marker after it (children of the same
 * element) become one `<span>` around what is between them. Unpaired markers are removed.
 */
export function rehypeTextColor() {
  return (tree: HastRoot) => pair(tree);
}

function pair(node: HastRoot | Element) {
  const out: ElementContent[] = [];
  const children = node.children as ElementContent[];
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (child.type === 'element') pair(child);
    const mark = child.type === 'element' ? child.properties?.[MARK] : undefined;
    if (mark === undefined) {
      out.push(child);
      continue;
    }
    const close = mark
      ? children.findIndex((c, j) => j > i && c.type === 'element' && c.properties?.[MARK] === '')
      : -1;
    if (close < 0) continue; // a closing marker, or an opening one without its end
    for (const inner of children.slice(i + 1, close)) if (inner.type === 'element') pair(inner);
    out.push({
      type: 'element',
      tagName: 'span',
      properties: { style: `color: ${COLOR_VALUES[mark as TextColor]}` },
      children: children.slice(i + 1, close),
    });
    i = close;
  }
  node.children = out as typeof node.children;
}

/**
 * The selected text `text[from, to)` given a colour (null: its colour taken away). A
 * selection already inside (or exactly around) a colour span changes that span.
 * Nothing selected: an empty span with the caret inside it.
 */
export function applyTextColor(text: string, from: number, to: number, color: TextColor | null): BoldEdit {
  const selected = text.slice(from, to);
  // The selection is the whole span, tags included.
  const whole = /^(<span[^>]*>)([\s\S]*)<\/span>$/i.exec(selected);
  if (whole && colorOfTag(whole[1])) return rewrap(from, to, whole[2], color);
  // The selection sits right between a span's tags.
  const before = /<span[^>]*>$/i.exec(text.slice(0, from));
  if (before && colorOfTag(before[0]) && text.slice(to).toLowerCase().startsWith(CLOSE_TAG)) {
    return rewrap(from - before[0].length, to + CLOSE_TAG.length, selected, color);
  }
  if (!color) return { from, to, insert: selected, selFrom: from, selTo: to };
  const open = openTag(color);
  return { from, to, insert: open + selected + CLOSE_TAG, selFrom: from + open.length, selTo: to + open.length };
}

function rewrap(from: number, to: number, inner: string, color: TextColor | null): BoldEdit {
  if (!color) return { from, to, insert: inner, selFrom: from, selTo: from + inner.length };
  const open = openTag(color);
  return {
    from,
    to,
    insert: open + inner + CLOSE_TAG,
    selFrom: from + open.length,
    selTo: from + open.length + inner.length,
  };
}
