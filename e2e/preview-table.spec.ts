/**
 * Tables in the Preview (PRD P-17, P-18) and the document width (C-16): a cell is edited
 * in place without opening the section editor, Tab moves on, the right-click menu adds and
 * removes rows and columns, a column's edge can be dragged, and 보기 > 문서 너비 sets the
 * width of the document column.
 */
import { expect, test, type Page } from '@playwright/test';
import { EDITOR, openDemoFile, showExplorerAtStart, sourceText, setMode } from './helpers';

const DOC = '# 표\n\n| 이름 | 값 |\n| --- | ---: |\n| 사과 | **1** |\n| 배 | 2 |\n';

async function openDoc(page: Page, doc = DOC) {
  await openDemoFile(page, ['기획', 'PRD.md'], 'editor');
  await page.keyboard.press('Control+n');
  await page.locator(EDITOR).click();
  await page.keyboard.insertText(doc);
  await setMode(page, 'preview');
  await expect(page.locator('[data-table] table')).toHaveCount(1);
}

const cell = (page: Page, row: number, col: number) =>
  page.locator('[data-table] table tr').nth(row).locator('th, td').nth(col);

test('a table cell is edited in place, bold shown as bold (not as its marks)', async ({ page }) => {
  await openDoc(page);
  await cell(page, 1, 1).click();
  // No section editor: the cell itself takes the text.
  await expect(page.locator('.editing')).toHaveCount(0);
  await expect(cell(page, 1, 1)).toHaveText('1');
  await expect(cell(page, 1, 1).locator('strong')).toHaveText('1');
  await page.keyboard.type('0');
  await page.keyboard.press('Tab');
  // Tab saved it and moved to the next row's first cell.
  await expect(cell(page, 2, 0)).toHaveClass(/cell-editing/);
  await page.keyboard.type('나무');
  await page.keyboard.press('Escape');
  expect(await sourceText(page)).toBe('# 표\n\n| 이름 | 값 |\n| --- | ---: |\n| 사과 | **10** |\n| 배 | 2 |\n');
  await expect(cell(page, 2, 0)).toHaveText('배');
});

test('a cell with other markdown (a link, code) is edited as its markdown', async ({ page }) => {
  await openDoc(page);
  await cell(page, 2, 0).click(); // 배
  await page.keyboard.press('End');
  await page.keyboard.type(' [링크](https://a.b)');
  await page.keyboard.press('Enter');
  await expect(cell(page, 2, 0).locator('a')).toHaveText('링크');
  await cell(page, 2, 0).click({ position: { x: 4, y: 4 } });
  await expect(cell(page, 2, 0)).toHaveText('배 [링크](https://a.b)');
  await page.keyboard.press('Escape');
});

test('rows and columns from the right-click menu', async ({ page }) => {
  await openDoc(page);
  await cell(page, 1, 0).click({ button: 'right' });
  await page.getByRole('menuitem', { name: '아래에 행 추가' }).click();
  await cell(page, 0, 1).click({ button: 'right' });
  await page.getByRole('menuitem', { name: '오른쪽에 열 추가' }).click();
  expect(await sourceText(page)).toBe(
    '# 표\n\n| 이름 | 값 |  |\n| --- | ---: | --- |\n| 사과 | **1** |  |\n|  |  |  |\n| 배 | 2 |  |\n',
  );
  await cell(page, 0, 2).click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: '행 삭제' })).toHaveCount(0); // not the header
  await page.getByRole('menuitem', { name: '열 삭제' }).click();
  await cell(page, 2, 0).click({ button: 'right' });
  await page.getByRole('menuitem', { name: '행 삭제' }).click();
  expect(await sourceText(page)).toBe('# 표\n\n| 이름 | 값 |\n| --- | ---: |\n| 사과 | **1** |\n| 배 | 2 |\n');
});

