import { describe, expect, it } from 'vitest';
import { renderBlocks } from '../markdown/blocks';
import { foldState, foldToLevel, unfoldAt } from './fold';
import { allNodes, buildOutline } from './outline';
import { stableKeys } from './navigation';

const md = [
  '# 프로젝트',
  '',
  '소개 문단',
  '',
  '## 기능',
  '',
  '기능 설명',
  '',
  '### 에디터',
  '',
  '- 편집',
  '- 저장',
  '',
  '## 일정',
  '',
  '1주차',
  '',
].join('\n');

function setup(text = md) {
  const outline = buildOutline(text, 'f');
  const keys = stableKeys(outline);
  const blocks = renderBlocks(text);
  const keyOf = (title: string) => keys.get(allNodes(outline).find((n) => n.title === title)!.id)!;
  const startOf = (src: string) => text.indexOf(src);
  return { outline, keys, blocks, keyOf, startOf };
}

describe('foldState', () => {
  it('offers every heading except the root heading', () => {
    const { outline, keys, blocks, startOf } = setup();
    const s = foldState(blocks, outline, keys, new Set());
    expect([...s.headings.keys()]).toEqual([startOf('## 기능'), startOf('### 에디터'), startOf('## 일정')]);
    expect(s.hidden.size).toBe(0);
  });

  it('a folded heading hides its section, sub-headings included, up to the next heading of its level', () => {
    const { outline, keys, blocks, keyOf, startOf } = setup();
    const s = foldState(blocks, outline, keys, new Set([keyOf('기능')]));
    expect([...s.hidden]).toEqual([startOf('기능 설명'), startOf('### 에디터'), startOf('- 편집')]);
    expect(s.hiddenCount.get(startOf('## 기능'))).toBe(3);
    expect(s.hidden.has(startOf('## 일정'))).toBe(false);
  });

  it('a folded sub-heading hides only its own part', () => {
    const { outline, keys, blocks, keyOf, startOf } = setup();
    const s = foldState(blocks, outline, keys, new Set([keyOf('에디터')]));
    expect([...s.hidden]).toEqual([startOf('- 편집')]);
  });

  it('the fold survives an edit above the heading (stable keys)', () => {
    const { keyOf } = setup();
    const folded = new Set([keyOf('기능')]);
    const edited = md.replace('소개 문단', '소개 문단이 길어졌습니다\n\n새 문단');
    const after = setup(edited);
    const s = foldState(after.blocks, after.outline, after.keys, folded);
    expect(s.hidden.has(after.startOf('기능 설명'))).toBe(true);
  });
});

describe('unfoldAt / foldToLevel', () => {
  it('unfolds the headings that hide an offset', () => {
    const { outline, keys, keyOf, startOf } = setup();
    const folded = new Set([keyOf('기능'), keyOf('에디터'), keyOf('일정')]);
    expect(unfoldAt(outline, keys, folded, startOf('저장'))).toBe(true);
    expect(folded).toEqual(new Set([keyOf('일정')]));
    // The heading line itself is visible: nothing to unfold.
    expect(unfoldAt(outline, keys, folded, startOf('## 일정'))).toBe(false);
  });

  it('folds headings of a level and deeper, unfolds the rest; null unfolds all', () => {
    const { outline, keys, keyOf } = setup();
    const folded = new Set([keyOf('기능')]);
    foldToLevel(outline, keys, folded, 3);
    expect(folded).toEqual(new Set([keyOf('에디터')]));
    foldToLevel(outline, keys, folded, 2);
    expect(folded).toEqual(new Set([keyOf('기능'), keyOf('에디터'), keyOf('일정')]));
    foldToLevel(outline, keys, folded, null);
    expect(folded.size).toBe(0);
  });

  it('keeps collapsed list items of the mind map', () => {
    const { outline, keys } = setup();
    const folded = new Set(['list-item-key']);
    foldToLevel(outline, keys, folded, null);
    expect(folded).toEqual(new Set(['list-item-key']));
  });
});
