/**
 * PRD M-10 / D-9 — node color & style saved as a comment in the markdown, and
 * the mind-map theme choice.
 */
import { expect, test } from '@playwright/test';
import { EDITOR, node, openDemoFile, sourceText, waitForNode } from './helpers';

test('right-click a node → palette writes the style comment; Ctrl+Z undoes it', async ({ page }) => {
  await openDemoFile(page, ['아이디어.md'], 'mindmap');
  await waitForNode(page, '마인드맵');

  const box = (await node(page, '마인드맵').boundingBox())!;
  await page.mouse.click(box.x + 12, box.y + box.height / 2, { button: 'right' });
  const palette = page.getByRole('dialog', { name: '노드 색/스타일' });
  await expect(palette).toBeVisible();

  await palette.getByRole('button', { name: '파랑' }).click();
  await palette.getByRole('button', { name: '굵게' }).click();
  await palette.getByRole('button', { name: '알약' }).click();
  await page.keyboard.press('Escape');
  await expect(palette).toBeHidden();

  // The node is drawn bold, and the label is unchanged.
  await expect(node(page, '마인드맵')).toHaveClass(/bold/);

  await page.keyboard.press('Control+3');
  expect(await sourceText(page)).toBe(
    '# 아이디어\n\n## 마인드맵 <!-- mm:{"bg":"#aecbfa","bold":true,"shape":"pill"} -->\n### 노드 미리보기\n',
  );

  // Each click was one edit: three undos give the original text back.
  await page.locator(EDITOR).click();
  for (let i = 0; i < 3; i++) await page.keyboard.press('Control+Z');
  expect(await sourceText(page)).toBe('# 아이디어\n\n## 마인드맵\n### 노드 미리보기\n');
});

test('the theme choice is kept', async ({ page }) => {
  await openDemoFile(page, ['아이디어.md'], 'mindmap');
  await waitForNode(page, '마인드맵');
  await page.getByRole('combobox', { name: '테마' }).selectOption('colorful');
  await expect(page.locator('.mindmap')).toHaveAttribute('data-mm-theme', 'colorful');
  await page.reload();
  await page.locator('.explorer-row', { hasText: /^아이디어\.md$/ }).click();
  await expect(page.getByRole('combobox', { name: '테마' })).toHaveValue('colorful');
});
