import type { Element, ElementContent, Root as HastRoot } from 'hast';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkRehype from 'remark-rehype';
import { escapeCell } from './table';
import { colorFromCss, htmlInline, rehypeTextColor, type TextColor } from './textColor';

/**
 * Table cells edited as they look (PRD P-21): a cell whose markdown has only plain text,
 * bold, the three text colours and line breaks is edited with its formatting shown, not
 * its `**` and `<span>` marks. Its content is a list of runs, written back as markdown.
 */
export interface Run {
  /** `\n` is a line break. */
  text: string;
  bold: boolean;
  color: TextColor | null;
}

const toHast = unified()
  .use(remarkRehype, { handlers: { html: htmlInline } })
  .use(rehypeTextColor);
const parser = unified().use(remarkParse).use(remarkGfm);

/** A cell's content as runs, or null when it has anything else (links, code, italics…). */
export function cellRuns(raw: string): Run[] | null {
  const hast = toHast.runSync(parser.parse(raw)) as HastRoot;
  const blocks = hast.children.filter((n) => !(n.type === 'text' && !n.value.trim()));
  if (blocks.length === 0) return [];
  const p = blocks[0];
  if (blocks.length > 1 || p.type !== 'element' || p.tagName !== 'p') return null;
  const runs: Run[] = [];
  const walk = (nodes: ElementContent[], bold: boolean, color: TextColor | null): boolean =>
    nodes.every((n) => {
      if (n.type === 'text') {
        runs.push({ text: n.value.replace(/\u00a0/g, ' '), bold, color });
        return true;
      }
      if (n.type !== 'element') return false;
      const el = n as Element;
      if (el.tagName === 'br') {
        runs.push({ text: '\n', bold, color });
        return true;
      }
      if (el.tagName === 'strong') return walk(el.children, true, color);
      if (el.tagName === 'span') {
        const c = colorFromCss(String(el.properties?.style ?? '').replace(/^color:\s*/, ''));
        return c !== null && walk(el.children, bold, c);
      }
      return false;
    });
  return walk(p.children, false, null) ? runs : null;
}

/**
 * The runs of a cell that may be edited as it looks: only when writing them back gives
 * exactly the cell's markdown, so a cell opened and left unchanged stays as it was (P-9).
 */
export function richCellRuns(raw: string): Run[] | null {
  const runs = cellRuns(raw);
  return runs && escapeCell(runsToMarkdown(runs)) === raw ? runs : null;
}

/** Bold text, with spaces and line breaks at its edges kept outside the `**` (else it is not bold). */
function boldText(text: string): string {
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(text)!;
  return m[2] ? `${m[1]}**${m[2]}**${m[3]}` : text;
}

/**
 * Runs written as the cell's markdown, before escapeCell (line breaks as `\n`): runs of
 * one colour in one `<span>`, bold inside it. Typed text is written as it is, so marks
 * typed in it (`**`, `[link](…)`) still format the cell once saved, as in a source cell.
 */
export function runsToMarkdown(runs: Run[]): string {
  const merged: Run[] = [];
  for (const r of runs) {
    if (!r.text) continue;
    const last = merged[merged.length - 1];
    if (last && last.bold === r.bold && last.color === r.color) last.text += r.text;
    else merged.push({ ...r });
  }
  let out = '';
  for (let i = 0; i < merged.length;) {
    const color = merged[i].color;
    let inner = '';
    for (; i < merged.length && merged[i].color === color; i++) {
      const r = merged[i];
      inner += r.bold ? boldText(r.text) : r.text;
    }
    out += color ? `<span style="color:${color}">${inner}</span>` : inner;
  }
  return out;
}
