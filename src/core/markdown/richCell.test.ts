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
    '&#xBC30;**(국산)**',
    '**사과(국산)**&#xB294; 맛있다',
  ])('%j comes back unchanged', (raw) => {
    const runs = richCellRuns(raw);
    expect(runs).not.toBeNull();
    expect(escapeCell(runsToMarkdown(runs!))).toBe(raw);
  });

  it.each([
    '[링크](https://a.b)',
    '`코드`',
    '*기울임*',
    '~~취소~~',
    '&lt;b&gt;',
    '<br/>',
    // Written back as `**사과**`, which would be bold.
    '\\*\\*사과\\*\\*',
  ])('%j is edited as markdown', (raw) => {
    expect(richCellRuns(raw)).toBeNull();
  });

  // Written another way, but read the same (M206 44번): edited as they look, and written
  // back as the right-hand side only once edited.
  it.each([
    ['a\\*b', 'a*b'],
    ['__사과__ 는', '**사과** 는'],
    ['[https://a.com](https://a.com)', 'https://a.com'],
    ['**a &amp; b**', '**a & b**'],
    ['배\\*\\*(국산)\\*\\*', '배**(국산)**'],
    ['**<span style="color:red">x</span>**', '<span style="color:red">**x**</span>'],
    ['<span style="color: red">x</span>', '<span style="color:red">x</span>'],
  ])('%j is edited as it looks, written as %j', (raw, written) => {
    const runs = richCellRuns(raw);
    expect(runs).not.toBeNull();
    expect(escapeCell(runsToMarkdown(runs!))).toBe(written);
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

  it('writes a letter next to a `**` that touches punctuation as a reference, so it is bold', () => {
    expect(runsToMarkdown([t('배'), t('(국산)', true)])).toBe('&#xBC30;**(국산)**');
    expect(runsToMarkdown([t('50%', true), t('를')])).toBe('**50%**&#xB97C;');
    // A `\` typed before the letter stays a backslash, not an escape of the `&`.
    expect(runsToMarkdown([t('a\\b'), t('(c)', true)])).toBe('a\\\\&#x62;**(c)**');
    // Spaces, punctuation and the cell's edges let it be bold as it is.
    expect(runsToMarkdown([t('사과'), t('는', true)])).toBe('사과**는**');
    expect(runsToMarkdown([t('('), t('(국산)', true), t(')')])).toBe('(**(국산)**)');
    expect(runsToMarkdown([t('배 '), t('(국산)', true)])).toBe('배 **(국산)**');
    expect(runsToMarkdown([t('(국산)', true, 'red'), t('는')])).toBe('<span style="color:red">**(국산)**</span>는');
    for (const runs of [
      [t('배'), t('(국산)', true)],
      [t('사과(국산)', true), t('는 맛있다')],
      [t('50%', true), t('를')],
      [t('a\\b'), t('(c)', true)],
    ]) {
      expect(cellRuns(escapeCell(runsToMarkdown(runs)))).toEqual(runs);
    }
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
