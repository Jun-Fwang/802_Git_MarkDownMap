import { describe, expect, it } from 'vitest';
import {
  deleteTableColumn,
  deleteTableRow,
  cellEditText,
  escapeCell,
  insertTableColumn,
  insertTableRow,
  setTableCell,
  tableCells,
} from './table';

const TABLE = '| 이름 | 값 |\n| :--- | ---: |\n| a  | 1 |\n| b | `x \\| y` |\n';

describe('tableCells', () => {
  it('reads header and body rows, skipping the delimiter', () => {
    expect(tableCells(TABLE)).toEqual([
      ['이름', '값'],
      ['a', '1'],
      ['b', '`x \\| y`'],
    ]);
  });

  it('pads short rows and works without outer pipes', () => {
    expect(tableCells('a | b\n--- | ---\n1\n')).toEqual([
      ['a', 'b'],
      ['1', ''],
    ]);
  });

  it('is null for something that is not a table', () => {
    expect(tableCells('hello\nworld')).toBeNull();
  });
});

describe('setTableCell', () => {
  it('rewrites only the changed line', () => {
    const out = setTableCell(TABLE, 2, 1, '**2**')!;
    expect(out).toBe('| 이름 | 값 |\n| :--- | ---: |\n| a  | 1 |\n| b | **2** |\n');
  });

  it('changes the header (row 0)', () => {
    expect(setTableCell(TABLE, 0, 0, 'Name')!.split('\n')[0]).toBe('| Name | 값 |');
  });

  it('returns the source unchanged when the cell is the same', () => {
    expect(setTableCell(TABLE, 1, 1, '1')).toBe(TABLE);
  });

  it('stores a line break in a cell as <br> and edits it as one', () => {
    const out = setTableCell(TABLE, 1, 0, '첫 줄\n둘째 줄\n')!;
    expect(out.split('\n')[2]).toBe('| 첫 줄<br>둘째 줄 | 1 |');
    expect(cellEditText(tableCells(out)![1][0])).toBe('첫 줄\n둘째 줄');
    expect(cellEditText('a<BR/>b<br />c')).toBe('a\nb\nc');
  });

  it('escapes pipes and joins lines', () => {
    expect(setTableCell(TABLE, 1, 0, 'x|y\nz')!.split('\n')[2]).toBe('| x\\|y<br>z | 1 |');
  });

  it('keeps an empty edge cell without outer pipes', () => {
    expect(setTableCell('a | b\n--- | ---\n1 | 2', 1, 0, '')).toBe('a | b\n--- | ---\n|  | 2 |');
  });

  it('is null for a cell outside the table', () => {
    expect(setTableCell(TABLE, 5, 0, 'x')).toBeNull();
    expect(setTableCell(TABLE, 1, 2, 'x')).toBeNull();
  });

  it('keeps CRLF line breaks', () => {
    expect(setTableCell('| a |\r\n| - |\r\n| b |\r\n', 1, 0, 'c')).toBe('| a |\r\n| - |\r\n| c |\r\n');
  });
});

describe('rows and columns', () => {
  it('inserts an empty row below the header and at the end', () => {
    expect(insertTableRow(TABLE, 1)!.split('\n')[2]).toBe('|  |  |');
    expect(tableCells(insertTableRow(TABLE, 3)!)!.at(-1)).toEqual(['', '']);
  });

  it('deletes a body row but never the header', () => {
    expect(tableCells(deleteTableRow(TABLE, 1)!)).toEqual([
      ['이름', '값'],
      ['b', '`x \\| y`'],
    ]);
    expect(deleteTableRow(TABLE, 0)).toBeNull();
  });

  it('inserts and deletes columns, keeping alignments', () => {
    const added = insertTableColumn(TABLE, 1)!;
    expect(added.split('\n')[1]).toBe('| :--- | --- | ---: |');
    expect(tableCells(added)![1]).toEqual(['a', '', '1']);
    const removed = deleteTableColumn(TABLE, 0)!;
    expect(removed.split('\n')[1]).toBe('| ---: |');
    expect(tableCells(removed)).toEqual([['값'], ['1'], ['`x \\| y`']]);
  });

  it('does not remove the last column', () => {
    expect(deleteTableColumn('| a |\n| - |\n', 0)).toBeNull();
  });
});

describe('escapeCell', () => {
  it('keeps spaces at the edges of a cell and its lines as &nbsp;', () => {
    expect(escapeCell('  사과  배 ')).toBe('&nbsp;&nbsp;사과  배&nbsp;');
    expect(escapeCell('\n a\n  \n b \n\n')).toBe('&nbsp;a<br><br>&nbsp;b&nbsp;');
    expect(escapeCell('   ')).toBe('');
    expect(cellEditText('&nbsp;&nbsp;사과  배&NBSP;')).toBe('  사과  배 ');
  });

  it('leaves escaped pipes alone', () => {
    expect(escapeCell('a \\| b || c')).toBe('a \\| b \\|\\| c');
  });
});
