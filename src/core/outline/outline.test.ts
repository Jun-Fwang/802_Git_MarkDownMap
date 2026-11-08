import { describe, expect, it } from 'vitest';
import { buildOutline, hasPreview, sliceRange, type OutlineNode } from './outline';

/** Compact view of a tree: "title[children...]". */
const shape = (n: OutlineNode): unknown => (n.children.length ? { [n.title]: n.children.map(shape) } : n.title);

const find = (n: OutlineNode, title: string): OutlineNode | undefined =>
  n.title === title ? n : n.children.map((c) => find(c, title)).find(Boolean);

describe('buildOutline', () => {
  it('uses a leading, unique # heading as the root (D-3)', () => {
    const md = '# 프로젝트\n\n## 기능\n- 에디터\n- 미리보기\n\n## 일정\n1주차에 할 일들...\n';
    const tree = buildOutline(md, 'file');
    expect(shape(tree)).toEqual({ 프로젝트: [{ 기능: ['에디터', '미리보기'] }, '일정'] });
    expect(tree.kind).toBe('root');
    expect(sliceRange(md, tree.titleRange!)).toBe('# 프로젝트');
    const schedule = find(tree, '일정')!;
    expect(schedule.bodyRanges.map((r) => sliceRange(md, r))).toEqual(['1주차에 할 일들...']);
  });

  it('uses a virtual root named after the file when there are several # headings', () => {
    const tree = buildOutline('# A\n\ntext\n\n# B\n', 'notes');
    expect(shape(tree)).toEqual({ notes: ['A', 'B'] });
    expect(tree.titleRange).toBeNull();
    expect(tree.depth).toBe(0);
  });

  it('uses a virtual root when the # heading is not the first block', () => {
    const tree = buildOutline('intro\n\n# Title\n', 'notes');
    expect(shape(tree)).toEqual({ notes: ['Title'] });
    expect(tree.bodyRanges).toHaveLength(1);
  });

  it('nests a skipped heading level directly under the nearest higher heading (D-4)', () => {
    const tree = buildOutline('# A\n### C\n## B\n', 'f');
    expect(shape(tree)).toEqual({ A: ['C', 'B'] });
  });

  it('closes sections at the next heading of the same or higher level', () => {
    const md = '# R\n## A\na body\n### A1\n## B\nb body\n';
    const tree = buildOutline(md, 'f');
    const a = find(tree, 'A')!;
    expect(sliceRange(md, a.sectionRange)).toBe('## A\na body\n### A1\n');
    expect(sliceRange(md, find(tree, 'B')!.sectionRange)).toBe('## B\nb body\n');
    expect(tree.sectionRange).toEqual([0, md.length]);
  });

  it('treats paragraphs inside a list item as its body and nested lists as children (D-1)', () => {
    const md = '# R\n- item\n\n  more text\n\n  - sub 1\n  - sub 2\n- second\n';
    const tree = buildOutline(md, 'f');
    expect(shape(tree)).toEqual({ R: [{ item: ['sub 1', 'sub 2'] }, 'second'] });
    const item = find(tree, 'item')!;
    expect(item.bodyRanges.map((r) => sliceRange(md, r))).toEqual(['more text']);
    expect(item.depth).toBe(2);
    expect(find(tree, 'sub 1')!.depth).toBe(3);
  });

  it('keeps a document without headings or lists as a single root with a body (D-2)', () => {
    const tree = buildOutline('just a paragraph\n\nand another\n', 'memo');
    expect(shape(tree)).toBe('memo');
    expect(tree.bodyRanges).toHaveLength(2);
    expect(hasPreview(tree)).toBe(true);
  });

  it('does not treat # inside a code block as a heading', () => {
    const tree = buildOutline('# R\n```\n# not a heading\n```\n', 'f');
    expect(shape(tree)).toBe('R');
    expect(tree.bodyRanges).toHaveLength(1);
  });

  it('attaches a list after a sub-heading to that sub-heading, not to the previous list item', () => {
    const tree = buildOutline('# R\n## A\n- a1\n### B\n- b1\n', 'f');
    expect(shape(tree)).toEqual({ R: [{ A: ['a1', { B: ['b1'] }] }] });
  });

  it('strips inline markdown from titles and marks task items', () => {
    const tree = buildOutline('# **굵은** `코드` 제목\n- [x] 끝남\n- [ ] 할 일\n', 'f');
    expect(tree.title).toBe('굵은 코드 제목');
    expect(tree.children.map((c) => c.title)).toEqual(['☑ 끝남', '☐ 할 일']);
  });

  it('gives index-path ids', () => {
    const tree = buildOutline('# R\n## A\n- x\n## B\n', 'f');
    expect(tree.id).toBe('root');
    expect(find(tree, 'B')!.id).toBe('root/1');
    expect(find(tree, 'x')!.id).toBe('root/0/0');
  });

  it('handles an empty document', () => {
    const tree = buildOutline('', 'empty');
    expect(tree).toMatchObject({ title: 'empty', children: [], bodyRanges: [], sectionRange: [0, 0] });
    expect(hasPreview(tree)).toBe(false);
  });
});