test('with cells selected, the right-click menu deletes all their rows or columns at once', async ({ page }) => {
  await openDemoFile(page, ['기획', 'PRD.md'], 'editor');
  await page.keyboard.press('Control+n');
  await page.locator(EDITOR).click();
  await page.keyboard.insertText(
    '# 표\n\n| 가 | 나 | 다 | 라 |\n| --- | --- | --- | --- |\n| a1 | b1 | c1 | d1 |\n| a2 | b2 | c2 | d2 |\n| a3 | b3 | c3 | d3 |\n',
  );
  await setMode(page, 'preview');
  const select = async (from: [number, number], to: [number, number]) => {
    await cell(page, ...from).click();
    await cell(page, ...to).click({ modifiers: ['Shift'], delay: 120 });
    await expect(page.locator('.cell-selected')).not.toHaveCount(0);
  };

  // Rows 1–2, columns 1–2 selected: two rows, two columns.
  await select([1, 1], [2, 2]);
  await cell(page, 2, 1).click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: '열 2개 삭제' })).toBeVisible();
  await page.getByRole('menuitem', { name: '행 2개 삭제' }).click();
  await expect(page.locator('.cell-selected')).toHaveCount(0);
  expect(await sourceText(page)).toBe(
    '# 표\n\n| 가 | 나 | 다 | 라 |\n| --- | --- | --- | --- |\n| a3 | b3 | c3 | d3 |\n',
  );

  // From the header: its columns go, the header row stays (only one body row: "행 삭제").
  await select([0, 1], [1, 2]);
  await cell(page, 0, 2).click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: '행 삭제', exact: true })).toBeVisible();
  await page.getByRole('menuitem', { name: '열 2개 삭제' }).click();
  expect(await sourceText(page)).toBe('# 표\n\n| 가 | 라 |\n| --- | --- |\n| a3 | d3 |\n');

  // All columns selected: no column delete. A right-click outside the selection: that cell only.
  await select([0, 0], [1, 1]);
  await cell(page, 1, 0).click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: /열.*삭제/ })).toHaveCount(0);
  await page.keyboard.press('Escape');
});

test("dragging a column's edge sets its width, kept outside the file", async ({ page }) => {
  await openDoc(page);
  const first = cell(page, 0, 0);
  const box = (await first.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width - 2, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width + 120, y, { steps: 5 });
  await page.mouse.up();
  const width = (await first.boundingBox())!.width;
  expect(width).toBeGreaterThan(box.width + 100);
  // Not an edit: the cell is not being edited and the markdown is unchanged.
  await expect(page.locator('.cell-editing')).toHaveCount(0);
  expect(await sourceText(page)).toBe(DOC);
  // Still applied after the table is drawn again.
  await cell(page, 2, 1).click();
  await page.keyboard.type('9');
  await page.keyboard.press('Escape');
  await cell(page, 2, 1).click();
  await page.keyboard.press('End');
  await page.keyboard.type('9');
  await page.keyboard.press('Enter');
  await expect(cell(page, 2, 1)).toHaveText('29');
  expect(Math.round((await first.boundingBox())!.width)).toBe(Math.round(width));
});

test('Shift+Enter breaks a line in a cell, stored as <br>; ↑/↓ go through its lines first', async ({ page }) => {
  await openDoc(page);
  await cell(page, 2, 0).click(); // 배
  // The cell being edited has a blue border, in the same font as the others.
  const look = await cell(page, 2, 0).evaluate((el) => {
    const s = getComputedStyle(el);
    const other = getComputedStyle(el.parentElement!.previousElementSibling!.firstElementChild!);
    return { outline: s.outlineStyle, font: s.fontFamily === other.fontFamily && s.fontSize === other.fontSize };
  });
  expect(look).toEqual({ outline: 'solid', font: true });
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('둘째');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('셋째');
  // ↑ moves inside the cell (still editing it) until its first line, then to the cell above.
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(cell(page, 2, 0)).toHaveClass(/cell-editing/);
  await page.keyboard.press('ArrowUp');
  await expect(cell(page, 1, 0)).toHaveClass(/cell-editing/);
  expect(await sourceText(page)).toBe(
    '# 표\n\n| 이름 | 값 |\n| --- | ---: |\n| 사과 | **1** |\n| 배<br>둘째<br>셋째 | 2 |\n',
  );
  await page.keyboard.press('Escape');
  await expect(cell(page, 2, 0).locator('br')).toHaveCount(2);
  // Edited again: the lines come back; ↓ from the first line stays in the cell.
  await cell(page, 2, 0).click();
  await expect(cell(page, 2, 0).locator('br')).toHaveCount(2);
  await expect(cell(page, 2, 0)).toHaveText('배둘째셋째');
  await page.keyboard.press('Control+Home');
  await page.keyboard.press('ArrowDown');
  await expect(cell(page, 2, 0)).toHaveClass(/cell-editing/);
  await page.keyboard.press('Escape');
});

