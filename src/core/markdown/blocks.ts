import { unified } from 'unified';
import remarkRehype from 'remark-rehype';
import { toHtml } from 'hast-util-to-html';
import type { Root as HastRoot } from 'hast';
import type { TextEdit } from '../treeOps/treeOps';
import { calloutHandlers } from './callout';
import { wikiImageText } from './images';
import { htmlInline, rehypeTextColor } from './textColor';
import { parseMarkdown } from './parse';

/** One top-level block of the preview, tied to its source range. */
export interface RenderedBlock {
  /** [from, to) in the markdown source; -1 for generated content (e.g. the footnote list). */
  from: number;
  to: number;
  html: string;
}

// Raw HTML in the markdown is dropped (remark-rehype default; a bare `<br>` and colour spans excepted, textColor.ts), so the html is safe to inject.
const toHast = unified()
  .use(remarkRehype, { handlers: { ...calloutHandlers, text: wikiImageText, html: htmlInline } })
  .use(rehypeTextColor);

/**
 * Renders the document as separate top-level blocks (paragraph, heading, list,
 * table, code…). The whole document is processed at once, so references such as
 * link definitions and footnotes still resolve across blocks.
 */
export function renderBlocks(markdown: string): RenderedBlock[] {
  // The preview and every open mind-map card render the same text: keep the last result.
  if (lastRender?.markdown === markdown) return lastRender.blocks;
  const blocks = renderBlocksUncached(markdown);
  lastRender = { markdown, blocks };
  return blocks;
}

let lastRender: { markdown: string; blocks: RenderedBlock[] } | null = null;

function renderBlocksUncached(markdown: string): RenderedBlock[] {
  const mdast = parseMarkdown(markdown); // shared, cached parse (read-only)
  const hast = toHast.runSync(mdast) as HastRoot;
  const blocks: RenderedBlock[] = [];
  for (const node of hast.children) {
    if (node.type === 'text' && !node.value.trim()) continue;
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    const html = toHtml(node);
    if (start === undefined || end === undefined) blocks.push({ from: -1, to: -1, html });
    else blocks.push({ from: start, to: end, html });
  }
  return blocks;
}

/** Index of the block shown at or just before `offset` (for keeping the place when switching modes). */
export function blockIndexAt(blocks: RenderedBlock[], offset: number): number {
  let index = 0;
  blocks.forEach((b, i) => {
    if (b.from >= 0 && b.from <= offset) index = i;
  });
  return index;
}

/**
 * Turns a finished block edit into a source change (PRD P-9).
 *
 * `initial` is what the block editor produced right after loading the block,
 * `final` what it produced when editing ended. Comparing the two (rather than
 * the original source) means the editor's own reformatting never counts as a
 * change: an untouched block leaves the file exactly as it was.
 */
export function blockEdit(source: string, from: number, to: number, initial: string, final: string): TextEdit | null {
  if (final.trim() === initial.trim()) return null;
  const insert = final.replace(/\s+$/, '');
  if (insert) return { from, to, insert };
  // The block was emptied: remove it together with the blank line that separated it.
  const after = /^\s*/.exec(source.slice(to))![0].length;
  if (to + after < source.length) return { from, to: to + after, insert: '' };
  // Last block: also drop the blank line before it, keeping one final newline.
  const before = /\n+$/.exec(source.slice(0, from))?.[0].length ?? 0;
  return { from: from - Math.max(0, before - 1), to: source.length, insert: '' };
}

/** Markdown style of a source block, so a re-serialized block keeps the document's bullets and emphasis. */
export function detectStyle(source: string): { bullet: '-' | '*' | '+'; emphasis: '*' | '_'; strong: '*' | '_' } {
  const bullet = (/^\s*([-*+])\s/m.exec(source)?.[1] ?? '-') as '-' | '*' | '+';
  const strong = /__[^_\s]/.test(source) && !/\*\*[^*\s]/.test(source) ? '_' : '*';
  const emphasis = /(^|[^_\w])_[^_\s]/.test(source) && !/(^|[^*])\*[^*\s]/.test(source) ? '_' : '*';
  return { bullet, emphasis, strong };
}
