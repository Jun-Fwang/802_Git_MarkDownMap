import { fromDom } from 'hast-util-from-dom';
import { toMdast } from 'hast-util-to-mdast';
import { toMarkdown } from 'mdast-util-to-markdown';
import { gfmToMarkdown } from 'mdast-util-gfm';
import type { Nodes as HastNodes } from 'hast';

/** How the document writes bullets and emphasis (see detectStyle in blocks.ts). */
export interface MarkdownStyle {
  bullet: '-' | '*' | '+';
  emphasis: '*' | '_';
  strong: '*' | '_';
}

const DEFAULT_STYLE: MarkdownStyle = { bullet: '-', emphasis: '*', strong: '*' };

/**
 * Rendered markdown (HTML as hast) back to markdown text, for copying part of a
 * rendered block (UPDATE_NEEDS round 3, item 6): formatting such as **bold**,
 * links, lists and tables is kept as markdown instead of becoming plain text.
 */
export function hastToMarkdown(hast: HastNodes, style: MarkdownStyle = DEFAULT_STYLE): string {
  const mdast = toMdast(hast);
  return toMarkdown(mdast, { extensions: [gfmToMarkdown()], ...style, rule: '-' }).trim();
}

/** A DOM node or a selection's cloned contents (DocumentFragment) as markdown. */
export function domToMarkdown(node: Node, style?: MarkdownStyle): string {
  return hastToMarkdown(fromDom(node) as HastNodes, style);
}