test('↑ in a cell whose long text wraps goes up its lines first (entered with a click)', async ({ page }) => {
  await openDoc(page);
  await cell(page, 2, 0).click(); // 배
  await page.keyboard.press('Escape');
  await cell(page, 2, 0).click();
  await page.keyboard.press('End');
  await page.keyboard.type(' 가나다라마바사'.repeat(30));
  await page.keyboard.press('Enter');
  // Entered again: the caret is at the end, on the last wrapped line.
  await cell(page, 2, 0).click();
  await page.keyboard.press('ArrowUp');
  await expect(cell(page, 2, 0)).toHaveClass(/cell-editing/);
  await page.keyboard.press('Control+Home');
  await page.keyboard.press('ArrowUp');
  await expect(cell(page, 1, 0)).toHaveClass(/cell-editing/);
  await page.keyboard.press('Escape');
});

/** The clipboard's text and HTML (Windows line breaks made plain). */
async function readClipboard(page: Page) {
  return page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    return {
      text: (await (await item.getType('text/plain')).text()).replace(/\r\n/g, '\n'),
      html: await (await item.getType('text/html')).text(),
    };
  });
}

test('dragging across cells selects them; Ctrl+C copies them for Excel', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openDoc(page);
  const start = (await cell(page, 1, 0).boundingBox())!;
  const end = (await cell(page, 2, 1).boundingBox())!;
  await page.mouse.move(start.x + 10, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(end.x + 10, end.y + end.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator('.cell-selected')).toHaveCount(4);
  await expect(page.locator('.cell-editing')).toHaveCount(0);
  await page.keyboard.press('Control+c');
  await expect(page.locator('.cells-copied')).toHaveCount(1); // written
  const copied = await readClipboard(page);
  expect(copied.text).toBe('사과\t1\n배\t2');
  expect(copied.html).toContain('<tr><td>사과</td><td><strong>1</strong></td></tr>');
  expect(await sourceText(page)).toBe(DOC);
  await page.keyboard.press('Escape');
  await expect(page.locator('.cell-selected')).toHaveCount(0);
  // Shift+click from the cell being edited; the header row is copied as a header.
  await cell(page, 0, 0).click();
  // Held like a real click: the selection must outlast the release.
  await cell(page, 1, 1).click({ modifiers: ['Shift'], delay: 120 });
  await expect(page.locator('.cell-selected')).toHaveCount(4);
  await expect(page.locator('.cell-editing')).toHaveCount(0);
  await expect(page.locator('.cells-copied')).toHaveCount(0);
  await page.keyboard.press('Control+c');
  await expect(page.locator('.cells-copied')).toHaveCount(1);
  expect((await readClipboard(page)).html).toContain('<tr><th>이름</th><th>값</th></tr>');
  // A click on a cell edits it again and clears the selection.
  await cell(page, 2, 0).click();
  await expect(cell(page, 2, 0)).toHaveClass(/cell-editing/);
  await expect(page.locator('.cell-selected')).toHaveCount(0);
  await page.keyboard.press('Escape');
});

test('Ctrl+K then R / G / B colours the selected text of a cell, with mini buttons', async ({ page }) => {
  await openDoc(page);
  await cell(page, 2, 0).click(); // 배
  await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Control+k');
  const pick = page.getByRole('toolbar', { name: '글자 색' });
  await expect(pick).toBeVisible();
  await page.keyboard.press('r');
  await expect(pick).toBeHidden();
  // Shown in colour while editing, no marks.
  await expect(cell(page, 2, 0)).toHaveText('배');
  await expect(cell(page, 2, 0).locator('font, span').first()).toHaveCSS('color', 'rgb(224, 49, 49)');
  // The mini buttons work too: the same text, now blue.
  await page.keyboard.press('Control+k');
  await pick.getByRole('button', { name: 'B' }).click();
  await page.keyboard.press('Enter');
  expect(await sourceText(page)).toContain('| <span style="color:blue">배</span> | 2 |');
  await expect(cell(page, 2, 0).locator('span')).toHaveCSS('color', 'rgb(28, 126, 214)');
  // Esc after Ctrl+K only closes the buttons; X takes the colour away.
  await cell(page, 2, 0).click();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+k');
  await page.keyboard.press('Escape');
  await expect(pick).toBeHidden();
  await expect(cell(page, 2, 0)).toHaveClass(/cell-editing/);
  await page.keyboard.press('Control+k');
  await page.keyboard.press('x');
  await page.keyboard.press('Enter');
  expect(await sourceText(page)).toContain('| 배 | 2 |');
});

