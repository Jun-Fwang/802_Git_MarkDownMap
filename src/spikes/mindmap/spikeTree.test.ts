import { describe, expect, it } from 'vitest';
import {
  dropTargetFromDrag,
  findNode,
  moveNode,
  sampleTree,
  subtreeMarkdown,
  toMindMapData,
  type SpikeNode,
} from './spikeTree';

const childIds = (root: SpikeNode, id: string) => findNode(root, id)!.children.map((c) => c.id);

describe('dropTargetFromDrag', () => {
  it('prefers overlap (child) over siblings', () => {
    expect(dropTargetFromDrag({ overlapNodeUid: 'a', prevNodeUid: 'b', nextNodeUid: 'c' })).toEqual({
      kind: 'child',
      targetId: 'a',
    });
  });
  it('uses prev, then next', () => {
    expect(dropTargetFromDrag({ overlapNodeUid: '', prevNodeUid: 'b', nextNodeUid: 'c' })?.kind).toBe('after');
    expect(dropTargetFromDrag({ overlapNodeUid: '', prevNodeUid: '', nextNodeUid: 'c' })?.kind).toBe('before');
    expect(dropTargetFromDrag({ overlapNodeUid: '', prevNodeUid: '', nextNodeUid: '' })).toBeNull();
  });
});

describe('moveNode', () => {
  it('moves a node to become a child of another', () => {
    const next = moveNode(sampleTree, 'find', { kind: 'child', targetId: 'preview' });
    expect(childIds(next, 'editor')).toEqual(['syntax']);
    expect(childIds(next, 'preview')).toEqual(['slash', 'find']);
  });

  it('moves a node after / before a sibling in another branch', () => {
    const after = moveNode(sampleTree, 'syntax', { kind: 'after', targetId: 'drag' });
    expect(childIds(after, 'mindmap')).toEqual(['drag', 'syntax', 'card']);
    const before = moveNode(sampleTree, 'syntax', { kind: 'before', targetId: 'drag' });
    expect(childIds(before, 'mindmap')).toEqual(['syntax', 'drag', 'card']);
  });

  it('reorders within the same parent', () => {
    const next = moveNode(sampleTree, 'editor', { kind: 'after', targetId: 'mindmap' });
    expect(childIds(next, 'root')).toEqual(['preview', 'mindmap', 'editor']);
  });

  it('rejects invalid moves and leaves the tree untouched', () => {
    expect(moveNode(sampleTree, 'root', { kind: 'child', targetId: 'editor' })).toBe(sampleTree);
    expect(moveNode(sampleTree, 'editor', { kind: 'child', targetId: 'syntax' })).toBe(sampleTree);
    expect(moveNode(sampleTree, 'editor', { kind: 'after', targetId: 'root' })).toBe(sampleTree);
  });

  it('does not mutate the input tree', () => {
    const before = JSON.stringify(sampleTree);
    moveNode(sampleTree, 'find', { kind: 'child', targetId: 'preview' });
    expect(JSON.stringify(sampleTree)).toBe(before);
  });
});

describe('conversions', () => {
  it('flags nodes that have something to preview', () => {
    const data = toMindMapData(sampleTree);
    expect(data.data.hasPreview).toBe(true);
    const card = data.children[2].children[1];
    expect(card.data).toMatchObject({ uid: 'card', hasPreview: false });
  });

  it('renders a subtree as nested markdown headings', () => {
    expect(subtreeMarkdown(findNode(sampleTree, 'preview')!)).toBe(
      '# Preview 모드\n\n- 더블클릭으로 편집\n- `/` 슬래시 메뉴\n\n## 슬래시 메뉴',
    );
  });
});
