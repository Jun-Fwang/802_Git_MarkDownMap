import { describe, expect, it } from 'vitest';
import { navigate, dropTargetFromDrag, stableKeys } from './navigation';
import { allNodes, buildOutline } from './outline';

const md = '# R\n## A\n- a1\n- a2\n## B\n## A\n';
const tree = buildOutline(md, 'f');
const id = (title: string, nth = 0) => allNodes(tree).filter((n) => n.title === title)[nth].id;

describe('dropTargetFromDrag', () => {
  it('prefers dropping onto a node (child), then after the previous, then before the next', () => {
    expect(dropTargetFromDrag({ overlapNodeUid: 'x', prevNodeUid: 'y', nextNodeUid: 'z' })).toEqual({
      kind: 'child',
      targetId: 'x',
    });
    expect(dropTargetFromDrag({ overlapNodeUid: '', prevNodeUid: 'y', nextNodeUid: 'z' })?.kind).toBe('after');
    expect(dropTargetFromDrag({ overlapNodeUid: '', prevNodeUid: '', nextNodeUid: 'z' })?.kind).toBe('before');
    expect(dropTargetFromDrag({ overlapNodeUid: '', prevNodeUid: '', nextNodeUid: '' })).toBeNull();
  });
});

describe('navigate', () => {
  it('moves between siblings, to the parent and to the first child', () => {
    expect(navigate(tree, id('a1'), 'down')).toBe(id('a2'));
    expect(navigate(tree, id('a2'), 'up')).toBe(id('a1'));
    expect(navigate(tree, id('a1'), 'left')).toBe(id('A'));
    expect(navigate(tree, id('A'), 'right')).toBe(id('a1'));
    expect(navigate(tree, id('B'), 'down')).toBe(id('A', 1));
  });

  it('stays put at the edges', () => {
    expect(navigate(tree, id('a2'), 'down')).toBe(id('a2'));
    expect(navigate(tree, 'root', 'left')).toBe('root');
    expect(navigate(tree, id('a1'), 'right')).toBe(id('a1'));
  });
});

describe('stableKeys', () => {
  it('distinguishes siblings with the same title and survives inserting a node before them', () => {
    const keys = stableKeys(tree);
    expect(keys.get(id('A'))).not.toBe(keys.get(id('A', 1)));
    const edited = buildOutline('# R\n## New\n## A\n- a1\n- a2\n## B\n## A\n', 'f');
    const keysAfter = stableKeys(edited);
    const a1After = allNodes(edited).find((n) => n.title === 'a1')!.id;
    // The index id of a1 changed, its key did not.
    expect(a1After).not.toBe(id('a1'));
    expect(keysAfter.get(a1After)).toBe(keys.get(id('a1')));
  });
});
