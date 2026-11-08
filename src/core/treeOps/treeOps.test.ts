import { describe, expect, it } from 'vitest';
import { allNodes, buildOutline, findNodeAtOffset, type OutlineNode } from '../outline/outline';
import {
  addChild,
  addSibling,
  applyEdit,
  deleteNode,
  minimalEdit,
  moveNode,
  renameNode,
  type DropTarget,
  type TreeOpResult,
} from './treeOps';

// --- helpers: address nodes by title -------------------------------------------------

const outline = (md: string) => buildOutline(md, 'file');
const idOf = (md: string, title: string) => {
  const node = allNodes(outline(md)).find((n) => n.title === title);
  if (!node) throw new Error(`no node "${title}"`);
  return node.id;
};
const shape = (n: OutlineNode): unknown => (n.children.length ? { [n.title]: n.children.map(shape) } : n.title);

/** Runs an op and checks the returned edit reproduces the returned text. */
function check(md: string, result: TreeOpResult | null): string {
  expect(result).not.toBeNull();
  expect(applyEdit(md, result!.edit)).toBe(result!.text);
  return result!.text;
}

const move = (md: string, title: string, kind: DropTarget['kind'], targetTitle: string) =>
  check(md, moveNode(md, outline(md), idOf(md, title), { kind, targetId: idOf(md, targetTitle) }));

// --- rename ---------------------------------------------------------------------------

describe('renameNode', () => {
  it('replaces only the label of a heading, keeping # and closing #s', () => {
    expect(
      check('## Old ##\nbody\n', renameNode('## Old ##\nbody\n', outline('## Old ##\nbody\n'), 'root/0', 'New')),
    ).toBe('## New ##\nbody\n');
  });

  it('keeps the task checkbox and marker of a list item', () => {
    const md = '# R\n- [x] old\n';
    expect(check(md, renameNode(md, outline(md), idOf(md, '☑ old'), 'new'))).toBe('# R\n- [x] new\n');
  });

  it('fills an empty heading or list item', () => {
    const md = '# R\n##\n- \n';
    const t = outline(md);
    expect(check(md, renameNode(md, t, 'root/0', 'H'))).toBe('# R\n## H\n- \n');
    expect(check(md, renameNode(md, t, 'root/0/0', 'L'))).toBe('# R\n##\n- L\n');
  });

  it('escapes labels that would become markdown syntax and joins lines', () => {
    const md = '# R\n- a\n';
    expect(check(md, renameNode(md, outline(md), idOf(md, 'a'), '- not a list'))).toBe('# R\n- \\- not a list\n');
    expect(check(md, renameNode(md, outline(md), idOf(md, 'a'), 'two\nlines'))).toBe('# R\n- two lines\n');
  });

  it('refuses to rename the virtual root (the file name)', () => {
    expect(renameNode('text\n', outline('text\n'), 'root', 'x')).toBeNull();
  });
});

// --- add -------------------------------------------------------------------------------

