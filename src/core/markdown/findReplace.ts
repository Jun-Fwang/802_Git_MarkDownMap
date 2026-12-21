import type { TextEdit } from '../treeOps/treeOps';

/** Offsets where `query` starts in `text` (not overlapping), ignoring case unless `matchCase`. */
export function findAll(text: string, query: string, matchCase = false): number[] {
  if (!query) return [];
  const hay = matchCase ? text : text.toLowerCase();
  const needle = matchCase ? query : query.toLowerCase();
  // Lower-casing changed a length (rare letters): fall back to exact matching.
  if (hay.length !== text.length || needle.length !== query.length) return findAll(text, query, true);
  const found: number[] = [];
  for (let at = hay.indexOf(needle); at >= 0; at = hay.indexOf(needle, at + needle.length)) found.push(at);
  return found;
}

/**
 * Parts of a block's source the Preview does not show as text: link and image targets
 * (`](file.md)`), reference definitions and HTML tags (`<span style=…>`, `<br>`).
 */
const UNSEEN = /\]\([^)\n]*\)|^ {0,3}\[[^\]\n]+\]:.*$|<\/?[a-zA-Z][^>\n]*>/gm;

/** Matches of `query` in a block's source, leaving out those in parts not shown (UNSEEN). */
export function findShown(source: string, query: string, matchCase = false): number[] {
  const hidden: [number, number][] = [];
  for (const m of source.matchAll(UNSEEN)) hidden.push([m.index, m.index + m[0].length]);
  return findAll(source, query, matchCase).filter((at) => !hidden.some(([a, b]) => at < b && at + query.length > a));
}

/**
 * Replaces the `index`-th match of `query` inside the block at [from, to) of the source: the
 * Preview shows a block's matches in the same order as its source, so the n-th one seen is
 * the n-th one written, as long as the counts agree (`seen`: the matches the Preview shows in
 * the block). Null otherwise: a match seen spans formatting (e.g. half bold).
 */
export function replaceInBlock(
  text: string,
  from: number,
  to: number,
  query: string,
  index: number,
  seen: number,
  replacement: string,
  matchCase = false,
): TextEdit | null {
  const hits = findShown(text.slice(from, to), query, matchCase);
  if (hits.length !== seen || index >= seen) return null;
  const at = hits[index];
  return { from: from + at, to: from + at + query.length, insert: replacement };
}

/**
 * Replaces every shown match of `query` inside the given blocks as one edit (one undo step).
 * A block whose source has a different number of matches than the Preview showed (`seen`,
 * e.g. the text spans formatting) is left as it is. The text between the blocks is kept.
 * Null when nothing was replaced.
 */
export function replaceAllInBlocks(
  text: string,
  blocks: { from: number; to: number; seen: number }[],
  query: string,
  replacement: string,
  matchCase = false,
): { edit: TextEdit; count: number } | null {
  const sorted = [...blocks].sort((a, b) => a.from - b.from);
  let count = 0;
  let first = -1;
  let last = -1;
  let out = '';
  for (const b of sorted) {
    if (b.from < last) continue;
    const hits = findShown(text.slice(b.from, b.to), query, matchCase);
    if (!hits.length || hits.length !== b.seen) continue;
    if (first < 0) first = b.from;
    else out += text.slice(last, b.from);
    let pos = b.from;
    for (const at of hits) {
      out += text.slice(pos, b.from + at) + replacement;
      pos = b.from + at + query.length;
    }
    out += text.slice(pos, b.to);
    last = b.to;
    count += hits.length;
  }
  if (!count) return null;
  return { edit: { from: first, to: last, insert: out }, count };
}