test('a cell edited as it looks writes back bold, colour and lines as markdown', async ({ page }) => {
  await openDoc(page);
  await cell(page, 2, 0).click(); // 배
  await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Control+b');
  await page.keyboard.press('End');
  await page.keyboard.press('Control+b');
  await page.keyboard.type(' 즙');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('둘째');
  await page.keyboard.press('Shift+Home');
  await page.keyboard.press('Control+k');
  await page.keyboard.press('g');
  await page.keyboard.press('Enter');
  expect(await sourceText(page)).toContain('| **배** 즙<br><span style="color:green">둘째</span> | 2 |');
});

test('a cell that would be a list or heading on its own line is edited as it looks', async ({ page }) => {
  await openDoc(page);
  await cell(page, 2, 0).click(); // 배
  await page.keyboard.press('Control+a');
  await page.keyboard.type('2026. 12. 16 https://a.com');
  await page.keyboard.press('Enter');
  await cell(page, 2, 0).click({ position: { x: 4, y: 4 } });
  await expect(cell(page, 2, 0)).toHaveAttribute('contenteditable', 'true');
  await expect(cell(page, 2, 0).locator('a')).toHaveCount(0); // the address is edited as text
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+b');
  await expect(cell(page, 2, 0).locator('b, strong')).toHaveText('2026. 12. 16 https://a.com');
  await page.keyboard.press('Enter');
  expect(await sourceText(page)).toContain('| **2026. 12. 16 https://a.com** | 2 |');
});

test('Ctrl+Z: in a cell edited as markdown too, and an earlier cell from an unchanged one', async ({ page }) => {
  await openDoc(page);
  await cell(page, 2, 0).click(); // 배
  await page.keyboard.press('End');
  await page.keyboard.type(' [l](x)');
  await page.keyboard.press('Enter');
  // A link: edited as markdown. Ctrl+B there is taken back by Ctrl+Z, then the typing.
  await cell(page, 2, 0).click();
  await expect(cell(page, 2, 0)).toHaveText('배 [l](x)');
  await page.keyboard.press('End');
  await page.keyboard.type('즙');
  await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Control+b');
  await expect(cell(page, 2, 0)).toHaveText('배 [l](x)**즙**');
  await page.keyboard.press('Control+z');
  await expect(cell(page, 2, 0)).toHaveText('배 [l](x)즙');
  await page.keyboard.press('Control+z');
  await expect(cell(page, 2, 0)).toHaveText('배 [l](x)');
  await page.keyboard.press('Escape');
  // Tab saved the cell and moved on; Ctrl+Z in the next, unchanged cell takes back that save.
  await cell(page, 1, 0).click(); // 사과
  await page.keyboard.type('나무');
  await page.keyboard.press('Tab');
  await expect(cell(page, 1, 1)).toHaveClass(/cell-editing/);
  expect(await sourceText(page)).toContain('| 사과나무 | **1** |');
  await page.keyboard.press('Control+z');
  await expect(page.locator('.cell-editing')).toHaveCount(0);
  expect(await sourceText(page)).toContain('| 사과 | **1** |');
  await page.keyboard.press('Control+y');
  expect(await sourceText(page)).toContain('| 사과나무 | **1** |');
});

test('spaces typed in a cell are kept and shown: at its edges as &nbsp;', async ({ page }) => {
  await openDoc(page);
  await cell(page, 2, 0).click(); // 배
  await page.keyboard.press('Control+Home');
  await page.keyboard.type('  ');
  await page.keyboard.press('Control+End');
  await page.keyboard.type('  배');
  await page.keyboard.press('Enter');
  expect(await sourceText(page)).toContain('| &nbsp;&nbsp;배  배 | 2 |');
  const shown = await cell(page, 2, 0).evaluate((el) => ({
    text: el.textContent,
    space: getComputedStyle(el).whiteSpace,
  }));
  expect(shown).toEqual({ text: '\u00a0\u00a0배  배', space: 'pre-wrap' });
  // Edited again: plain spaces, as typed.
  await cell(page, 2, 0).click();
  await expect(cell(page, 2, 0)).toHaveText('  배  배');
  await page.keyboard.press('Escape');
});

