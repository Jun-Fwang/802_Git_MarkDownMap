/**
 * PRD C-10 — right-click in the explorer → "새 파일".
 */
import { expect, test } from '@playwright/test';
import { openDemoFile } from './helpers';

test('right-click a folder → 새 파일 creates an empty .md inside it and opens it', async ({ page }) => {
  await openDemoFile(page, ['README.md']);

  await page.locator('.explorer-row', { hasText: /^기획$/ }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: '새 파일' }).click();
  const box = page.getByRole('textbox', { name: '새 파일 이름' });
  await expect(box).toBeFocused();

  // Invalid name: an error, nothing created.
  await box.fill('a:b');
  await box.press('Enter');
  await expect(page.locator('.explorer-new-error')).toContainText('쓸 수 없습니다');

  // Existing name ("PRD" → "PRD.md" is already in 기획).
  await box.fill('PRD');
  await box.press('Enter');
  await expect(page.locator('.explorer-new-error')).toContainText('이미 있습니다');

  // A new name: created with .md, listed inside 기획 and opened.
  await box.fill('회의 메모');
  await box.press('Enter');
  await expect(box).toBeHidden();
  await expect(page.locator('.topbar-title')).toContainText('회의 메모.md');
  await expect(page.locator('.explorer-row.selected')).toHaveText('회의 메모.md');
});

test('right-click on a file creates next to it; Esc cancels', async ({ page }) => {
  await openDemoFile(page, ['README.md']);

  await page.locator('.explorer-row', { hasText: /^아이디어\.md$/ }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: '새 파일' }).click();
  const box = page.getByRole('textbox', { name: '새 파일 이름' });
  await box.press('Escape');
  await expect(box).toBeHidden();

  // Blank area under the tree → the opened (root) folder.
  await page.locator('.explorer-tree').click({ button: 'right', position: { x: 100, y: 400 } });
  await page.getByRole('menuitem', { name: '새 파일' }).click();
  await box.fill('새 문서');
  await box.press('Enter');
  await expect(page.locator('.topbar-title')).toContainText('새 문서.md');
});
