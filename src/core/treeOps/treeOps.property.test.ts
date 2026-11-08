/**
 * Property tests: random documents × random operations.
 *
 * For every operation the parsed result must equal the same operation applied
 * to a plain tree of titles, and every body paragraph must still belong to its
 * node. This is what guarantees "drag a node in the mind map → the markdown
 * section moves with everything in it" (PRD success criterion 2).
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { allNodes, buildOutline, type OutlineNode } from '../outline/outline';
import { addChild, addSibling, applyEdit, deleteNode, moveNode, renameNode, type DropTarget } from './treeOps';

// --- random markdown documents ------------------------------------------------------------

interface Entry {
  kind: 'heading' | 'list';
  level: number; // heading level 1..6
  indent: number; // wanted list nesting
  body: boolean;
  marker: '-' | '*' | '1.';
}

const entryArb: fc.Arbitrary<Entry> = fc.record({
  kind: fc.constantFrom<'heading' | 'list'>('heading', 'list', 'list'),
  level: fc.integer({ min: 1, max: 6 }),
  indent: fc.integer({ min: 0, max: 3 }),
  body: fc.boolean(),
  marker: fc.constantFrom<Entry['marker']>('-', '-', '*', '1.'),
});

/** Renders entries as markdown with unique titles n0, n1, … and bodies "body nK". */
function render(entries: Entry[], blankLines: boolean): string {
  let out = '';
  let listDepth = -1; // nesting of the previous list item, -1 when not in a list
  entries.forEach((e, i) => {
    const title = `n${i}`;
    if (e.kind === 'heading') {
      if (out) out += listDepth >= 0 || blankLines ? '\n' : '';
      out += `${'#'.repeat(e.level)} ${title}\n`;
      if (e.body) out += `\nbody ${title}\n`;
      if (e.body || blankLines) out += '\n';
      listDepth = -1;
    } else {
      const depth = Math.min(e.indent, listDepth + 1);
      // 3-space steps so nesting works under "1." too; bodies sit at the item's content column.
      const pad = '   '.repeat(depth);
      out += `${pad}${e.marker} ${title}\n`;
      if (e.body) out += `\n${pad}${' '.repeat(e.marker.length + 1)}body ${title}\n\n`;
      listDepth = depth;
    }
  });
  return out;
}

const docArb = fc
  .tuple(fc.array(entryArb, { minLength: 1, maxLength: 12 }), fc.boolean())
  .map(([entries, blank]) => render(entries, blank));

// --- plain trees of titles --------------------------------------------------------------------

interface Plain {
  title: string;
  children: Plain[];
}

const toPlain = (n: OutlineNode): Plain => ({ title: n.title, children: n.children.map(toPlain) });

/** The visible top level: a virtual root (file name) is not a real node. */
const forest = (root: OutlineNode): Plain[] =>
  root.kind === 'root' && root.depth === 0 ? root.children.map(toPlain) : [toPlain(root)];

function locate(trees: Plain[], title: string): { list: Plain[]; index: number } | null {
  for (const [index, t] of trees.entries()) {
    if (t.title === title) return { list: trees, index };
    const hit = locate(t.children, title);
    if (hit) return hit;
  }
  return null;
}

/** Children list of a node; the virtual root's children are the forest itself. */
function childrenOf(trees: Plain[], node: OutlineNode): Plain[] {
  if (node.kind === 'root' && node.depth === 0) return trees;
  const at = locate(trees, node.title)!;
  return at.list[at.index].children;
}

function plainMove(trees: Plain[], title: string, kind: DropTarget['kind'], target: OutlineNode): Plain[] {
  const next = structuredClone(trees);
  const from = locate(next, title)!;
  const [moving] = from.list.splice(from.index, 1);
  if (kind === 'child') {
    childrenOf(next, target).push(moving);
  } else {
    const at = locate(next, target.title)!;
    at.list.splice(kind === 'after' ? at.index + 1 : at.index, 0, moving);
  }
  return next;
}

// --- helpers ----------------------------------------------------------------------------------

// 400 cases per property for everyday runs (verified locally with 5,000 on 2026-11-08).
const RUNS = { numRuns: 400 };
const outline = (md: string) => buildOutline(md, 'FILE');

function bodiesStayWithTheirNodes(md: string) {
  const tree = outline(md);
  for (const node of allNodes(tree)) {
    const own = node.bodyRanges.map(([s, e]) => md.slice(s, e)).join('\n');
    for (const m of own.matchAll(/body (n\d+)/g)) {
      expect(m[1], `body of ${m[1]} ended up under ${node.title}`).toBe(node.title);
    }
  }
  const count = (md.match(/body n\d+/g) ?? []).length;
  return count;
}

