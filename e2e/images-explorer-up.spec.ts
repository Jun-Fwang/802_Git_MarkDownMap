/**
 * M206 items 2 and 3: images next to the markdown file show in the preview (PRD P-16),
 * and the explorer can go up to the parent folder (PRD C-13).
 */
import { expect, test } from '@playwright/test';
import { openDemoFile, showExplorerAtStart } from './helpers';

test('local images show in the preview, in the editor and as Obsidian embeds', async ({ page }) => {
  await openDemoFile(page, ['기획', '사진.md'], 'preview');
  const imgs = page.locator('.preview-scroll img');
  await expect(imgs).toHaveCount(3);

  // ../image.png is read from the folder above the markdown file.
  const logo = page.locator('.preview-scroll img[alt="로고"]');
  await expect(logo).toHaveAttribute('src', /^blob:/);
  await expect.poll(() => logo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(2);

  // ![[image.png|40]] is found in the open folder, at the given width.
  const embed = page.locator('.preview-scroll img[data-wiki]');
  await expect(embed).toHaveAttribute('src', /^blob:/);
  await expect(embed).toHaveAttribute('width', '40');

  // A missing file is marked, not left as a silent broken image.
  await expect(page.locator('.preview-scroll img[alt="없는 그림"]')).toHaveClass(/image-missing/);

  // While editing, the editor shows the picture but keeps the markdown as written.
  await logo.click();
  const edited = page.locator('.preview-scroll .editing .ProseMirror img[alt="로고"]');
  await expect(edited).toHaveAttribute('src', /^blob:/);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+3');
  await expect(page.locator('.editor-host[data-active] .cm-content')).toContainText('![로고](../image.png)');
});

test('the explorer goes up to the parent folder, keeping the folder it left open', async ({ page }) => {
  await showExplorerAtStart(page);
  await page.addInitScript(() => {
    try {
      localStorage.setItem('markdownmap.lastFolder', '/데모 폴더/기획');
    } catch {
      // ignore
    }
  });
  await page.goto('/');
  await expect(page.locator('.explorer-root')).toHaveText('기획');
  await expect(page.locator('.explorer-row', { hasText: /^PRD\.md$/ })).toBeVisible();

  await page.getByRole('button', { name: '상위 폴더로' }).click();
  await expect(page.locator('.explorer-root')).toHaveText('데모 폴더');
  await expect(page.locator('.explorer-row', { hasText: /^README\.md$/ })).toBeVisible();
  // The folder we came from is open.
  await expect(page.locator('[role="treeitem"][aria-expanded="true"] .explorer-row', { hasText: /^기획$/ })).toBeVisible();
  await expect(page.locator('.explorer-row', { hasText: /^PRD\.md$/ })).toBeVisible();

  // The demo folder is the top: going up again changes nothing.
  await page.getByRole('button', { name: '상위 폴더로' }).click();
  await expect(page.locator('.explorer-root')).toHaveText('데모 폴더');
});
