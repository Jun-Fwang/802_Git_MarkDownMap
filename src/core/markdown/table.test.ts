import { describe, expect, it } from 'vitest';
import {
  deleteTableColumn,
  deleteTableColumns,
  deleteTableRow,
  deleteTableRows,
  cellEditText,
  escapeCell,
  insertTableColumn,
  insertTableRow,
  mergeTableEdit,
  pasteTableCells,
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

  it('deletes several rows or columns at once (a selected range)', () => {
    const big = '| h1 | h2 | h3 |\n| --- | :---: | --- |\n| a | b | c |\n| d | e | f |\n| g | h | i |\n';
    expect(tableCells(deleteTableRows(big, 1, 2)!)).toEqual([
      ['h1', 'h2', 'h3'],
      ['g', 'h', 'i'],
    ]);
    // From the header: the header stays, the body rows in the range go.
    expect(tableCells(deleteTableRows(big, 0, 1)!)).toEqual([
      ['h1', 'h2', 'h3'],
      ['d', 'e', 'f'],
      ['g', 'h', 'i'],
    ]);
    expect(deleteTableRows(big, 0, 0)).toBeNull();
    expect(tableCells(deleteTableRows(big, 1, 3)!)).toEqual([['h1', 'h2', 'h3']]);

    const cols = deleteTableColumns(big, 1, 2)!;
    expect(cols.split('\n')[1]).toBe('| --- |');
    expect(tableCells(cols)).toEqual([['h1'], ['a'], ['d'], ['g']]);
    expect(deleteTableColumns(big, 0, 2)).toBeNull();
    // Untouched lines are not rewritten by a row delete.
    expect(deleteTableRows(big, 2, 2)).toBe('| h1 | h2 | h3 |\n| --- | :---: | --- |\n| a | b | c |\n| g | h | i |\n');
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

describe('mergeTableEdit', () => {
  const original = '| 이름 | 값 |\n|:--|--:|\n| 사과 | **1** |\n| 배 | 2 |';
  // The section editor's writing: padded to the widest cell.
  const initial = '| 이름 |     값 |\n| :- | ----: |\n| 사과 | **1** |\n| 배  |     2 |';

  it('keeps the rows that did not change as written; the changed one is written plainly', () => {
    const final = '| 이름  |     값 |\n| :-- | ----: |\n| 사과  | **1** |\n| 배나무 |     2 |';
    expect(mergeTableEdit(original, initial, final)).toBe('| 이름 | 값 |\n|:--|--:|\n| 사과 | **1** |\n| 배나무 | 2 |');
  });

  it('an added row and a changed alignment', () => {
    const final = '| 이름 |  값 |\n| :-: | :-: |\n| 사과 | **1** |\n| 배  |   2 |\n| 감  |   3 |';
    expect(mergeTableEdit(original, initial, final)).toBe(
      '| 이름 | 값 |\n| :---: | :---: |\n| 사과 | **1** |\n| 배 | 2 |\n| 감 | 3 |',
    );
  });

  it('keeps \\r\\n and needs the same rows in the original and the first writing', () => {
    const crlf = original.replace(/\n/g, '\r\n');
    const final = initial.replace('배  |', '감  |');
    expect(mergeTableEdit(crlf, initial, final)).toBe(crlf.replace('| 배 |', '| 감 |'));
    expect(mergeTableEdit(original + '\n| 감 | 3 |', initial, final)).toBeNull();
    expect(mergeTableEdit('문단', '문단', '문단 고침')).toBeNull();
  });
});

describe('pasteTableCells', () => {
  it('writes the cells from the one pasted into, right and down; other lines kept', () => {
    const out = pasteTableCells(TABLE, 1, 1, [['2'], ['3']])!;
    expect(tableCells(out)).toEqual([
      ['이름', '값'],
      ['a', '2'],
      ['b', '3'],
    ]);
    expect(out.split('\n').slice(0, 2)).toEqual(TABLE.split('\n').slice(0, 2));
  });

  it('adds rows and columns when the cells go past the table', () => {
    expect(
      tableCells(
        pasteTableCells(TABLE, 2, 1, [
          ['x', 'y'],
          ['z', 'w|v'],
        ])!,
      ),
    ).toEqual([
      ['이름', '값', ''],
      ['a', '1', ''],
      ['b', 'x', 'y'],
      ['', 'z', 'w\\|v'],
    ]);
  });

  it('stores a line break in a cell as <br>; no such cell is null', () => {
    expect(tableCells(pasteTableCells(TABLE, 1, 0, [['가\n나']])!)![1][0]).toBe('가<br>나');
    expect(pasteTableCells(TABLE, 9, 0, [['x']])).toBeNull();
  });
});