/** Picks a node index and a target index from the document's nodes. */
const pickArb = fc.record({
  a: fc.nat(),
  b: fc.nat(),
  kind: fc.constantFrom<DropTarget['kind']>('child', 'before', 'after'),
});

// --- properties ---------------------------------------------------------------------------------

describe('treeOps properties', () => {
  it('generated documents parse with every body under its own node', () => {
    fc.assert(
      fc.property(docArb, (md) => {
        bodiesStayWithTheirNodes(md);
      }),
      RUNS,
    );
  });

  it('moveNode == moving in a plain tree, and nothing is lost', () => {
    fc.assert(
      fc.property(docArb, pickArb, (md, pick) => {
        const tree = outline(md);
        const nodes = allNodes(tree);
        const node = nodes[pick.a % nodes.length];
        const target = nodes[pick.b % nodes.length];
        const result = moveNode(md, tree, node.id, { kind: pick.kind, targetId: target.id });

        const invalid =
          node.kind === 'root' ||
          node === target ||
          allNodes(node).includes(target) ||
          (pick.kind !== 'child' && target.kind === 'root');
        if (invalid) {
          expect(result).toBeNull();
          return;
        }
        const expected = plainMove(forest(tree), node.title, pick.kind, target);
        if (!result) {
          // A move that changes nothing returns null; the plain tree must agree.
          expect(expected).toEqual(forest(tree));
          return;
        }
        expect(applyEdit(md, result.edit)).toBe(result.text);
        const after = outline(result.text);
        expect(forest(after)).toEqual(expected);
        expect(bodiesStayWithTheirNodes(result.text)).toBe(bodiesStayWithTheirNodes(md));
      }),
      RUNS,
    );
  });

  it('deleteNode removes exactly that subtree', () => {
    fc.assert(
      fc.property(docArb, fc.nat(), (md, a) => {
        const tree = outline(md);
        const nodes = allNodes(tree);
        const node = nodes[a % nodes.length];
        const result = deleteNode(md, tree, node.id);
        if (node.kind === 'root') {
          expect(result).toBeNull();
          return;
        }
        const expected = structuredClone(forest(tree));
        const at = locate(expected, node.title)!;
        at.list.splice(at.index, 1);
        expect(applyEdit(md, result!.edit)).toBe(result!.text);
        expect(forest(outline(result!.text))).toEqual(expected);
        bodiesStayWithTheirNodes(result!.text);
      }),
      RUNS,
    );
  });

  it('addChild / addSibling insert exactly one node in the right place', () => {
    fc.assert(
      fc.property(docArb, fc.nat(), fc.boolean(), (md, a, asChild) => {
        const tree = outline(md);
        const nodes = allNodes(tree);
        const node = nodes[a % nodes.length];
        const result = asChild ? addChild(md, tree, node.id, 'NEW') : addSibling(md, tree, node.id, 'NEW');
        if (!asChild && node.kind === 'root') {
          expect(result).toBeNull();
          return;
        }
        const expected = structuredClone(forest(tree));
        const fresh = { title: 'NEW', children: [] };
        if (asChild) childrenOf(expected, node).push(fresh);
        else {
          const at = locate(expected, node.title)!;
          at.list.splice(at.index + 1, 0, fresh);
        }
        expect(applyEdit(md, result!.edit)).toBe(result!.text);
        const after = outline(result!.text);
        expect(forest(after)).toEqual(expected);
        bodiesStayWithTheirNodes(result!.text);
      }),
      RUNS,
    );
  });

  it('renameNode changes only that label', () => {
    fc.assert(
      fc.property(docArb, fc.nat(), (md, a) => {
        const tree = outline(md);
        const nodes = allNodes(tree).filter((n) => !(n.kind === 'root' && n.depth === 0));
        if (nodes.length === 0) return;
        const node = nodes[a % nodes.length];
        const result = renameNode(md, tree, node.id, 'RENAMED')!;
        expect(result.edit.insert).toBe('RENAMED');
        const expected = JSON.parse(
          JSON.stringify(forest(tree)).replace(`"title":"${node.title}"`, '"title":"RENAMED"'),
        );
        expect(forest(outline(result.text))).toEqual(expected);
      }),
      RUNS,
    );
  });
});
