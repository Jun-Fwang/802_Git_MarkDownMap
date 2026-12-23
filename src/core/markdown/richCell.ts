import type { Element, ElementContent, Root as HastRoot } from 'hast';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkRehype from 'remark-rehype';
import { canClose, canOpen, characterReference } from './attention';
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

/** The first element named `tag` in a tree, depth first. */
function find(node: HastRoot | Element, tag: string): Element | null {
  for (const child of node.children) {
    if (child.type !== 'element') continue;
    if (child.tagName === tag) return child;
    const inner = find(child, tag);
    if (inner) return inner;
  }
  return null;
}

/**
 * A cell's content as runs, or null when it has anything else (links, code, italics…).
 * Read as the cell of a table, as it is shown: on its own, `1. 사과` or `2026. 12. 16`
 * would be a list and `# 제목` a heading.
 */
export function cellRuns(raw: string): Run[] | null {
  return readCell(raw)?.runs ?? null;
}

/** A cell's runs, and for each whether it is a web or mail address shown as a link. */
function readCell(raw: string): { runs: Run[]; links: boolean[] } | null {
  const hast = toHast.runSync(parser.parse(`| ${raw} |\n| --- |\n`)) as HastRoot;
  const th = find(hast, 'th');
  if (!th) return null;
  const runs: Run[] = [];
  const links: boolean[] = [];
  let link = false;
  const walk = (nodes: ElementContent[], bold: boolean, color: TextColor | null): boolean =>
    nodes.every((n) => {
      if (n.type === 'text') {
        runs.push({ text: n.value.replace(/\u00a0/g, ' '), bold, color });
        links.push(link);
        return true;
      }
      if (n.type !== 'element') return false;
      const el = n as Element;
      if (el.tagName === 'br') {
        runs.push({ text: '\n', bold, color });
        links.push(link);
        return true;
      }
      if (el.tagName === 'strong') return walk(el.children, true, color);
      // A web or mail address made a link as it is typed: edited as its text.
      if (el.tagName === 'a' && el.children.length === 1 && el.children[0].type === 'text') {
        link = true;
        const ok = walk(el.children, bold, color);
        link = false;
        return ok;
      }
      if (el.tagName === 'span') {
        const c = colorFromCss(String(el.properties?.style ?? '').replace(/^color:\s*/, ''));
        return c !== null && walk(el.children, bold, c);
      }
      return false;
    });
  return walk(th.children, false, null) ? { runs, links } : null;
}

/**
 * Each character with how it looks: bold, colour, and whether it is in a link. The boldness
 * and colour of a space are not seen.
 */
function look({ runs, links }: { runs: Run[]; links: boolean[] }): string {
  return runs
    .flatMap((r, i) =>
      Array.from(r.text, (ch) =>
        /\s/.test(ch) ? ch : `${ch}${r.bold ? 'b' : ''}${r.color ?? ''}${links[i] ? 'l' : ''}`,
      ),
    )
    .join('\u0000');
}

/**
 * The runs of a cell that may be edited as it looks: only when writing them back reads as
 * the same text, bold, colours and links, so an edited cell keeps the look of what was not edited
 * (`__굵게__`, `&amp;` or `\*` are written as `**굵게**`, `&`, `*` only where that reads
 * the same). A cell opened and left unchanged is not written back at all (P-9).
 */
export function richCellRuns(raw: string): Run[] | null {
  const cell = readCell(raw);
  if (!cell) return null;
  const again = readCell(escapeCell(runsToMarkdown(cell.runs)));
  return again && look(again) === look(cell) ? cell.runs : null;
}

interface Piece {
  text: string;
  kind: 'text' | 'tag' | 'open' | 'close';
}

const firstChar = (text: string) => Array.from(text)[0] ?? '';
const lastChar = (text: string) => Array.from(text).pop() ?? '';

/**
 * Runs written as the cell's markdown, before escapeCell (line breaks as `\n`): runs of
 * one colour in one `<span>`, bold inside it. Typed text is written as it is, so marks
 * typed in it (`**`, `[link](…)`) still format the cell once saved, as in a source cell.
 * Spaces at a bold run's edges stay outside its `**` (else it is not bold), and a letter
 * next to a `**` that touches punctuation is written as a character reference
 * (`&#xBC30;**(국산)**`): `배**(국산)**` would not be bold (M206 44번).
 */
export function runsToMarkdown(runs: Run[]): string {
  const merged: Run[] = [];
  for (const r of runs) {
    if (!r.text) continue;
    const last = merged[merged.length - 1];
    if (last && last.bold === r.bold && last.color === r.color) last.text += r.text;
    else merged.push({ ...r });
  }
  const pieces: Piece[] = [];
  const push = (text: string, kind: Piece['kind']) => {
    if (text) pieces.push({ text, kind });
  };
  for (let i = 0; i < merged.length;) {
    const color = merged[i].color;
    if (color) push(`<span style="color:${color}">`, 'tag');
    for (; i < merged.length && merged[i].color === color; i++) {
      const r = merged[i];
      const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(r.text)!;
      if (!r.bold || !m[2]) {
        push(r.text, 'text');
        continue;
      }
      push(m[1], 'text');
      push('**', 'open');
      push(m[2], 'text');
      push('**', 'close');
      push(m[3], 'text');
    }
    if (color) push('</span>', 'tag');
  }
  pieces.forEach((p, i) => {
    const prev = pieces[i - 1];
    const next = pieces[i + 1];
    const before = prev ? lastChar(prev.text) : '';
    const after = next ? firstChar(next.text) : '';
    if (p.kind === 'open' && prev?.kind === 'text' && !canOpen(before, after)) {
      let rest = prev.text.slice(0, prev.text.length - before.length);
      // An odd number of `\` before it would escape the reference's `&`.
      if (/(^|[^\\])(\\\\)*\\$/.test(rest)) rest += '\\';
      prev.text = rest + characterReference(before);
    }
    if (p.kind === 'close' && next?.kind === 'text' && !canClose(before, after)) {
      next.text = characterReference(after) + next.text.slice(after.length);
    }
  });
  return pieces.map((p) => p.text).join('');
}
