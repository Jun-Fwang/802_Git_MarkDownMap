/**
 * Window zoom (PRD C-18): Ctrl + / Ctrl - / Ctrl 0 and Ctrl+wheel, kept after a restart;
 * the mind map keeps Ctrl+wheel for its own zoom. 도움말 > 단축키 보기 (C-19).
 */
import { expect, test, type Page } from '@playwright/test';
import { EDITOR, openDemoFile } from './helpers';

// The browser demo zooms with CSS zoom (the desktop app uses the webview's zoom).
const zoom = (page: Page) => page.evaluate(() => document.documentElement.style.zoom || '1');

test('Ctrl +, Ctrl -, Ctrl 0 and Ctrl+wheel zoom the window', async ({ page }) => {
  await openDemoFile(page, ['기획', 'PRD.md'], 'editor');
  await page.locator(EDITOR).click();
  await page.keyboard.press('Control+=');
  await page.keyboard.press('Control+Shift+=');
  expect(await zoom(page)).toBe('1.25');
  await expect(page.locator('.status-zoom')).toHaveText('125%');
  await page.keyboard.press('Control+-');
  expect(await zoom(page)).toBe('1.1');
  // Typed text is untouched by the zoom keys.
  await expect(page.locator(EDITOR)).not.toContainText('=');

  await page.keyboard.press('Control+0');
  expect(await zoom(page)).toBe('1');
  await expect(page.locator('.status-zoom')).toHaveCount(0);

  const box = (await page.locator(EDITOR).boundingBox())!;
  await page.mouse.move(box.x + 50, box.y + 50);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, 100);
  await page.keyboard.up('Control');
  await expect.poll(() => zoom(page)).toBe('0.9');

  // Kept after a restart; the menu shows it and resets it.
  await page.reload();
  expect(await zoom(page)).toBe('0.9');
  await page.getByRole('menuitem', { name: '보기' }).click();
  await page.getByRole('menuitem', { name: /원래 크기 \(지금 90%\)/ }).click();
  expect(await zoom(page)).toBe('1');
});

test('Ctrl+wheel over the mind map zooms the map, not the window', async ({ page }) => {
  await openDemoFile(page, ['기획', 'PRD.md'], 'mindmap');
  const map = page.locator('.mindmap');
  const box = (await map.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -100);
  await page.keyboard.up('Control');
  await page.waitForTimeout(200);
  expect(await zoom(page)).toBe('1');
});

test('도움말 > 단축키 보기 and F1 show the shortcut list', async ({ page }) => {
  await openDemoFile(page, ['기획', 'PRD.md'], 'editor');
  await page.getByRole('menuitem', { name: '도움말' }).click();
  await page.getByRole('menuitem', { name: /단축키 보기/ }).click();
  const dialog = page.getByRole('dialog', { name: '단축키' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('Ctrl+E');
  await expect(dialog).toContainText('셀 안 줄바꿈');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await page.keyboard.press('F1');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: '닫기' }).click();
  await expect(dialog).toHaveCount(0);
});
