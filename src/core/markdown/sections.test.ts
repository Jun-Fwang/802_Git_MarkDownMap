import { describe, expect, it } from 'vitest';
import { renderBlocks } from './blocks';
import { headingLevels, sectionEdit, splitSections, unescapeCalloutMarkers } from './sections';

const DOC = [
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
  '* 편집',
  '* 저장',
  '',
  '## 일정',
  '',
  '1주차',
  '',
].join('\n');

const apply = (src: string, e: { from: number; to: number; insert: string } | null) =>
  e ? src.slice(0, e.from) + e.insert + src.slice(e.to) : src;

const sectionTexts = (md: string, hidden?: Set<number>) =>
  splitSections(renderBlocks(md), headingLevels(md), hidden).map((s) => md.slice(s.from, s.to));

describe('splitSections', () => {
  it('starts a section at each heading of the top level, sub-headings included', () => {
    expect(sectionTexts(DOC)).toEqual([
      '# 프로젝트\n\n소개 문단',
      '## 기능\n\n기능 설명\n\n### 에디터\n\n* 편집\n* 저장',
      '## 일정\n\n1주차',
    ]);
  });

  it('uses # as the top level when there are several # headings', () => {
    const md = '# A\n\na\n\n## A1\n\n# B\n\nb\n';
    expect(sectionTexts(md)).toEqual(['# A\n\na\n\n## A1', '# B\n\nb']);
  });

  it('a document without headings is one section', () => {
    expect(sectionTexts('하나\n\n- 둘\n\n셋\n')).toEqual(['하나\n\n- 둘\n\n셋']);
  });

  it('hidden blocks (a folded heading) split the section around them', () => {
    const hidden = new Set([DOC.indexOf('* 편집')]);
    expect(sectionTexts(DOC, hidden)).toEqual([
      '# 프로젝트\n\n소개 문단',
      '## 기능\n\n기능 설명\n\n### 에디터',
      '## 일정\n\n1주차',
    ]);
  });
});

describe('sectionEdit', () => {
  const from = DOC.indexOf('## 기능');
  const to = DOC.indexOf('* 저장') + '* 저장'.length;
  // What the editor makes of the section: its own bullets.
  const initial = '## 기능\n\n기능 설명\n\n### 에디터\n\n- 편집\n- 저장\n';

  it('changes only the edited block; the others keep their text exactly', () => {
    const final = '## 기능\n\n기능 설명을 고침\n\n### 에디터\n\n- 편집\n- 저장\n';
    const out = apply(DOC, sectionEdit(DOC, from, to, initial, final));
    expect(out).toBe(DOC.replace('기능 설명', '기능 설명을 고침'));
  });

  it('nothing changed: no edit', () => {
    expect(sectionEdit(DOC, from, to, initial, initial)).toBeNull();
  });

  it('deleting several blocks and pasting headings and lists over them', () => {
    const final = '## 기능\n\n### 새 제목\n\n- 가\n- 나\n\n### 에디터\n\n- 편집\n- 저장\n';
    const out = apply(DOC, sectionEdit(DOC, from, to, initial, final));
    expect(out).toBe(DOC.replace('기능 설명\n\n### 에디터', '### 새 제목\n\n- 가\n- 나\n\n### 에디터'));
    // The untouched list keeps its `*` bullets.
    expect(out).toContain('* 편집\n* 저장');
  });

  it('emptying the section removes it', () => {
    const out = apply(DOC, sectionEdit(DOC, from, to, initial, ''));
    expect(out).toBe('# 프로젝트\n\n소개 문단\n\n## 일정\n\n1주차\n');
  });

  it('keeps callouts and mind-map style comments', () => {
    const md = '## A <!-- mm:{"bg":"#f28b82"} -->\n\n> [!note|yellow]\n> 안\n\n끝\n';
    const ini = '## A <!-- mm:{"bg":"#f28b82"} -->\n\n> \\[!note|yellow]\n> 안\n\n끝\n';
    const fin = '## A <!-- mm:{"bg":"#f28b82"} -->\n\n> \\[!note|yellow]\n> 안\n\n끝 고침\n';
    const out = apply(md, sectionEdit(md, 0, md.length - 1, ini, fin));
    expect(out).toBe(md.replace('끝', '끝 고침'));
    // An edited callout gets its marker back.
    const fin2 = ini.replace('> 안', '> 안 고침');
    expect(apply(md, sectionEdit(md, 0, md.length - 1, ini, fin2))).toBe(md.replace('> 안', '> 안 고침'));
  });

  it('unescapes only callout markers at the start of a quote', () => {
    expect(unescapeCalloutMarkers('> \\[!tip] a\n> > \\[!note]\n\\[!not] quote')).toBe(
      '> [!tip] a\n> > [!note]\n\\[!not] quote',
    );
  });
});
