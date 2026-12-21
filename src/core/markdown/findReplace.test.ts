import { describe, expect, it } from 'vitest';
import { findAll, findShown, replaceAllInBlocks, replaceInBlock } from './findReplace';

const apply = (text: string, e: { from: number; to: number; insert: string }) =>
  text.slice(0, e.from) + e.insert + text.slice(e.to);

describe('findAll', () => {
  it('finds every match, ignoring case unless asked', () => {
    expect(findAll('Apple apple APPLE', 'apple')).toEqual([0, 6, 12]);
    expect(findAll('Apple apple APPLE', 'apple', true)).toEqual([6]);
    expect(findAll('aaaa', 'aa')).toEqual([0, 2]);
    expect(findAll('abc', '')).toEqual([]);
  });
});

describe('findShown', () => {
  it('leaves out link targets, reference definitions and html tags', () => {
    const src = '[cat](cat.md) ![cat](cat.png) <span title="cat">cat</span>\n[cat]: cat.md';
    expect(findShown(src, 'cat').map((at) => src.slice(at - 1, at + 4))).toEqual(['[cat]', '[cat]', '>cat<']);
  });
});

describe('replaceInBlock', () => {
  const text = '# 사과\n\n사과는 **사과**다.\n\n사과 끝\n';
  const from = text.indexOf('사과는');
  const to = text.indexOf('\n\n사과 끝');

  it('replaces the n-th match inside the block only', () => {
    const edit = replaceInBlock(text, from, to, '사과', 1, 2, '배')!;
    expect(apply(text, edit)).toBe('# 사과\n\n사과는 **배**다.\n\n사과 끝\n');
  });

  it('gives null when the block has no such match', () => {
    expect(replaceInBlock(text, from, to, '사과', 2, 2, '배')).toBeNull();
    // The Preview showed three (one across the bold mark): which is which is not known.
    expect(replaceInBlock(text, from, to, '사과', 0, 3, '배')).toBeNull();
  });
});

describe('replaceAllInBlocks', () => {
  it('replaces in the given blocks only, as one edit', () => {
    const text = 'a cat\n\n[cat](cat.md)\n\ncat cat\n';
    const blocks = [
      { from: 0, to: 5, seen: 1 },
      { from: text.indexOf('cat cat'), to: text.length - 1, seen: 2 },
    ];
    const result = replaceAllInBlocks(text, blocks, 'CAT', 'dog')!;
    expect(result.count).toBe(3);
    expect(apply(text, result.edit)).toBe('a dog\n\n[cat](cat.md)\n\ndog dog\n');
  });

  it('replaces the link text, not its target, and skips blocks that do not add up', () => {
    const text = '[cat](cat.md)\n\nc**at** cat\n';
    const blocks = [
      { from: 0, to: 13, seen: 1 },
      { from: 15, to: text.length - 1, seen: 2 },
    ];
    const result = replaceAllInBlocks(text, blocks, 'cat', 'dog')!;
    expect(result.count).toBe(1);
    expect(apply(text, result.edit)).toBe('[dog](cat.md)\n\nc**at** cat\n');
  });

  it('gives null when nothing matched', () => {
    expect(replaceAllInBlocks('abc', [{ from: 0, to: 3, seen: 1 }], 'x', 'y')).toBeNull();
  });
});
