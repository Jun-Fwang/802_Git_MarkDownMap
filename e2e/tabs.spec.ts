/**
 * Open files as tabs, like VS Code's editor tabs (PRD C-11, UPDATE_NEEDS round 3 item 1).
 */
import { expect, test, type Page } from '@playwright/test';
import { EDITOR, openDemoFile, sourceText } from './helpers';

const tabs = (page: Page) => page.getByRole('tablist', { name: '열린 파일' }).getByRole('tab');
const tab = (page: Page, name: string) => page.getByRole('tab', { name: new RegExp(`^${name.replace('.', '\\.')}`) });
const openRow = (page: Page, name: string) =>
  page.locator('.explorer-row', { hasText: new RegExp(`^${name.replace('.', '\\.')}$`) }).click();

test('each opened file gets its own tab, and keeps its text and undo history', async ({ page }) => {
  await openDemoFile(page, ['아이디어.md']);
  await page.locator(EDITOR).click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\n첫 탭 수정');

  await openRow(page, 'README.md');
  await expect(tabs(page)).toHaveText([/아이디어\.md/, /README\.md/]);
  await expect(tab(page, 'README.md')).toHaveAttribute('aria-selected', 'true');
  await expect(tab(page, '아이디어.md')).toHaveClass(/dirty/);
  expect(await sourceText(page)).not.toContain('첫 탭 수정');

  // Clicking an open file in the explorer shows its tab instead of opening it again.
  await openRow(page, '아이디어.md');
  await expect(tabs(page)).toHaveCount(2);
  await expect(tab(page, '아이디어.md')).toHaveAttribute('aria-selected', 'true');
  expect(await sourceText(page)).toContain('첫 탭 수정');
  // Its own undo history.
  await page.locator(EDITOR).click();
  await page.keyboard.press('Control+z');
  expect(await sourceText(page)).not.toContain('첫 탭 수정');
});

test('tabs switch with a click and Ctrl+Tab, and close with ✕ and Ctrl+W', async ({ page }) => {
  await openDemoFile(page, ['아이디어.md']);
  await openRow(page, 'README.md');
  await openRow(page, '2장.md');
  await expect(tabs(page)).toHaveText([/아이디어/, /README/, /2장/]);

  await tab(page, '아이디어.md').click();
  await expect(page.locator('.topbar-title')).toContainText('아이디어.md');
  await page.keyboard.press('Control+Tab');
  await expect(page.locator('.topbar-title')).toContainText('README.md');
  await page.keyboard.press('Control+Shift+Tab');
  await page.keyboard.press('Control+Shift+Tab');
  await expect(page.locator('.topbar-title')).toContainText('2장.md');

  // Closing the active tab shows its neighbour.
  await page.locator(EDITOR).click();
  await page.keyboard.press('Control+w');
  await expect(tabs(page)).toHaveText([/아이디어/, /README/]);
  await expect(page.locator('.topbar-title')).toContainText('README.md');
  await tab(page, '아이디어.md').getByRole('button', { name: '아이디어.md 닫기' }).click();
  await expect(tabs(page)).toHaveText([/README/]);
  await tab(page, 'README.md').getByRole('button', { name: 'README.md 닫기' }).click();
  await expect(tabs(page)).toHaveCount(0);
  await expect(page.locator('.document-empty')).toBeVisible();
});

test('a middle click closes a tab, and tabs can be dragged into another order', async ({ page }) => {
  await openDemoFile(page, ['아이디어.md']);
  await openRow(page, 'README.md');
  await openRow(page, '2장.md');

  // Drag "2장" in front of "아이디어".
  const from = (await tab(page, '2장.md').boundingBox())!;
  const to = (await tab(page, '아이디어.md').boundingBox())!;
  await page.mouse.move(from.x + 20, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + 5, to.y + to.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(tabs(page)).toHaveText([/2장/, /아이디어/, /README/]);

  await tab(page, 'README.md').click({ button: 'middle' });
  await expect(tabs(page)).toHaveText([/2장/, /아이디어/]);
});

test('each tab keeps its own mode state and preview edits go to the right file', async ({ page }) => {
  await openDemoFile(page, ['기획', 'PRD.md'], 'preview');
  await openRow(page, 'README.md');
  // Start editing a block in README, then switch tabs: the edit lands in README.
  await page.locator('.preview-block').first().click();
  await expect(page.locator('.preview-block.editing .ProseMirror')).toBeFocused();
  await page.waitForTimeout(400);
  await page.keyboard.press('End');
  await page.waitForTimeout(150);
  await page.keyboard.type(' 끝');
  await tab(page, 'PRD.md').click();
  await expect(page.locator('.preview-block.editing')).toHaveCount(0);
  await expect(tab(page, 'README.md')).toHaveClass(/dirty/);
  await expect(tab(page, 'PRD.md')).not.toHaveClass(/dirty/);
  await tab(page, 'README.md').click();
  await expect(page.locator('.preview-block').first()).toContainText('끝');
});

test('the open tabs come back after a restart', async ({ page }) => {
  await openDemoFile(page, ['아이디어.md']);
  await openRow(page, 'README.md');
  await tab(page, '아이디어.md').click();
  // The browser build keeps its demo folder in memory; the session list is what is checked here.
  const saved = await page.evaluate(() => localStorage.getItem('markdownmap.openFiles'));
  expect(JSON.parse(saved!)).toEqual({
    panes: [
      {
        files: [expect.stringMatching(/아이디어\.md$/), expect.stringMatching(/README\.md$/)],
        active: expect.stringMatching(/아이디어\.md$/),
        mode: 'editor',
      },
    ],
    focus: 0,
    ratio: 0.5,
  });
});