describe('addChild / addSibling', () => {
  it('adds a sub-heading at the end of a heading section', () => {
    const md = '# R\n\n## A\n\nbody\n\n## B\n';
    const r = addChild(md, outline(md), idOf(md, 'A'), 'A1');
    expect(check(md, r)).toBe('# R\n\n## A\n\nbody\n\n### A1\n\n## B\n');
    expect(findNodeAtOffset(outline(r!.text), r!.focus).title).toBe('A1');
  });

  it('joins an existing list when the heading already has list children', () => {
    const md = '# R\n## A\n- x\n- y\n\n## B\n';
    expect(check(md, addChild(md, outline(md), idOf(md, 'A'), 'z'))).toBe('# R\n## A\n- x\n- y\n- z\n\n## B\n');
  });

  it('adds a nested list item under a list item, at its content column', () => {
    const md = '# R\n- a\n- b\n';
    const r = addChild(md, outline(md), idOf(md, 'a'), 'a1');
    expect(check(md, r)).toBe('# R\n- a\n  - a1\n- b\n');
    expect(findNodeAtOffset(outline(r!.text), r!.focus).title).toBe('a1');
  });

  it('adds after the last nested child, matching its marker', () => {
    const md = '# R\n- a\n  * a1\n- b\n';
    expect(check(md, addChild(md, outline(md), idOf(md, 'a'), 'a2'))).toBe('# R\n- a\n  * a1\n  * a2\n- b\n');
  });

  it('adds a sibling after a list item, numbering ordered lists', () => {
    const md = '# R\n1. one\n2. two\n';
    expect(check(md, addSibling(md, outline(md), idOf(md, 'one'), 'mid'))).toBe('# R\n1. one\n2. mid\n2. two\n');
  });

  it('adds a sibling heading after the whole section, following the document spacing', () => {
    const md = '# R\n## A\n### A1\n## B\n';
    expect(check(md, addSibling(md, outline(md), idOf(md, 'A'), 'A2'))).toBe('# R\n## A\n### A1\n## A2\n## B\n');
    const spaced = '# R\n\n## A\n\n## B\n';
    expect(check(spaced, addSibling(spaced, outline(spaced), idOf(spaced, 'A'), 'A2'))).toBe(
      '# R\n\n## A\n\n## A2\n\n## B\n',
    );
  });

  it('uses ## for the first heading under a virtual root, and # when # headings exist', () => {
    expect(check('intro\n', addChild('intro\n', outline('intro\n'), 'root', 'X'))).toBe('intro\n\n## X\n');
    const md = '# A\n\n# B\n';
    expect(check(md, addChild(md, outline(md), 'root', 'C'))).toBe('# A\n\n# B\n\n# C\n');
  });

  it('starts a list after a paragraph with a blank line', () => {
    const md = '###### Deep\ntext\n';
    // Level 7 does not exist, so the child becomes a list item.
    expect(check(md, addChild(md, outline(md), idOf(md, 'Deep'), 'x'))).toBe('###### Deep\ntext\n\n- x\n');
  });

  it('has no siblings for the root', () => {
    expect(addSibling('# R\n', outline('# R\n'), 'root', 'x')).toBeNull();
  });
});

// --- delete ----------------------------------------------------------------------------

describe('deleteNode', () => {
  it('removes a heading section with its body and sub-sections', () => {
    const md = '# R\n\n## A\n\na\n\n### A1\n\n## B\n\nb\n';
    const r = deleteNode(md, outline(md), idOf(md, 'A'));
    expect(check(md, r)).toBe('# R\n\n## B\n\nb\n');
    expect(findNodeAtOffset(outline(r!.text), r!.focus).title).toBe('R');
  });

  it('removes a list item with its nested items and focuses the previous sibling', () => {
    const md = '# R\n- a\n- b\n  - b1\n- c\n';
    const r = deleteNode(md, outline(md), idOf(md, 'b'));
    expect(check(md, r)).toBe('# R\n- a\n- c\n');
    expect(findNodeAtOffset(outline(r!.text), r!.focus).title).toBe('a');
  });

  it('removes the last section and keeps one trailing newline', () => {
    const md = '# R\n\n## A\n\n## B\n\n';
    expect(check(md, deleteNode(md, outline(md), idOf(md, 'B')))).toBe('# R\n\n## A\n');
  });

  it('cannot delete the root', () => {
    expect(deleteNode('# R\n', outline('# R\n'), 'root')).toBeNull();
  });
});

// --- move ------------------------------------------------------------------------------

