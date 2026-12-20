import type { TextEdit } from '../treeOps/treeOps';
import { blockEdit, type RenderedBlock } from './blocks';
import { wrapInCallout } from './callout';
import { parseMarkdown } from './parse';
import { mergeTableEdit } from './table';

/**
 * Editable sections of the Preview (PRD P-15, M206 items 1 and 7): a document up to
 * MAX_SECTION_CHARS is edited as one unit, as if it were not split into blocks, so
 * headings, lists and paragraphs anywhere can be selected, deleted, overwritten and
 * pasted together.
 *
 * A longer document is split at its top-level headings (the highest level among headings
 * other than the root heading, usually `##`), and neighbouring parts are joined again as
 * long as they stay within MAX_SECTION_CHARS: the block editor's work per keystroke grows
 * with the size of what it holds (its list items are redrawn on every change), and past
 * about 15K characters typing takes longer than a frame (docs/performance.md).
 *
 * Two things always split it: a folded heading (P-13), whose hidden blocks are not edited
 * (the parts before and after the fold are separate units), and generated content (the
 * footnote list), which is not editable.
 */
export interface Section {
  /** [from, to) in the source; -1 for generated content (the footnote list). */
  from: number;
  to: number;
  /** The visible blocks in it, in order. */
  blocks: RenderedBlock[];
}

/** The most source characters edited as one unit (see Section). */
export const MAX_SECTION_CHARS = 15_000;

/** Heading level of each top-level block that is a heading, by source start; the root heading is left out. */
export function headingLevels(markdown: string): Map<number, number> {
  const nodes = parseMarkdown(markdown).children;
  const h1s = nodes.filter((n) => n.type === 'heading' && n.depth === 1);
  const root = h1s.length === 1 && nodes[0] === h1s[0] ? nodes[0] : null;
  const levels = new Map<number, number>();
  for (const n of nodes) {
    if (n.type === 'heading' && n !== root && n.position?.start.offset !== undefined) {
      levels.set(n.position.start.offset, n.depth);
    }
  }
  return levels;
}

/**
 * Groups `blocks` (in document order, possibly a range of the document) into sections.
 * `levels`: heading levels by source start (headingLevels). `hidden`: blocks hidden by
 * a folded heading; they belong to no section and split the section they are in.
 */
export function splitSections(
  blocks: RenderedBlock[],
  levels: Map<number, number>,
  hidden: ReadonlySet<number> = new Set(),
  maxChars = MAX_SECTION_CHARS,
): Section[] {
  let top = Infinity;
  for (const b of blocks) {
    const level = levels.get(b.from);
    if (level !== undefined && !hidden.has(b.from)) top = Math.min(top, level);
  }
  // First the parts between top-level headings; `joinable`: only a heading separates it
  // from the part before (no fold, no generated content).
  const parts: { blocks: RenderedBlock[]; joinable: boolean }[] = [];
  let current: RenderedBlock[] = [];
  let joinable = false;
  const close = (nextJoinable: boolean) => {
    if (current.length) parts.push({ blocks: current, joinable });
    current = [];
    joinable = nextJoinable;
  };
  for (const b of blocks) {
    if (b.from < 0) {
      // Generated content: a section of its own, not editable.
      close(false);
      current.push(b);
      close(false);
      continue;
    }
    if (hidden.has(b.from)) {
      close(false);
      continue;
    }
    if (levels.get(b.from) === top) close(current.length > 0);
    current.push(b);
  }
  close(false);

  // Then neighbours joined back while the whole stays within maxChars.
  const sections: Section[] = [];
  for (const part of parts) {
    const editable = part.blocks[0].from >= 0;
    const from = editable ? part.blocks[0].from : -1;
    const to = editable ? part.blocks[part.blocks.length - 1].to : -1;
    const last = sections[sections.length - 1];
    if (editable && part.joinable && last && last.from >= 0 && to - last.from <= maxChars) {
      last.to = to;
      last.blocks = [...last.blocks, ...part.blocks];
    } else {
      sections.push({ from, to, blocks: part.blocks });
    }
  }
  return sections;
}

/** Top-level blocks of a markdown text, as source slices with their offsets. */
function topBlocks(markdown: string): { from: number; to: number; text: string }[] {
  return parseMarkdown(markdown).children.flatMap((n) => {
    const from = n.position?.start.offset;
    const to = n.position?.end.offset;
    return from === undefined || to === undefined ? [] : [{ from, to, text: markdown.slice(from, to) }];
  });
}

