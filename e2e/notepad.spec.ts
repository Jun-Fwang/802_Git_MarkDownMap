/**
 * PRD C-15 — Notepad-like window: text menus, a blank tab at start, + for new tabs,
 * the folder explorer hidden until asked for (M206 4–6).
 */
import { expect, test, type Page } from '@playwright/test';
import { EDITOR, activeTab, sourceText, setMode, newPlainTextTab } from './helpers';

const tabs = (page: Page) => page.getByRole('tablist', { name: '열린 파일' }).getByRole('tab');
const menu = (page: Page, name: string) => page.getByRole('menubar').getByRole('menuitem', { name, exact: true });
const command = (page: Page, name: string) =>
  page
    .getByRole('menu')
    .getByRole('menuitem', { name })
    .or(page.getByRole('menu').getByRole('menuitemcheckbox', { name }));
/** Starts the app in Plain text mode, to type the source right away. */
async function startInPlainText(page: Page) {
  await page.addInitScript(() => localStorage.setItem('markdownmap.mode', 'editor'));
  await page.goto('/');
}

test('the window starts with a blank tab, text menus and no explorer', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.workspace')).toHaveClass(/explorer-hidden/);
  await expect(page.locator('.explorer')).toBeHidden();
  for (const name of ['파일', '편집', '보기']) await expect(menu(page, name)).toBeVisible();
  await expect(tabs(page)).toHaveText([/^제목 없음\.md/]);
  // Preview first, also on a first start (M206 45번).
  await expect(page.locator('.status-mode')).toHaveText('Preview');

  await setMode(page, 'editor');
  await page.locator(EDITOR).click();
  await page.keyboard.type('# 메모');
  expect(await sourceText(page)).toBe('# 메모');
  await expect(activeTab(page)).toHaveClass(/dirty/);
});

test('+ and Ctrl+T open new blank tabs in Preview; closing the last tab leaves a blank one', async ({ page }) => {
  const mode = page.locator('.status-mode');
  await page.goto('/');
  // A new tab shows Preview whatever the side showed (M206 45번).
  await setMode(page, 'editor');
  await page.getByRole('button', { name: '새 탭' }).click();
  await expect(tabs(page)).toHaveText([/^제목 없음\.md/, /^제목 없음 2\.md/]);
  await expect(mode).toHaveText('Preview');
  await setMode(page, 'mindmap');
  await page.keyboard.press('Control+t');
  await expect(tabs(page)).toHaveCount(3);
  await expect(activeTab(page)).toContainText('제목 없음 3.md');
  await expect(mode).toHaveText('Preview');

  // The blank tab the window gets by itself keeps the side's mode.
  await setMode(page, 'editor');
  for (let i = 0; i < 3; i++) await page.keyboard.press('Control+w');
  await expect(tabs(page)).toHaveText([/^제목 없음\.md/]);
  await expect(mode).toHaveText('Plain text');

  // And Preview is what the next start shows after a new tab.
  await page.keyboard.press('Control+n');
  await page.reload();
  await expect(mode).toHaveText('Preview');
});

test('보기 menu: modes, the explorer and the theme', async ({ page }) => {
  await startInPlainText(page);
  await page.locator(EDITOR).click();
  await page.keyboard.type('# 제목\n\n본문');

  await menu(page, '보기').click();
  await command(page, 'Preview').click();
  await expect(page.locator('.status-mode')).toHaveText('Preview');
  await expect(page.locator('.preview-block').first()).toContainText('제목');

  await menu(page, '보기').click();
  await command(page, '테마: 다크').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  await menu(page, '보기').click();
  await expect(command(page, '탐색기')).toHaveAttribute('aria-checked', 'false');
  await command(page, '탐색기').click();
  await expect(page.locator('.workspace')).not.toHaveClass(/explorer-hidden/);
  await page.keyboard.press('Control+e');
  await expect(page.locator('.workspace')).toHaveClass(/explorer-hidden/);
});

test('파일 > 폴더 열기 shows the explorer; a file opened over the blank tab replaces it', async ({ page }) => {
  await page.goto('/');
  await menu(page, '파일').click();
  await command(page, '폴더 열기…').click();
  await expect(page.locator('.workspace')).not.toHaveClass(/explorer-hidden/);

  await page.locator('.explorer-row', { hasText: /^README\.md$/ }).click();
  await expect(tabs(page)).toHaveText([/^README\.md/]);

  // A blank tab someone typed in is kept.
  await newPlainTextTab(page);
  await page.keyboard.type('메모');
  await page.locator('.explorer-row', { hasText: /^아이디어\.md$/ }).click();
  await expect(tabs(page)).toHaveText([/^README\.md/, /^제목 없음\.md/, /^아이디어\.md/]);
});

test('편집 menu: undo and redo work in every mode, find opens in the editor', async ({ page }) => {
  await startInPlainText(page);
  await page.locator(EDITOR).click();
  await page.keyboard.type('하나');
  await setMode(page, 'preview');

  await menu(page, '편집').click();
  await command(page, '실행 취소').click();
  await setMode(page, 'editor');
  expect(await sourceText(page)).toBe('');
  await menu(page, '편집').click();
  await command(page, '다시 실행').click();
  expect(await sourceText(page)).toBe('하나');

  await menu(page, '편집').click();
  await command(page, '찾기 / 바꾸기').click();
  await expect(page.locator('.editor-host[data-active] .cm-search')).toBeVisible();
});
