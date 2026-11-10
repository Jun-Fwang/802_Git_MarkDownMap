import { detectStyle, type RenderedBlock } from '../../core/markdown/blocks';
import { domToMarkdown } from '../../core/markdown/htmlToMarkdown';

/**
 * What to put on the clipboard when the user copies from the rendered preview
 * (UPDATE_NEEDS round 3, item 6): markdown, not the rendered text.
 *
 * - The selection touches several blocks, or the whole of one block: the source
 *   of those blocks, exactly as written in the file.
 * - Part of one block: that part converted back to markdown (bold, links… kept).
 *
 * Returns null when the browser's own copy should run (nothing selected here,
 * or the selection is inside a block editor, which copies markdown itself).
 */
export function selectionMarkdown(container: Element, text: string, blocks: RenderedBlock[]): string | null {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  if (!container.contains(range.commonAncestorContainer)) return null;
  const startEl = elementOf(range.startContainer);
  if (startEl?.closest('.preview-block.editing')) return null;

  const touched = [...container.querySelectorAll<HTMLElement>('[data-block]')].filter((el) => range.intersectsNode(el));
  const sources = touched
    .map((el) => blocks.find((b) => b.from >= 0 && String(b.from) === el.dataset.from))
    .filter((b): b is RenderedBlock => !!b);

  if (touched.length === 1 && sources.length === 1) {
    const el = touched[0];
    const block = sources[0];
    const whole = normalize(range.toString()) === normalize(el.textContent ?? '');
    if (whole) return text.slice(block.from, block.to);
    return domToMarkdown(range.cloneContents(), detectStyle(text.slice(block.from, block.to)));
  }
  if (sources.length === 0) return null;
  // Several blocks: from the first touched block's start to the last one's end.
  return text.slice(sources[0].from, sources[sources.length - 1].to);
}

const elementOf = (node: Node) => (node instanceof Element ? node : node.parentElement);
const normalize = (s: string) => s.replace(/\s+/g, ' ').trim();