/**
 * The block editor writes a callout's `> [!note|color]` marker as `> \[!note|color]`
 * (it escapes the bracket): put it back, so callouts stay callouts (PRD P-14).
 */
export function unescapeCalloutMarkers(markdown: string): string {
  return markdown.replace(/^((?:[ \t]*>[ \t]?)+)\\\[!/gm, '$1[!');
}

/** `markdown` with its top-level block number `index` made a callout (all of it if there is no such block). */
export function wrapBlockInCallout(markdown: string, index: number): string {
  const blocks = topBlocks(markdown);
  const b = blocks[index];
  if (!b) return wrapInCallout(markdown);
  return markdown.slice(0, b.from) + wrapInCallout(b.text) + markdown.slice(b.to);
}

const same = (a: string, b: string) => a.replace(/\s+$/, '') === b.replace(/\s+$/, '');

/**
 * Turns a finished section edit into a source change, keeping every block the user did
 * not touch exactly as written in the file (P-9).
 *
 * `initial` is what the editor produced right after loading the section and `final`
 * what it produced at the end. The editor re-serializes the whole section, so its
 * output differs from the file in style (bullets, spacing, escapes…) even where nothing
 * was edited. The blocks of `initial` correspond one to one to the section's blocks in
 * the file; blocks of `final` equal to a block of `initial` (matched in order) are put
 * back as the file's original text, and only the changed ones use the editor's text.
 */
export function sectionEdit(source: string, from: number, to: number, initial: string, final: string): TextEdit | null {
  initial = unescapeCalloutMarkers(initial);
  final = unescapeCalloutMarkers(final);
  if (final.trim() === initial.trim()) return null;
  const original = source.slice(from, to);
  const orig = topBlocks(original);
  const init = topBlocks(initial);
  const next = topBlocks(final);

  let merged = final.replace(/\s+$/, '');
  if (orig.length === init.length && next.length > 0) {
    // Longest common subsequence of initial and final blocks.
    const n = init.length;
    const m = next.length;
    const lcs = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        lcs[i][j] = same(init[i].text, next[j].text) ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
      }
    }
    /** For each final block: the original block it equals, or -1. */
    const keep = new Array<number>(m).fill(-1);
    for (let i = 0, j = 0; i < n && j < m;) {
      if (same(init[i].text, next[j].text)) {
        keep[j] = i;
        i++;
        j++;
      } else if (lcs[i + 1][j] >= lcs[i][j + 1]) i++;
      else j++;
    }
    // A changed block in the place of a changed one (same count between two kept blocks):
    // a table there keeps the lines of its rows that did not change.
    const pair = new Array<number>(m).fill(-1);
    for (let j = 0; j < m;) {
      if (keep[j] >= 0) {
        j++;
        continue;
      }
      let k = j;
      while (k < m && keep[k] < 0) k++;
      const lo = j > 0 ? keep[j - 1] + 1 : 0;
      const hi = k < m ? keep[k] : n;
      if (hi - lo === k - j) for (let t = 0; t < k - j; t++) pair[j + t] = lo + t;
      j = k;
    }
    let out = '';
    for (let j = 0; j < m; j++) {
      const i = keep[j];
      if (j > 0) {
        const prev = keep[j - 1];
        // Two blocks that were neighbors in the file keep what was between them.
        if (i >= 0 && prev === i - 1) out += original.slice(orig[prev].to, orig[i].from);
        else out += final.slice(next[j - 1].to, next[j].from).includes('\n\n') ? '\n\n' : '\n';
      }
      const p = pair[j];
      out +=
        i >= 0 ? orig[i].text : (p >= 0 && mergeTableEdit(orig[p].text, init[p].text, next[j].text)) || next[j].text;
    }
    merged = out;
  }

  const edit = blockEdit(source, from, to, original, merged);
  if (!edit || !edit.insert) return edit;
  // Only the part that changed (keeps the edit small for the undo history and the views).
  let start = 0;
  const old = source.slice(edit.from, edit.to);
  const max = Math.min(old.length, edit.insert.length);
  while (start < max && old[start] === edit.insert[start]) start++;
  let end = 0;
  while (end < max - start && old[old.length - 1 - end] === edit.insert[edit.insert.length - 1 - end]) end++;
  return { from: edit.from + start, to: edit.to - end, insert: edit.insert.slice(start, edit.insert.length - end) };
}
