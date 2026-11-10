/**
 * Folding headings in the Preview (PRD P-13): a folded heading hides everything up to
 * the next heading of the same or a higher level; folds are the mind map's collapsed nodes.
 */
import { expect, test, type Page } from '@playwright/test';
import { EDITOR, node, openDemoFile, waitForNode } from './helpers';

const DOC = [
  '# 프로젝트',
  '',
  '소개 문단',
  '',
  '## 기능',
  '',
  '기능 설명',
  '',
  '### 에디터',
  '',
  '에디터 설명',
  '',
  '## 일정',
  '',
  '1주차',
  '',
].join('\n');

async function openWith(page: Page, text: string) {
  await openDemoFile(page, ['기획', 'PRD.md']);
  await page.locator(EDITOR).click();
  await page.keyboard.press('Control+A');
  await page.keyboard.insertText(text);
}

const block = (page: Page, text: string) => page.locator('.preview-scroll .preview-block', { hasText: text });
const toggle = (page: Page, heading: string) =>
  page.locator('.preview-scroll').getByRole('button', { name: new RegExp(`^${heading} (접기|펼치기)$`) });

test('folding a heading hides its section up to the next heading of its level, sub-headings included', async ({
  page,
}) => {
  await openWith(page, DOC);
  await page.keyboard.press('Control+2');
  await expect(block(page, '에디터 설명')).toBeVisible();
  // The root heading has no fold button; the others do.
  await expect(page.locator('.preview-scroll .fold-toggle')).toHaveCount(3);

  await toggle(page, '기능').click();
  await expect(block(page, '기능 설명')).toHaveCount(0);
  await expect(block(page, '### 에디터'.slice(4))).toHaveCount(0);
  await expect(block(page, '에디터 설명')).toHaveCount(0);
  await expect(block(page, '1주차')).toBeVisible();
  await expect(page.locator('.preview-block[data-folded="3"]')).toContainText('기능');
  // Clicking the button does not open the heading for editing.
  await expect(page.locator('.preview-block.editing')).toHaveCount(0);

  await toggle(page, '기능').click();
  await expect(block(page, '에디터 설명')).toBeVisible();
  await expect(page.locator('.preview-block[data-folded]')).toHaveCount(0);
});

test('the toolbar folds all, unfolds all, and shows headings down to a level', async ({ page }) => {
  await openWith(page, DOC);
  await page.keyboard.press('Control+2');
  const tools = page.getByRole('toolbar', { name: '제목 접기' });

  await tools.getByRole('button', { name: '모두 접기' }).click();
  await expect(page.locator('.preview-scroll .preview-block')).toHaveCount(4); // # 프로젝트, 소개, ## 기능, ## 일정
  await tools.getByRole('button', { name: '###까지' }).click();
  await expect(block(page, '기능 설명')).toBeVisible();
  await expect(block(page, '에디터 설명')).toHaveCount(0);
  await expect(block(page, '1주차')).toBeVisible();
  await tools.getByRole('button', { name: '모두 펼치기' }).click();
  await expect(block(page, '에디터 설명')).toBeVisible();
});

test('folds are shared with the mind map, live when both are on screen', async ({ page }) => {
  await openWith(page, DOC);
  await page.keyboard.press('Control+2');
  await toggle(page, '기능').click();

  // The mind map shows 기능 collapsed.
  await page.keyboard.press('Control+3');
  await waitForNode(page, '기능');
  await expect(node(page, '에디터')).toHaveCount(0);

  // Side by side: preview on the left, mind map on the right.
  await page.getByRole('button', { name: '오른쪽으로 분할' }).click();
  await page.keyboard.press('Control+3');
  const left = page.locator('[data-pane]').nth(0);
  const right = page.locator('[data-pane]').nth(1);
  await expect(right.locator('.mindmap')).toBeVisible();
  const leftBox = (await left.boundingBox())!;
  await page.mouse.click(leftBox.x + leftBox.width / 2, leftBox.y + leftBox.height - 30);
  await page.keyboard.press('Control+2');
  await expect(left.locator('.preview-block[data-folded]')).toHaveCount(1);

  await left.getByRole('button', { name: '기능 펼치기' }).click();
  await expect(right.locator('foreignObject .mm-node', { hasText: '에디터' })).toBeVisible();
  await left.getByRole('button', { name: '기능 접기' }).click();
  await expect(right.locator('foreignObject .mm-node', { hasText: '에디터' })).toHaveCount(0);
});

test('opening the preview at a place inside a folded section unfolds it', async ({ page }) => {
  const long = DOC.replace('기능 설명', Array.from({ length: 80 }, (_, i) => `기능 설명 ${i + 1}`).join('\n\n'));
  await openWith(page, long);
  await page.keyboard.press('Control+2');
  await toggle(page, '기능').click();
  await expect(block(page, '기능 설명 40')).toHaveCount(0);

  // In the editor, look at the middle of the folded section, then come back.
  await page.keyboard.press('Control+1');
  await page.locator(EDITOR).click();
  await page.keyboard.press('Control+Home');
  for (let i = 0; i < 6; i++) await page.keyboard.press('PageDown');
  await page.waitForTimeout(200);
  await page.keyboard.press('Control+2');
  await expect(block(page, '기능 설명 40')).toHaveCount(1);
  await expect(page.locator('.preview-block[data-folded]')).toHaveCount(0);
});
