import { describe, expect, it } from 'vitest';
import { renderBlocks } from './blocks';
import { MAX_SECTION_CHARS, headingLevels, sectionEdit, splitSections, unescapeCalloutMarkers } from './sections';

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

const sectionTexts = (md: string, hidden?: Set<number>, maxChars?: number) =>
  splitSections(renderBlocks(md), headingLevels(md), hidden, maxChars).map((s) => md.slice(s.from, s.to));

describe('splitSections', () => {
  it('a document within the limit is one section, headings of every level included (M206 item 7)', () => {
    expect(sectionTexts(DOC)).toEqual([DOC.trimEnd()]);
  });

  it('several # headings do not split it either', () => {
    const md = '# A\n\na\n\n## A1\n\n# B\n\nb\n';
    expect(sectionTexts(md)).toEqual([md.trimEnd()]);
  });

  it('a document without headings is one section', () => {
    expect(sectionTexts('하나\n\n- 둘\n\n셋\n')).toEqual(['하나\n\n- 둘\n\n셋']);
  });

  it('hidden blocks (a folded heading) split the document around them', () => {
    const hidden = new Set([DOC.indexOf('* 편집')]);
    expect(sectionTexts(DOC, hidden)).toEqual([
      '# 프로젝트\n\n소개 문단\n\n## 기능\n\n기능 설명\n\n### 에디터',
      '## 일정\n\n1주차',
    ]);
  });

  it('a longer document is split at its top-level headings, sub-headings included', () => {
    expect(sectionTexts(DOC, undefined, 10)).toEqual([
      '# 프로젝트\n\n소개 문단',
      '## 기능\n\n기능 설명\n\n### 에디터\n\n* 편집\n* 저장',
      '## 일정\n\n1주차',
    ]);
  });

  it('neighbouring parts are joined while they stay within the limit', () => {
    const intro = '# 프로젝트\n\n소개 문단';
    const features = '## 기능\n\n기능 설명\n\n### 에디터\n\n* 편집\n* 저장';
    // Room for the intro and the features section, not for the schedule too.
    const limit = DOC.indexOf('## 일정') + 3;
    expect(sectionTexts(DOC, undefined, limit)).toEqual([`${intro}\n\n${features}`, '## 일정\n\n1주차']);
  });

  it('parts are never joined across a fold', () => {
    const md = '# 문서\n\n## 가\n\n가 본문\n\n## 나\n\n나 본문\n\n## 다\n\n다 본문\n';
    const hidden = new Set([md.indexOf('나 본문')]);
    expect(sectionTexts(md, hidden)).toEqual(['# 문서\n\n## 가\n\n가 본문\n\n## 나', '## 다\n\n다 본문']);
  });

  it('the default limit keeps a document of about 15K characters in one piece', () => {
    let md = '# 큰 문서\n';
    for (let i = 0; md.length < MAX_SECTION_CHARS - 200; i++) md += `\n## 섹션 ${i}\n\n본문 ${'글자 '.repeat(30)}\n`;
    expect(sectionTexts(md)).toHaveLength(1);
    md += `\n## 넘침\n\n${'글자 '.repeat(200)}\n`;
    const parts = sectionTexts(md);
    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) expect(part.length).toBeLessThanOrEqual(MAX_SECTION_CHARS);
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

  it('a table edited in the editor keeps the lines of its unchanged rows', () => {
    const doc = '# 표\n\n문단\n\n| 이름 | 값 |\n| --- | ---: |\n| 사과 | 1 |\n| 배 | 2 |\n';
    const init = '# 표\n\n문단\n\n| 이름 |  값 |\n| -- | --: |\n| 사과 |   1 |\n| 배  |   2 |\n';
    const final = '# 표\n\n문단\n\n| 이름  |  값 |\n| --- | --: |\n| 사과  |   1 |\n| 배나무 |   2 |\n';
    const out = apply(doc, sectionEdit(doc, 0, doc.length - 1, init, final));
    expect(out).toBe(doc.replace('| 배 |', '| 배나무 |'));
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
