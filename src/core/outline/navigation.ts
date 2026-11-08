import type { DropTarget } from '../treeOps/treeOps';
import { allNodes, type OutlineNode } from './outline';

/** Converts simple-mind-map's drag result into a treeOps target (null = dropped nowhere). */
export function dropTargetFromDrag(info: {
  overlapNodeUid: string;
  prevNodeUid: string;
  nextNodeUid: string;
}): DropTarget | null {
  if (info.overlapNodeUid) return { kind: 'child', targetId: info.overlapNodeUid };
  if (info.prevNodeUid) return { kind: 'after', targetId: info.prevNodeUid };
  if (info.nextNodeUid) return { kind: 'before', targetId: info.nextNodeUid };
  return null;
}

/**
 * Keys that survive edits better than index ids: the path of titles from the
 * root (with a counter for siblings that share a title). Used to keep nodes
 * collapsed after the document is re-parsed.
 */
export function stableKeys(root: OutlineNode): Map<string, string> {
  const keys = new Map<string, string>();
  const walk = (node: OutlineNode, key: string) => {
    keys.set(node.id, key);
    const seen = new Map<string, number>();
    for (const child of node.children) {
      const n = seen.get(child.title) ?? 0;
      seen.set(child.title, n + 1);
      walk(child, `${key}\u0000${child.title}#${n}`);
    }
  };
  walk(root, '');
  return keys;
}

export type Direction = 'up' | 'down' | 'left' | 'right';

/** Keyboard navigation: siblings up/down, parent left, first child right. Returns the same id at an edge. */
export function navigate(root: OutlineNode, id: string, direction: Direction): string {
  const node = allNodes(root).find((n) => n.id === id);
  if (!node) return root.id;
  const parent = allNodes(root).find((n) => n.children.includes(node));
  if (direction === 'right') return node.children[0]?.id ?? id;
  if (direction === 'left') return parent?.id ?? id;
  if (!parent) return id;
  const i = parent.children.indexOf(node);
  const j = direction === 'up' ? i - 1 : i + 1;
  return parent.children[j]?.id ?? id;
}
