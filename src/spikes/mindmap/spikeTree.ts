/**
 * Phase 0 spike model: a tiny in-memory tree standing in for the real
 * OutlineTree (Phase 2). It lets us prove the "intercept the library's drag,
 * apply the move to OUR model, re-render from OUR model" loop before the
 * markdown-backed engine exists.
 */

export interface SpikeNode {
  id: string;
  title: string;
  /** Markdown body shown by the node's preview button. */
  body?: string;
  children: SpikeNode[];
}

/** Where a dragged node should land, as reported by simple-mind-map's beforeDragEnd. */
export type DropTarget =
  { kind: 'child'; targetId: string } | { kind: 'after'; targetId: string } | { kind: 'before'; targetId: string };

/** simple-mind-map's node data shape (only the fields we use). */
export interface MindMapData {
  data: { text: string; uid: string; hasPreview: boolean; expand?: boolean };
  children: MindMapData[];
}

export function toMindMapData(node: SpikeNode): MindMapData {
  return {
    data: {
      text: node.title,
      uid: node.id,
      hasPreview: Boolean(node.body) || node.children.length > 0,
    },
    children: node.children.map(toMindMapData),
  };
}

/** Converts beforeDragEnd's uids into a DropTarget (null = no valid target). */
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

export function findNode(root: SpikeNode, id: string): SpikeNode | null {
  if (root.id === id) return root;
  for (const child of root.children) {
    const hit = findNode(child, id);
    if (hit) return hit;
  }
  return null;
}

function findParent(root: SpikeNode, id: string): SpikeNode | null {
  for (const child of root.children) {
    if (child.id === id) return root;
    const hit = findParent(child, id);
    if (hit) return hit;
  }
  return null;
}

/**
 * Returns a new tree with `dragId` moved to `target`. Returns the original
 * tree unchanged when the move is invalid (moving the root, onto itself, or
 * into its own subtree).
 */
export function moveNode(root: SpikeNode, dragId: string, target: DropTarget): SpikeNode {
  if (dragId === root.id || dragId === target.targetId) return root;
  const dragged = findNode(root, dragId);
  if (!dragged || findNode(dragged, target.targetId)) return root;

  const next = structuredClone(root);
  const oldParent = findParent(next, dragId)!;
  const moving = oldParent.children.find((c) => c.id === dragId)!;
  oldParent.children = oldParent.children.filter((c) => c.id !== dragId);

  if (target.kind === 'child') {
    findNode(next, target.targetId)!.children.push(moving);
    return next;
  }
  const newParent = findParent(next, target.targetId);
  if (!newParent) return root; // target is the root: no siblings possible
  const index = newParent.children.findIndex((c) => c.id === target.targetId);
  newParent.children.splice(target.kind === 'after' ? index + 1 : index, 0, moving);
  return next;
}

/** Markdown for a node and its whole subtree (what the preview card shows). */
export function subtreeMarkdown(node: SpikeNode, depth = 1): string {
  const heading = `${'#'.repeat(Math.min(depth, 6))} ${node.title}`;
  const parts = [heading];
  if (node.body) parts.push(node.body);
  for (const child of node.children) parts.push(subtreeMarkdown(child, depth + 1));
  return parts.join('\n\n');
}

export const sampleTree: SpikeNode = {
  id: 'root',
  title: 'MarkDownMap',
  body: '하나의 마크다운 파일을 **세 가지 모드**로 보는 프로그램.',
  children: [
    {
      id: 'editor',
      title: 'Editor 모드',
      body: '원문 그대로 편집. CodeMirror 6 사용.',
      children: [
        { id: 'syntax', title: '구문 강조', children: [] },
        { id: 'find', title: '찾기 / 바꾸기', children: [] },
      ],
    },
    {
      id: 'preview',
      title: 'Preview 모드',
      body: '- 더블클릭으로 편집\n- `/` 슬래시 메뉴',
      children: [{ id: 'slash', title: '슬래시 메뉴', children: [] }],
    },
    {
      id: 'mindmap',
      title: 'MindMap 모드',
      children: [
        { id: 'drag', title: '드래그로 구조 변경', body: '드롭하면 **원문 섹션**이 통째로 이동.', children: [] },
        { id: 'card', title: '노드 미리보기 카드', children: [] },
      ],
    },
  ],
};
