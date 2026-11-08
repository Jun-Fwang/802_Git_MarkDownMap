import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import type { Root } from 'mdast';

const parser = unified().use(remarkParse).use(remarkGfm);

// The outline, the preview and every mind-map card need the same parse of the
// same text; parsing is the expensive part (~2.5 ms per 1,000 characters), so the
// last few results are kept. Callers must treat the returned tree as read-only.
const CACHE_SIZE = 4;
const cache = new Map<string, Root>();

/** Markdown → mdast with source offsets on every node (GFM: tables, task lists, strikethrough). */
export function parseMarkdown(markdown: string): Root {
  const hit = cache.get(markdown);
  if (hit) {
    cache.delete(markdown);
    cache.set(markdown, hit); // most recently used last
    return hit;
  }
  const tree = parser.parse(markdown);
  cache.set(markdown, tree);
  if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value!);
  return tree;
}