test('표 복사 (shown while a cell is edited) copies the whole table as markdown and HTML', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openDoc(page);
  const button = page.locator('[data-table] .table-copy-btn');
  await expect(button).toBeHidden();
  await cell(page, 2, 0).click(); // 배
  await page.keyboard.type('즙');
  await expect(button).toBeVisible();
  await button.click();
  await expect(button).toHaveText('복사됨 ✓');
  // Still editing the same cell; the copy has its text as it is now.
  await expect(cell(page, 2, 0)).toHaveClass(/cell-editing/);
  const copied = await page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    return {
      text: (await (await item.getType('text/plain')).text()).replace(/\r\n/g, '\n'),
      html: await (await item.getType('text/html')).text(),
    };
  });
  expect(copied.text).toBe('| 이름 | 값 |\n| --- | ---: |\n| 사과 | **1** |\n| 배즙 | 2 |');
  expect(copied.html).toContain('<td>배즙</td>');
  expect(copied.html).toContain('<strong>1</strong>');
  await page.keyboard.press('Escape');
  await expect(button).toBeHidden();
});

test('Ctrl+B makes the selected text of a cell bold', async ({ page }) => {
  await openDoc(page);
  await cell(page, 2, 0).click(); // 배
  await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Control+b');
  await expect(cell(page, 2, 0).locator('b, strong')).toHaveText('배');
  await page.keyboard.press('Enter');
  await expect(cell(page, 2, 0).locator('strong')).toHaveText('배');
  expect(await sourceText(page)).toContain('| **배** | 2 |');
  await expect(page.locator('.workspace')).not.toHaveClass(/explorer-hidden/);
});

test('Ctrl+B next to brackets or % keeps it bold once saved (M206 44번)', async ({ page }) => {
  await openDoc(page);
  await cell(page, 2, 0).click(); // 배
  await page.keyboard.press('End');
  await page.keyboard.type('(국산)');
  for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Control+b');
  await page.keyboard.press('Enter');
  await expect(cell(page, 2, 0).locator('strong')).toHaveText('(국산)');
  // `배**(국산)**` would not be bold: the letter before it is written as a reference.
  expect(await sourceText(page)).toContain('| &#xBC30;**(국산)** | 2 |');
  await cell(page, 2, 0).click();
  await expect(cell(page, 2, 0)).toHaveText('배(국산)');
  await expect(cell(page, 2, 0).locator('strong')).toHaveText('(국산)');
  await page.keyboard.press('Escape');
});

test('a cell whose bold is written another way is edited as it looks, unchanged if left', async ({ page }) => {
  const doc = '# 표\n\n| 이름 | 값 |\n| --- | --- |\n| __사과__ 와 a\\*b &amp; c | 1 |\n';
  await openDoc(page, doc);
  await cell(page, 1, 0).click();
  await expect(cell(page, 1, 0)).toHaveText('사과 와 a*b & c');
  await expect(cell(page, 1, 0).locator('strong')).toHaveText('사과');
  await page.keyboard.press('Enter');
  expect(await sourceText(page)).toBe(doc);
});

test('bold made in the section editor next to brackets stays bold (M206 44번)', async ({ page }) => {
  await openDoc(page, '# 표\n\n| 이름 | 값 |\n| --- | --- |\n| 배(국산) | 1 |\n\n다른 문단\n');
  await page.locator('.preview-scroll').getByText('다른 문단').click();
  await expect(page.locator('.block-editor[data-ready]')).toHaveCount(1);
  // "(국산)" selected in the editor's cell.
  await page.locator('.block-editor td', { hasText: '배' }).evaluate((td) => {
    const text = document.createTreeWalker(td, NodeFilter.SHOW_TEXT).nextNode() as Text;
    const range = document.createRange();
    range.setStart(text, 1);
    range.setEnd(text, text.length);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(range);
  });
  await expect.poll(() => page.evaluate(() => String(getSelection()))).toBe('(국산)');
  await page.keyboard.press('Control+b');
  await expect(page.locator('.block-editor td strong')).toHaveText('(국산)');
  await page.keyboard.press('Escape');
  await expect(page.locator('.block-editor')).toHaveCount(0);
  expect(await sourceText(page)).toContain('| &#xBC30;**(국산)** | 1 |');
  await expect(cell(page, 1, 0).locator('strong')).toHaveText('(국산)');
  await cell(page, 1, 0).click();
  await expect(cell(page, 1, 0)).toHaveText('배(국산)');
  await expect(cell(page, 1, 0).locator('strong')).toHaveText('(국산)');
  await page.keyboard.press('Escape');
});

