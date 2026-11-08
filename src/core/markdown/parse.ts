import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import type { Root } from 'mdast';

const parser = unified().use(remarkParse).use(remarkGfm);

/** Markdown → mdast with source offsets on every node (GFM: tables, task lists, strikethrough). */
export function parseMarkdown(markdown: string): Root {
  return parser.parse(markdown);
}
