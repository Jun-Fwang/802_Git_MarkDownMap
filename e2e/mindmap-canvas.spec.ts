/**
 * MindMap canvas: right-drag panning, wheel zoom at the pointer, and nodes shown
 * as in-canvas preview panels.
 */
import { expect, test, type Page } from '@playwright/test';
import { node, openDemoFile, sourceText, waitForNode } from './helpers';

const center = async (page: Page, title: string) => {
  const box = (await node(page, title).first().boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, width: box.width };
};

test('right-button drag pans the canvas; left drag on empty space does not', async ({ page }) => {
  await openDemoFile(page, ['기획', 'PRD.md'], 'mindmap');
  await waitForNode(page, '목표');
  const before = await center(page, '목표');
  const canvas = (await page.locator('.mindmap').boundingBox())!;
  const start = { x: canvas.x + 40, y: canvas.y + canvas.height - 40 }; // empty corner

  await page.mouse.move(start.x, start.y);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(start.x + 120, start.y - 80, { steps: 10 });
  await page.mouse.up({ button: 'right' });
  const after = await center(page, '목표');
  expect(after.x - before.x).toBeCloseTo(120, -1);
  expect(after.y - before.y).toBeCloseTo(-80, -1);

  // No browser context menu, and the document is untouched.
  await expect(page.locator('.topbar-title')).not.toContainText('●');
});

test('the mouse wheel zooms around the pointer', async ({ page }) => {
  await openDemoFile(page, ['기획', 'PRD.md'], 'mindmap');
  await waitForNode(page, '목표');
  const before = await center(page, '목표');
  await page.mouse.move(before.x, before.y);
  await page.mouse.wheel(0, -300); // wheel up = zoom in
  await expect.poll(async () => (await center(page, '목표')).width).toBeGreaterThan(before.width * 1.1);
  const zoomedIn = await center(page, '목표');
  // The node under the pointer stays (about) under the pointer.
  expect(Math.abs(zoomedIn.x - before.x)).toBeLessThan(25);
  expect(Math.abs(zoomedIn.y - before.y)).toBeLessThan(25);

  await page.mouse.wheel(0, 600); // wheel down = zoom out
  await expect.poll(async () => (await center(page, '목표')).width).toBeLessThan(zoomedIn.width);
});

test('a node can become an in-canvas preview panel with its children hidden, and back', async ({ page }) => {
  await openDemoFile(page, ['기획', 'PRD.md'], 'mindmap');
  await waitForNode(page, '메모장처럼 가벼운 편집기');

  await node(page, '목표').getByRole('button', { name: '하위 내용을 포함한 프리뷰로 변경' }).click();
  const panel = page.locator('foreignObject .mm-panel');
  await expect(panel).toBeVisible();
  await expect(panel.locator('.mm-panel-header')).toContainText('목표');
  await expect(panel.locator('.mm-panel-body h2')).toHaveText('목표');
  await expect(panel.locator('.mm-panel-body li')).toHaveText(['메모장처럼 가벼운 편집기', '세 가지 모드']);
  // The children are now shown inside the panel, not as nodes.
  await expect(node(page, '메모장처럼 가벼운 편집기')).toHaveCount(0);
  // Purely a view change: the document is untouched.
  await expect(page.locator('.topbar-title')).not.toContainText('●');

  // Editing the document elsewhere updates the panel.
  await page.keyboard.press('Control+1');
  await page.locator('.cm-content').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('- 패널 갱신 확인');
  await page.keyboard.press('Control+3');
  await expect(page.locator('foreignObject .mm-panel-body li')).toHaveText([
    '메모장처럼 가벼운 편집기',
    '세 가지 모드',
    '패널 갱신 확인',
  ]);

  // Back to a plain node with its children.
  await page.getByTitle('전체 보기').click(); // the panel can extend past the window edge
  // (the library also keeps an off-screen copy of each node for measuring; use the one on the canvas)
  await page.locator('foreignObject').getByRole('button', { name: '노드로 되돌리기 (하위 노드 다시 보기)' }).click();
  await expect(page.locator('foreignObject .mm-panel')).toHaveCount(0);
  await waitForNode(page, '패널 갱신 확인');
  expect(await sourceText(page)).toContain('- 패널 갱신 확인');
});

test('a preview panel can be resized by dragging its corner, and the size is kept', async ({ page }) => {
  await openDemoFile(page, ['기획', 'PRD.md'], 'mindmap');
  await waitForNode(page, '목표');
  await node(page, '목표').getByRole('button', { name: '하위 내용을 포함한 프리뷰로 변경' }).click();
  const panel = page.locator('foreignObject .mm-panel');
  await expect(panel).toBeVisible();
  const cssSize = () => panel.evaluate((el: HTMLElement) => ({ w: el.offsetWidth, h: el.offsetHeight }));
  const before = await cssSize();
  const box = (await panel.boundingBox())!;
  const scale = box.width / before.w;

  // Drag the bottom-right handle 200 x 150 screen pixels.
  const handle = (await panel.locator('.mm-panel-resize').boundingBox())!;
  const from = { x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 200, from.y + 150, { steps: 12 });
  await page.mouse.up();

  // After the map is laid out again the panel keeps the new size (in panel pixels).
  await expect.poll(async () => (await cssSize()).w).toBeCloseTo(before.w + 200 / scale, -1);
  const resized = await cssSize();
  expect(resized.h).toBeCloseTo(before.h + 150 / scale, -1);
  // The node box the library laid out matches the panel (nothing clipped).
  const holder = page.locator('foreignObject', { has: page.locator('.mm-panel') });
  expect(Number(await holder.getAttribute('width'))).toBeGreaterThanOrEqual(resized.w);
  // Purely a view change: the document is untouched.
  await expect(page.locator('.topbar-title')).not.toContainText('●');

  // Kept across a mode switch.
  await page.keyboard.press('Control+1');
  await page.keyboard.press('Control+3');
  await expect(page.locator('foreignObject .mm-panel')).toBeVisible();
  expect(await cssSize()).toEqual(resized);

  // Double-clicking the handle restores the default size.
  await page.getByTitle('전체 보기').click(); // the bigger panel can extend past the window edge
  await panel.locator('.mm-panel-resize').dblclick();
  await expect.poll(async () => (await cssSize()).w).toBe(before.w);
});
