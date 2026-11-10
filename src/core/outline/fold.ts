import type { RenderedBlock } from '../markdown/blocks';
import { allNodes, type OutlineNode } from './outline';

/**
 * Folding headings in the Preview (PRD P-13). A folded heading hides everything up to
 * the next heading of the same or a higher level, sub-headings included: that is the
 * heading's section in the outline. Folded headings are kept by stable key in the same
 * set as the mind map's collapsed nodes, so folding in one mode folds in the other.
 */

/** A heading that can be folded: every heading node except the document's root heading. */
export interface FoldableHeading {
  key: string;
  /** Heading level (1–6). */
  depth: number;
  /** Section [start, end) in the source; start is where the heading block starts. */
  section: [number, number];
}

export interface FoldState {
  /** Foldable headings by the source start of their block. */
  headings: Map<number, FoldableHeading>;
  /** Source starts of the blocks hidden by a folded heading. */
  hidden: Set<number>;
  /** For each folded heading (by block start): how many blocks it hides. */
  hiddenCount: Map<number, number>;
}

export function foldableHeadings(outline: OutlineNode, keys: Map<string, string>): FoldableHeading[] {
  return allNodes(outline)
    .filter((n) => n.kind === 'heading')
    .map((n) => ({ key: keys.get(n.id) ?? n.id, depth: n.depth, section: n.sectionRange }));
}

export function foldState(
  blocks: RenderedBlock[],
  outline: OutlineNode,
  keys: Map<string, string>,
  collapsed: ReadonlySet<string>,
): FoldState {
  const headings = new Map<number, FoldableHeading>();
  for (const h of foldableHeadings(outline, keys)) headings.set(h.section[0], h);
  const hidden = new Set<number>();
  const hiddenCount = new Map<number, number>();
  for (const h of headings.values()) {
    if (!collapsed.has(h.key)) continue;
    const [start, end] = h.section;
    let count = 0;
    for (const b of blocks) {
      if (b.from > start && b.from < end) {
        hidden.add(b.from);
        count++;
      }
    }
    hiddenCount.set(start, count);
  }
  return { headings, hidden, hiddenCount };
}

/** Unfolds the folded headings whose hidden part contains `offset`. Returns true if any was unfolded. */
export function unfoldAt(
  outline: OutlineNode,
  keys: Map<string, string>,
  collapsed: Set<string>,
  offset: number,
): boolean {
  let changed = false;
  for (const h of foldableHeadings(outline, keys)) {
    if (offset > h.section[0] && offset < h.section[1] && collapsed.delete(h.key)) changed = true;
  }
  return changed;
}

/**
 * Folds every heading of level `level` or deeper and unfolds the ones above it, so only
 * headings down to `level` stay visible; `null` unfolds every heading.
 */
export function foldToLevel(
  outline: OutlineNode,
  keys: Map<string, string>,
  collapsed: Set<string>,
  level: number | null,
) {
  for (const h of foldableHeadings(outline, keys)) {
    if (level !== null && h.depth >= level) collapsed.add(h.key);
    else collapsed.delete(h.key);
  }
}