test('arrow keys and Ctrl+Enter move between cells', async ({ page }) => {
  await openDoc(page);
  await cell(page, 2, 0).click(); // 배, caret at the end
  await page.keyboard.press('Control+Enter');
  await expect(cell(page, 1, 0)).toHaveClass(/cell-editing/);
  await page.keyboard.press('ArrowUp');
  await expect(cell(page, 0, 0)).toHaveClass(/cell-editing/);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(cell(page, 2, 0)).toHaveClass(/cell-editing/);
  // → inside the text moves the caret; at its end, to the next cell, caret at its start.
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowRight');
  await expect(cell(page, 2, 0)).toHaveClass(/cell-editing/);
  await page.keyboard.press('ArrowRight');
  await expect(cell(page, 2, 1)).toHaveClass(/cell-editing/);
  await page.keyboard.type('1');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(cell(page, 2, 0)).toHaveClass(/cell-editing/);
  await page.keyboard.press('Escape');
  expect(await sourceText(page)).toBe('# 표\n\n| 이름 | 값 |\n| --- | ---: |\n| 사과 | **1** |\n| 배 | 12 |\n');
});

test('Enter while a Korean syllable is being composed saves it in that cell', async ({ page }) => {
  await openDoc(page);
  await cell(page, 1, 0).click();
  await page.keyboard.press('End');
  const cdp = await page.context().newCDPSession(page);
  // What the IME does: the syllable is composed, Enter arrives during it, then it is committed.
  await cdp.send('Input.imeSetComposition', { text: '가', selectionStart: 1, selectionEnd: 1 });
  await cdp.send('Input.dispatchKeyEvent', {
    type: 'rawKeyDown',
    key: 'Enter',
    code: 'Enter',
    windowsVirtualKeyCode: 229,
  });
  await cdp.send('Input.insertText', { text: '가' });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await expect(cell(page, 2, 0)).toHaveClass(/cell-editing/);
  await expect(cell(page, 2, 0)).toHaveText('배');
  await page.keyboard.press('Escape');
  expect(await sourceText(page)).toBe('# 표\n\n| 이름 | 값 |\n| --- | ---: |\n| 사과가 | **1** |\n| 배 | 2 |\n');
});

test('a table wider than the page scrolls with the Preview, not inside its block', async ({ page }) => {
  await openDoc(page);
  const first = cell(page, 0, 0);
  const box = (await first.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width - 2, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width + 1200, y, { steps: 5 });
  await page.mouse.up();
  const sizes = await page.evaluate(() => {
    const block = document.querySelector<HTMLElement>('[data-table]')!;
    const scroll = document.querySelector<HTMLElement>('.preview-scroll')!;
    return { block: getComputedStyle(block).overflowX, pane: scroll.scrollWidth - scroll.clientWidth };
  });
  expect(sizes.block).toBe('visible'); // no scrollbar of its own, below the table
  expect(sizes.pane).toBeGreaterThan(300);
});

test('보기 > 문서 너비 sets the width of the document column', async ({ page }) => {
  await openDoc(page);
  const body = page.locator('.preview-scroll .markdown-body');
  const maxWidth = () => body.evaluate((el) => getComputedStyle(el).maxWidth);
  expect(await maxWidth()).toBe('860px');
  await page.getByRole('menuitem', { name: '보기' }).click();
  await page.getByRole('menuitemcheckbox', { name: '문서 너비: 좁게' }).click();
  expect(await maxWidth()).toBe('720px');
  await page.getByRole('menuitem', { name: '보기' }).click();
  await page.getByRole('menuitemcheckbox', { name: '문서 너비: 전체' }).click();
  expect(await maxWidth()).toBe('none');
  // The Editor uses the same width.
  await setMode(page, 'editor');
  expect(await page.locator(EDITOR).evaluate((el) => getComputedStyle(el).maxWidth)).toBe('none');
});