describe('moveNode', () => {
  it('reorders sibling sections, copying them byte-for-byte', () => {
    const md = '# R\n\n## A\n\n*a* body\n\n## B\n\nb body\n';
    expect(move(md, 'B', 'before', 'A')).toBe('# R\n\n## B\n\nb body\n\n## A\n\n*a* body\n');
  });

  it('nests a section under another heading one level deeper, shifting its sub-headings', () => {
    const md = '# R\n\n## A\n\n## B\n\nb\n\n### B1\n';
    const out = move(md, 'B', 'child', 'A');
    expect(out).toBe('# R\n\n## A\n\n### B\n\nb\n\n#### B1\n');
    expect(shape(outline(out))).toEqual({ R: [{ A: [{ B: ['B1'] }] }] });
  });

  it('turns a heading section into list items when dropped into a list (D-5)', () => {
    const md = '# R\n\n## L\n\n- x\n- y\n\n## H\n\nh body\n\n### H1\n';
    const out = move(md, 'H', 'after', 'x');
    expect(out).toBe('# R\n\n## L\n\n- x\n- H\n\n  h body\n\n  - H1\n- y\n');
    expect(shape(outline(out))).toEqual({ R: [{ L: ['x', { H: ['H1'] }, 'y'] }] });
    const h = allNodes(outline(out)).find((n) => n.title === 'H')!;
    expect(h.bodyRanges.map(([s, e]) => out.slice(s, e))).toEqual(['h body']);
  });

  it('turns a list item into a heading when dropped next to a heading, keeping its sub-list', () => {
    const md = '# R\n\n## A\n\n- x\n\n  x body\n\n  - x1\n\n## B\n';
    const out = move(md, 'x', 'after', 'A');
    expect(out).toBe('# R\n\n## A\n\n## x\n\nx body\n\n- x1\n\n## B\n');
    expect(shape(outline(out))).toEqual({ R: ['A', { x: ['x1'] }, 'B'] });
  });

  it('keeps a moved list item in the list when the target heading already ends with a list', () => {
    const md = '# R\n## A\n- a1\n## B\n- b1\n';
    expect(move(md, 'b1', 'child', 'A')).toBe('# R\n## A\n- a1\n- b1\n## B\n');
  });

  it('re-indents a list item and its nested lines when moving between levels', () => {
    const md = '# R\n- a\n- b\n  - b1\n    - b2\n';
    const out = move(md, 'b', 'child', 'a');
    expect(out).toBe('# R\n- a\n  - b\n    - b1\n      - b2\n');
    const back = move(out, 'b', 'after', 'a');
    expect(back).toBe(md);
  });

  it('adapts the marker and indentation to an ordered target list', () => {
    const md = '# R\n1. one\n2. two\n- loose\n  - nested\n';
    const out = move(md, 'loose', 'after', 'one');
    expect(out).toBe('# R\n1. one\n1. loose\n   - nested\n2. two\n');
  });

  it('keeps the checkbox when a task item becomes a nested item of a converted heading', () => {
    const md = '# R\n## T\n- [ ] todo\n## L\n- x\n';
    const out = move(md, 'T', 'child', 'x');
    expect(out).toBe('# R\n## L\n- x\n  - T\n    - [ ] todo\n');
  });

  it('rejects moving the root, onto itself or into its own subtree', () => {
    const md = '# R\n## A\n### A1\n';
    const t = outline(md);
    expect(moveNode(md, t, 'root', { kind: 'child', targetId: idOf(md, 'A') })).toBeNull();
    expect(moveNode(md, t, idOf(md, 'A'), { kind: 'child', targetId: idOf(md, 'A') })).toBeNull();
    expect(moveNode(md, t, idOf(md, 'A'), { kind: 'child', targetId: idOf(md, 'A1') })).toBeNull();
    expect(moveNode(md, t, idOf(md, 'A'), { kind: 'before', targetId: 'root' })).toBeNull();
  });

  it('returns null when the move changes nothing', () => {
    const md = '# R\n## A\n## B\n';
    expect(moveNode(md, outline(md), idOf(md, 'A'), { kind: 'before', targetId: idOf(md, 'B') })).toBeNull();
  });

  it('reports the moved node through focus', () => {
    const md = '# R\n\n## A\n\n## B\n';
    const r = moveNode(md, outline(md), idOf(md, 'A'), { kind: 'after', targetId: idOf(md, 'B') })!;
    expect(findNodeAtOffset(outline(r.text), r.focus).title).toBe('A');
  });
});

describe('minimalEdit', () => {
  it('touches only the changed span', () => {
    expect(minimalEdit('abcdef', 'abXYef')).toEqual({ from: 2, to: 4, insert: 'XY' });
    expect(minimalEdit('same', 'same')).toEqual({ from: 4, to: 4, insert: '' });
  });
});
