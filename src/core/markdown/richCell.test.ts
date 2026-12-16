import { describe, expect, it } from 'vitest';
import { cellRuns, richCellRuns, runsToMarkdown, type Run } from './richCell';
import { escapeCell } from './table';
import { colorFromCss } from './textColor';

const t = (text: string, bold = false, color: Run['color'] = null): Run => ({ text, bold, color });

describe('richCellRuns: cells edited as they look', () => {
  it.each([
    '사과',
    '**1**',
    '배 **굵게** 끝',
    '<span style="color:red">빨강</span> 글',
    '<span style="color:blue">a **b**</span>',
    '첫 줄<br>**둘째** 줄',
    '&nbsp;&nbsp;앞 공백',
    '',
    '2*3',
    '2026. 12. 16',
    '1. 사과',
    '- 항목',
    '# 제목',
    '> 인용',
    '1)',
    '---',
    'https://a.com 참고',
    'a@b.com',
  ])('%j comes back unchanged', (raw) => {
    const runs = richCellRuns(raw);
    expect(runs).not.toBeNull();
    expect(escapeCell(runsToMarkdown(runs!))).toBe(raw);
  });

  it.each([
    '[링크](https://a.b)',
    '[https://a.com](https://a.com)',
    '`코드`',
    '*기울임*',
    '~~취소~~',
    'a\\*b',
    '&lt;b&gt;',
    '<br/>',
    '**<span style="color:red">x</span>**',
    '<span style="color: red">x</span>',
  ])('%j is edited as markdown', (raw) => {
    expect(richCellRuns(raw)).toBeNull();
  });

  it('reads bold and colour', () => {
    expect(cellRuns('a **b** <span style="color:green">c</span>')).toEqual([
      t('a '),
      t('b', true),
      t(' '),
      t('c', false, 'green'),
    ]);
  });
});

describe('runsToMarkdown', () => {
  it('keeps spaces outside the bold marks', () => {
    expect(runsToMarkdown([t('a'), t(' b ', true), t('c')])).toBe('a **b** c');
  });

  it('puts runs of one colour in one span, bold inside it', () => {
    expect(runsToMarkdown([t('x', false, 'red'), t('y', true, 'red'), t('z')])).toBe(
      '<span style="color:red">x**y**</span>z',
    );
  });

  it('writes typed text as it is: typed marks format the cell once saved', () => {
    expect(runsToMarkdown([t('[a](b) '), t('c', true)])).toBe('[a](b) **c**');
  });

  it('merges neighbouring runs of the same look', () => {
    expect(runsToMarkdown([t('a', true), t('b', true), t('\n'), t('c')])).toBe('**ab**\nc');
  });
});

describe('colorFromCss', () => {
  it('knows the three colours however they are written', () => {
    expect(colorFromCss('rgb(224, 49, 49)')).toBe('red');
    expect(colorFromCss('#2f9e44')).toBe('green');
    expect(colorFromCss('blue')).toBe('blue');
    expect(colorFromCss('rgb(31, 35, 40)')).toBeNull();
  });
});