test('a Windows (\\r\\n) file: a cell edit is kept and saved with its own line endings', async ({ page }) => {
  const raw = DOC.replace(/\n/g, '\r\n');
  const demoFile = (content?: string) =>
    page.evaluate(async (c) => {
      const tree = (await import('/src/core/fs/memoryFs.ts')).demoTree as Record<string, unknown>;
      if (c !== null) tree['윈도.md'] = c;
      return tree['윈도.md'];
    }, content ?? null);
  await showExplorerAtStart(page);
  await page.addInitScript(() => localStorage.setItem('markdownmap.mode', 'preview'));
  await page.goto('/');
  await demoFile(raw);
  await page.locator('.explorer-empty').getByRole('button', { name: '폴더 열기' }).click();
  await page.locator('.explorer-row', { hasText: /^윈도\.md$/ }).click();
  await cell(page, 2, 0).click();
  await page.keyboard.type('나무');
  await page.keyboard.press('Control+s');
  await expect(cell(page, 2, 0)).toHaveText('배나무');
  await expect(page.locator('.statusbar')).toContainText('저장됨');
  expect(await demoFile()).toBe(raw.replace('| 배 |', '| 배나무 |'));
});

test('in the section editor a table looks as in the Preview and keeps its unchanged rows', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openDemoFile(page, ['기획', 'PRD.md'], 'editor');
  await page.locator(EDITOR).click();
  await page.keyboard.press('Control+a');
  const doc = '# 표\n\n| 이름 | 값 |\n|--|--:|\n| 사과 | **1** |\n| 배 | 2 |\n\n## 다른 제목\n\n다른 문단\n';
  await page.keyboard.insertText(doc);
  await setMode(page, 'preview');
  // A column made wider in the Preview.
  const first = cell(page, 0, 0);
  const box = (await first.boundingBox())!;
  await page.mouse.move(box.x + box.width - 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width + 120, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  const shown = (await first.boundingBox())!;
  const rowHeight = (await cell(page, 1, 0).boundingBox())!.height;

  await page.locator('.preview-scroll').getByText('다른 문단').click();
  await expect(page.locator('.block-editor[data-ready]')).toHaveCount(1);
  const header = page.locator('.block-editor table.children th').first();
  expect(Math.round((await header.boundingBox())!.width)).toBe(Math.round(shown.width));
  const body = page.locator('.block-editor table.children td').first();
  expect(Math.round((await body.boundingBox())!.height)).toBe(Math.round(rowHeight));

  await page.locator('.block-editor td', { hasText: '배' }).click();
  await page.keyboard.press('End');
  await page.keyboard.type('나무');
  await page.keyboard.press('Escape');
  await expect(page.locator('.block-editor')).toHaveCount(0);
  // Only the edited row is written again; the others keep their spacing.
  expect(await sourceText(page)).toBe(doc.replace('| 배 |', '| 배나무 |'));
  expect(errors).toEqual([]);
});

