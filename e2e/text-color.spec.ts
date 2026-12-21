/**
 * Outside tables too (M206 32·34번): text colour (Ctrl+K → R / G / B, PRD P-19) and line
 * breaks (Shift+Enter, also Ctrl+Enter) in the section editor and the Editor, colours shown
 * as colours while editing; Ctrl+R and the window's own right-click menu do not reload it.
 */
import { expect, test, type Page } from '@playwright/test';
import { EDITOR, openDemoFile, sourceText, setMode } from './helpers';

const DOC = '# 제목\n\n사과 <span style="color:red">빨강</span> 배<br>둘째 줄\n\n끝 문단\n';

async function openDoc(page: Page, mode: 'editor' | 'preview') {
  await openDemoFile(page, ['기획', 'PRD.md'], 'editor');
  await page.keyboard.press('Control+n');
  await page.locator(EDITOR).click();
  await page.keyboard.insertText(DOC);
  // Already in Plain text mode; the toolbar would take the focus from the editor.
  if (mode === 'preview') await setMode(page, mode);
}

const editor = (page: Page) => page.locator('.editing .ProseMirror');

async function editParagraph(page: Page, text: string) {
  await page
    .locator('.preview-sub', { hasText: text })
    .locator('p')
    .first()
    .click({ position: { x: 2, y: 4 } });
  await expect(page.locator('.editing .block-editor[data-ready]')).toHaveCount(1);
  await page.waitForTimeout(400);
}

test('the section editor shows colours and <br> as they look and keeps them', async ({ page }) => {
  await openDoc(page, 'preview');
  await expect(page.locator('.preview-block p span[style*="color"]')).toHaveText('빨강');
  await editParagraph(page, '사과');
  await expect(editor(page).locator('span[data-text-color="red"]')).toHaveText('빨강');
  await expect(editor(page)).not.toContainText('<span');
  await expect(editor(page)).not.toContainText('<br>');
  await expect(editor(page).locator('br:not(.ProseMirror-trailingBreak)')).toHaveCount(1);
  await page.keyboard.press('Control+End');
  await page.keyboard.type('X');
  await page.keyboard.press('Escape');
  await expect(editor(page)).toHaveCount(0);
  // The section's end; the coloured paragraph and its <br> come back as written.
  expect(await sourceText(page)).toBe(DOC.replace('끝 문단', '끝 문단X'));
});

test('Ctrl+K then R / G / B and Shift+Enter work in the section editor', async ({ page }) => {
  await openDoc(page, 'preview');
  await editParagraph(page, '끝 문단');
  await page.keyboard.press('End');
  await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Control+k');
  const pick = page.getByRole('toolbar', { name: '글자 색' });
  await expect(pick).toBeVisible();
  await page.keyboard.press('g');
  await expect(pick).toBeHidden();
  await expect(editor(page).locator('span[data-text-color="green"]')).toHaveText('문단');
  // Shift+Enter (as in table cells): a line break, the editor stays open.
  await page.keyboard.press('End');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('새 줄');
  await expect(editor(page)).toHaveCount(1);
  // The buttons work too: blue for the new line.
  await page.keyboard.press('Shift+Home');
  await page.keyboard.press('Control+k');
  await pick.getByRole('button', { name: 'B' }).click();
  await expect(editor(page).locator('span[data-text-color="blue"]')).toHaveText('새 줄');
  await page.keyboard.press('Escape');
  await expect(editor(page)).toHaveCount(0);
  expect(await sourceText(page)).toContain(
    '끝 <span style="color:green">문단</span>\\\n<span style="color:blue">새 줄</span>',
  );
});

test('Ctrl+K then R / G / B / X colours the selection in the Editor', async ({ page }) => {
  await openDoc(page, 'editor');
  await page.keyboard.press('Control+End');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('End');
  await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Control+k');
  await expect(page.getByRole('toolbar', { name: '글자 색' })).toBeVisible();
  await page.keyboard.press('b');
  expect(await sourceText(page)).toContain('끝 <span style="color:blue">문단</span>');
  await page.keyboard.press('Control+k');
  await page.keyboard.press('r');
  expect(await sourceText(page)).toContain('끝 <span style="color:red">문단</span>');
  await page.keyboard.press('Control+k');
  await page.keyboard.press('x');
  expect(await sourceText(page)).toContain('끝 문단');
});

test('Ctrl+R and F5 do not reload the window', async ({ page }) => {
  await openDoc(page, 'editor');
  await page.evaluate(() => ((window as unknown as { stay: number }).stay = 1));
  await page.keyboard.press('Control+r');
  await page.keyboard.press('F5');
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as unknown as { stay?: number }).stay)).toBe(1);
  expect(await sourceText(page)).toContain('끝 문단');
});

test('Ctrl+Enter is a line break too in the section editor', async ({ page }) => {
  await openDoc(page, 'preview');
  await editParagraph(page, '끝 문단');
  await page.keyboard.press('End');
  await page.keyboard.press('Control+Enter');
  await page.keyboard.type('다음');
  await page.keyboard.press('Escape');
  await expect(editor(page)).toHaveCount(0);
  expect(await sourceText(page)).toContain('끝 문단\\\n다음');
});

test("the window's own right-click menu is not shown on the page, but is in text boxes", async ({ page }) => {
  await openDoc(page, 'preview');
  const prevented = (selector: string) =>
    page
      .locator(selector)
      .first()
      .evaluate((el) => {
        const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
        el.dispatchEvent(e);
        return e.defaultPrevented;
      });
  expect(await prevented('.preview-scroll')).toBe(true);
  expect(await prevented('.tab-bar, [role="tablist"]')).toBe(true);
  await setMode(page, 'editor');
  expect(await prevented(EDITOR)).toBe(false);
});
