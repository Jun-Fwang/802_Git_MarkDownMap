import { describe, expect, it } from 'vitest';
import { cellRect, parseTsv, toHtmlTable, toTsv } from './tableClipboard';

describe('cellRect', () => {
  it('orders the corners whichever way the drag went', () => {
    expect(cellRect({ row: 3, col: 0 }, { row: 1, col: 2 })).toEqual({ top: 1, left: 0, bottom: 3, right: 2 });
  });
});

describe('toTsv', () => {
  it('joins cells with tabs and rows with line breaks', () => {
    expect(
      toTsv([
        ['a', 'b'],
        ['1', '2'],
      ]),
    ).toBe('a\tb\n1\t2');
  });

  it('quotes cells with lines, tabs or quotes', () => {
    expect(toTsv([['첫\n둘', 'say "hi"', 'x\ty']])).toBe('"첫\n둘"\t"say ""hi"""\t"x\ty"');
  });
});

describe('toHtmlTable', () => {
  it('makes the first row a header row when it is one', () => {
    expect(toHtmlTable([['이름'], ['<strong>1</strong>']], true)).toBe(
      '<table><tr><th>이름</th></tr><tr><td><strong>1</strong></td></tr></table>',
    );
  });

  it('keeps a line break inside its cell in Excel', () => {
    expect(toHtmlTable([['a<br>b']], false)).toBe(
      '<table><tr><td>a<br style="mso-data-placement:same-cell">b</td></tr></table>',
    );
  });
});

describe('parseTsv', () => {
  it('reads rows and cells as Excel copies them (Windows line breaks, a last line break)', () => {
    expect(parseTsv('가\t1\r\n나\t2\r\n')).toEqual([
      ['가', '1'],
      ['나', '2'],
    ]);
  });

  it('reads a quoted cell with a line break, a tab and quotes; pads short rows', () => {
    expect(parseTsv('"a\nb"\t"say ""hi""\t!"\nc')).toEqual([
      ['a\nb', 'say "hi"\t!'],
      ['c', ''],
    ]);
  });

  it('is null for one cell, and reads what toTsv writes', () => {
    expect(parseTsv('just text\r\n')).toBeNull();
    const rows = [
      ['x', 'a\nb'],
      ['"q"', ''],
    ];
    expect(parseTsv(toTsv(rows))).toEqual(rows);
  });
});