test('a click on the heading while a cell is edited: no blank frame, the table stays as it was', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openDemoFile(page, ['기획', 'PRD.md'], 'editor');
  await page.locator(EDITOR).click();
  await page.keyboard.press('Control+a');
  const long = 'In addition to the referred standard, please refer to the following standards:<br>BS7608:2014+A1:2015';
  const row = (n: number) =>
    `| ${n} | REDE305492 (구조해석보고서) | Finite element analysis report | R.S. | P. 5 / 1 | ${long} | <span style="color:green">확인 필요</span><br><br>**[회신]**<br>- BS 7608 | APPROVED WITH COMMENTS |`;
  const doc = `# Engineer’s Comments\n\n| Item | Document No | Document Title | Dept / Initials | Page / Section | COMMENTS | RESPONSE | FINAL STATUS |\n|---:|---|---|---|---|---|---|---|\n${row(1)}\n${row(2)}\n`;
  await page.keyboard.insertText(doc);
  await setMode(page, 'preview');
  const cells = (scope: string) =>
    page.locator(`${scope} table :is(th, td)`).evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return [r.left, r.top, r.width, r.height].map(Math.round).join(',');
      }),
    );
  await cell(page, 1, 4).click();
  await page.keyboard.type('추가');
  // Every frame from the click on: the heading and the table where they were.
  await page.evaluate(() => {
    const frames: string[] = ((window as unknown as { frames_: string[] }).frames_ = []);
    const end = performance.now() + 1000;
    const tick = () => {
      const h1 = document.querySelector('.preview-scroll h1')?.getBoundingClientRect();
      const table = [...document.querySelectorAll('.preview-scroll table')].find((t) => t.getClientRects().length);
      const r = table?.getBoundingClientRect();
      frames.push(`${Math.round(h1?.top ?? -1)} ${r ? [r.top, r.width, r.height].map(Math.round).join(',') : 'none'}`);
      if (performance.now() < end) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const before = await page.evaluate(() => {
    const h1 = document.querySelector('.preview-scroll h1')!.getBoundingClientRect();
    const r = document.querySelector('.preview-scroll table')!.getBoundingClientRect();
    return `${Math.round(h1.top)} ${[r.top, r.width, r.height].map(Math.round).join(',')}`;
  });
  await page.locator('.preview-scroll h1').click();
  await expect(page.locator('.block-editor[data-ready]')).toHaveCount(1);
  await page.waitForTimeout(1100);
  const frames = await page.evaluate(() => (window as unknown as { frames_: string[] }).frames_);
  expect(new Set(frames)).toEqual(new Set([before]));
  // In the editor the table is laid out as in the Preview (long words break, text centred).
  const edited = await cells('.block-editor');

  await page.keyboard.press('Escape');
  await expect(page.locator('.block-editor')).toHaveCount(0);
  expect(edited).toEqual(await cells('.preview-scroll [data-table]'));
  expect(await sourceText(page)).toBe(doc.replace('| P. 5 / 1 |', '| P. 5 / 1추가 |'));
  expect(errors).toEqual([]);
});

/** What Excel puts on the clipboard for a range: tab-separated rows and an HTML table. */
async function copyFromExcel(page: Page, rows: string[][]) {
  await page.evaluate(async (cells) => {
    const text = cells.map((r) => r.join('\t')).join('\r\n') + '\r\n';
    const html = `<table>${cells.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`;
    await navigator.clipboard.write([
      new ClipboardItem({
        'text/plain': new Blob([text], { type: 'text/plain' }),
        'text/html': new Blob([html], { type: 'text/html' }),
      }),
    ]);
  }, rows);
}

test('cells copied from Excel go over an existing table from the cell pasted into, as in Excel', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openDoc(page);
  await copyFromExcel(page, [
    ['가', '10'],
    ['나', '20'],
    ['다', '30'],
  ]);
  // Into the cell being edited: right and down from it, a row added at the end.
  await cell(page, 1, 0).click();
  await page.keyboard.press('Control+v');
  await expect(page.locator('.cell-selected')).toHaveCount(6);
  expect(await sourceText(page)).toBe('# 표\n\n| 이름 | 값 |\n| --- | ---: |\n| 가 | 10 |\n| 나 | 20 |\n| 다 | 30 |\n');
  // One cell's text over selected cells: into each of them.
  await page.keyboard.press('Escape');
  await copyFromExcel(page, [['없음']]);
  await cell(page, 2, 1).click();
  await cell(page, 3, 1).click({ modifiers: ['Shift'], delay: 120 });
  await page.keyboard.press('Control+v');
  expect(await sourceText(page)).toBe(
    '# 표\n\n| 이름 | 값 |\n| --- | ---: |\n| 가 | 10 |\n| 나 | 없음 |\n| 다 | 없음 |\n',
  );
});

test('cells copied from Excel, pasted in a table in the section editor, stay one table', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openDemoFile(page, ['기획', 'PRD.md'], 'editor');
  await page.locator(EDITOR).click();
  await page.keyboard.press('Control+a');
  await page.keyboard.insertText(DOC + '\n끝 문단\n');
  await setMode(page, 'preview');
  await page.locator('.preview-scroll').getByText('끝 문단').click();
  await expect(page.locator('.block-editor[data-ready]')).toHaveCount(1);
  await copyFromExcel(page, [
    ['배', '2', 'x|y'],
    ['감', '3', ''],
  ]);
  await page.locator('.block-editor td', { hasText: '배' }).click();
  await page.keyboard.press('Control+v');
  await expect(page.locator('.block-editor table.children')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('.block-editor')).toHaveCount(0);
  const tables = tableCellsOf(await sourceText(page));
  expect(tables).toEqual([
    ['이름', '값', ''],
    ['사과', '**1**', ''],
    ['배', '2', 'x\\|y'],
    ['감', '3', ''],
  ]);
});

/** The cells of the one table in `doc` (trimmed). */
function tableCellsOf(doc: string) {
  return doc
    .split('\n')
    .filter((l) => l.startsWith('|') && !/^\|[\s:|-]+\|$/.test(l))
    .map((l) =>
      l
        .slice(1, -1)
        .split(/(?<!\\)\|/)
        .map((c) => c.trim()),
    );
}
