import type { Nodes, Parents, PhrasingContent, Root } from 'mdast';
import type { Handle, Options } from 'mdast-util-to-markdown';
import type { Processor } from 'unified';
import { colorOfTag, type TextColor } from './textColor';

/**
 * Colour spans and `<br>` for editors that work on the markdown tree (the section editor,
 * PRD P-19 · P-21): in mdast they are separate raw HTML nodes, which an editor shows as
 * text. Here a colour span's tags and what is between them become one `textColor` node,
 * written back as the same tags.
 */
export interface TextColorNode {
  type: 'textColor';
  data: { color: TextColor };
  children: PhrasingContent[];
}

const CLOSE = /^<\/span\s*>$/i;
const BR = /^<br\s*\/?>$/i;
/** Parents whose raw HTML is inline (elsewhere it is a block of HTML). */
const PHRASING_PARENTS = new Set([
  'paragraph',
  'heading',
  'tableCell',
  'emphasis',
  'strong',
  'delete',
  'link',
  'textColor',
]);

/**
 * In place: each colour span's tags (siblings) around content become a `textColor` node;
 * a `<br>` next to other inline content becomes a `break` marked `data.html` (so it is
 * written back as `<br>`, not as `\`). Unpaired tags are left as they are.
 */
export function pairColorSpans(tree: Root) {
  walk(tree);
}

function walk(node: { type: string; children: unknown[] }) {
  const kids = node.children as Nodes[];
  const inline = PHRASING_PARENTS.has(node.type);
  const out: Nodes[] = [];
  for (let i = 0; i < kids.length; i++) {
    const child = kids[i];
    if (child.type === 'html' && inline) {
      const color = colorOfTag(child.value);
      const close = color ? closeOf(kids, i) : -1;
      if (color && close > 0) {
        const span: TextColorNode = {
          type: 'textColor',
          data: { color },
          children: kids.slice(i + 1, close) as PhrasingContent[],
        };
        walk(span);
        out.push(span as unknown as Nodes);
        i = close;
        continue;
      }
      // A `<br>` alone in its paragraph is the editor's own empty-line mark: left to it.
      if (BR.test(child.value.trim()) && kids.length > 1) {
        out.push({ type: 'break', data: { html: true } } as Nodes);
        continue;
      }
    }
    if ('children' in child) walk(child as Parents);
    out.push(child);
  }
  node.children = out as typeof node.children;
}

/** Index of the `</span>` closing the colour span opened at `open`, or -1. */
function closeOf(kids: Nodes[], open: number) {
  let depth = 0;
  for (let j = open; j < kids.length; j++) {
    const k = kids[j];
    if (k.type !== 'html') continue;
    if (colorOfTag(k.value)) depth++;
    else if (CLOSE.test(k.value.trim()) && --depth === 0) return j;
  }
  return -1;
}

const writeTextColor: Handle = (node: TextColorNode, _parent, state, info) => {
  const tracker = state.createTracker(info);
  let value = tracker.move(`<span style="color:${node.data.color}">`);
  value += tracker.move(
    state.containerPhrasing(node as unknown as Parents, { ...tracker.current(), before: value, after: '<' }),
  );
  return value + tracker.move('</span>');
};

/** remark-stringify extension writing `textColor` nodes as their span. */
export const textColorToMarkdown: Options = {
  handlers: { textColor: writeTextColor } as unknown as Options['handlers'],
};

/** Remark plugin: pairColorSpans when parsing, textColorToMarkdown when writing. */
export function remarkColorSpans(this: Processor) {
  const data = this.data() as { toMarkdownExtensions?: Options[] };
  const list = (data.toMarkdownExtensions ??= []);
  list.push(textColorToMarkdown);
  return (tree: Root) => pairColorSpans(tree);
}
