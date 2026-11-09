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

/** Wheel events as a laptop touchpad sends them (small, fractional; a pinch has ctrlKey). */
const touchpad = (page: Page, at: { x: number; y: number }, steps: { dx?: number; dy: number; ctrl?: boolean }[]) =>
  page.evaluate(
    ({ at, steps }) => {
      const target = document.elementFromPoint(at.x, at.y)!;
      for (const s of steps) {
        target.dispatchEvent(
          new WheelEvent('wheel', {
            deltaX: s.dx ?? 0,
            deltaY: s.dy,
            ctrlKey: !!s.ctrl,
            clientX: at.x,
            clientY: at.y,
            bubbles: true,
            cancelable: true,
          }),
        );
      }
    },
    { at, steps },
  );

test('touchpad: two fingers pan the canvas, a pinch zooms around the fingers', async ({ page }) => {
  await openDemoFile(page, ['기획', 'PRD.md'], 'mindmap');
  await waitForNode(page, '목표');
  const canvas = (await page.locator('.mindmap').boundingBox())!;
  const empty = { x: canvas.x + 40, y: canvas.y + canvas.height - 40 };

  // Two-finger move: 10 small steps of (-6.5, -4.5) → content moves +65, +45; no zoom.
  const before = await center(page, '목표');
  await touchpad(
    page,
    empty,
    Array.from({ length: 10 }, () => ({ dx: -6.5, dy: -4.5 })),
  );
  const panned = await center(page, '목표');
  expect(panned.x - before.x).toBeCloseTo(65, -1);
  expect(panned.y - before.y).toBeCloseTo(45, -1);
  expect(panned.width).toBeCloseTo(before.width, 0);

  // Spreading the fingers over the node zooms in around it.
  await touchpad(
    page,
    panned,
    Array.from({ length: 10 }, () => ({ dy: -4.2, ctrl: true })),
  );
  const zoomed = await center(page, '목표');
  expect(zoomed.width).toBeGreaterThan(panned.width * 1.3);
  expect(Math.abs(zoomed.x - panned.x)).toBeLessThan(25);
  expect(Math.abs(zoomed.y - panned.y)).toBeLessThan(25);

  // Pinching zooms back out.
  await touchpad(
    page,
    zoomed,
    Array.from({ length: 10 }, () => ({ dy: 4.2, ctrl: true })),
  );
  expect((await center(page, '목표')).width).toBeCloseTo(panned.width, 0);
  await expect(page.locator('.topbar-title')).not.toContainText('●');

  // The hidden diagnostics (Ctrl+Alt+W) show how each event was taken.
  await page.keyboard.press('Control+Alt+w');
  const debug = page.getByLabel('휠 입력 진단');
  await touchpad(page, empty, [{ dx: 3, dy: 2.5 }]);
  await expect(debug).toContainText('이동  3.0  2.5');
  await touchpad(page, empty, [{ dy: -2, ctrl: true }]);
  await expect(debug).toContainText('핀치');
  await page.keyboard.press('Control+Alt+w');
  await expect(debug).toHaveCount(0);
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
  const handle = (await panel.locator('.mm-panel-resize-corner').boundingBox())!;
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
  await panel.locator('.mm-panel-resize-corner').dblclick();
  await expect.poll(async () => (await cssSize()).w).toBe(before.w);
});

test('dragging a panel edge widens what it shows, not just the node box', async ({ page }) => {
  // UPDATE_NEEDS round 2: the library's own (invisible) side handle widened only the node box.
  await openDemoFile(page, ['기획', 'PRD.md'], 'mindmap');
  await waitForNode(page, '목표');
  await node(page, '목표').getByRole('button', { name: '하위 내용을 포함한 프리뷰로 변경' }).click();
  const panel = page.locator('foreignObject .mm-panel');
  await expect(panel).toBeVisible();
  const measure = () =>
    panel.evaluate((el: HTMLElement) => ({
      w: el.offsetWidth,
      h: el.offsetHeight,
      body: el.querySelector<HTMLElement>('.mm-panel-body')!.clientWidth,
      holder: Number(el.closest('foreignObject')!.getAttribute('width')),
      left: Math.round(el.getBoundingClientRect().left),
    }));
  const before = await measure();
  const scale = (await panel.boundingBox())!.width / before.w;

  // Drag the right edge 240 screen pixels to the right.
  const edge = (await panel.locator('.mm-panel-resize-right').boundingBox())!;
  const from = { x: edge.x + edge.width / 2, y: edge.y + edge.height / 2 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 240, from.y + 40, { steps: 12 });
  await page.mouse.up();

  await expect.poll(async () => (await measure()).w).toBeCloseTo(before.w + 240 / scale, -1);
  const after = await measure();
  // The content area grew with the panel; only the width changed (right edge).
  expect(after.body - before.body).toBeCloseTo(after.w - before.w, -1);
  expect(after.h).toBe(before.h);
  // Node box and panel agree, and the panel stayed where it was on screen.
  expect(after.holder).toBeCloseTo(after.w, 0);
  expect(Math.abs(after.left - before.left)).toBeLessThanOrEqual(2);

  // The library's side handles are off: dragging the panel's left side does not
  // change the node box.
  const box = (await panel.boundingBox())!;
  await page.mouse.move(box.x + 1, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x - 120, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  const holderW = Number(await page.locator('foreignObject', { has: page.locator('.mm-panel') }).getAttribute('width'));
  expect(holderW).toBeCloseTo(after.w, 0);
});

test('a preview panel opens over the whole window, and its blocks can be edited there', async ({ page }) => {
  await openDemoFile(page, ['기획', 'PRD.md'], 'mindmap');
  await waitForNode(page, '목표');
  await node(page, '목표').getByRole('button', { name: '하위 내용을 포함한 프리뷰로 변경' }).click();
  await page
    .locator('foreignObject .mm-panel')
    .getByRole('button', { name: '창 전체로 크게 보기 (편집 가능)' })
    .click();

  const full = page.getByRole('dialog', { name: '목표 전체 화면' });
  await expect(full).toBeVisible();
  // Fills the app window.
  const box = (await full.boundingBox())!;
  const vp = page.viewportSize()!;
  expect(box.width).toBe(vp.width);
  expect(box.height).toBe(vp.height);

  // Edit a block in place: Esc ends editing first, then closes the view.
  await full.locator('.preview-block', { hasText: '메모장처럼' }).dblclick();
  await expect(full.locator('.preview-block.editing .ProseMirror')).toBeFocused();
  await page.keyboard.press('End');
  await page.keyboard.type(' 확대');
  await page.keyboard.press('Escape');
  await expect(full.locator('.preview-block', { hasText: '편집기 확대' })).toBeVisible();
  await expect(full).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(full).toBeHidden();

  // The edit is in the document, and the panel on the map shows it.
  await expect(page.locator('.topbar-title')).toContainText('●');
  await expect(page.locator('foreignObject .mm-panel')).toContainText('편집기 확대');
  await page.keyboard.press('Control+1');
  expect(await sourceText(page)).toContain('- 메모장처럼 가벼운 편집기 확대');
});

test('closing the full-window panel with ✕ keeps a block edit in progress', async ({ page }) => {
  await openDemoFile(page, ['기획', 'PRD.md'], 'mindmap');
  await waitForNode(page, '목표');
  await node(page, '목표').getByRole('button', { name: '하위 내용을 포함한 프리뷰로 변경' }).click();
  await page
    .locator('foreignObject .mm-panel')
    .getByRole('button', { name: '창 전체로 크게 보기 (편집 가능)' })
    .click();
  const full = page.getByRole('dialog', { name: '목표 전체 화면' });
  await full.locator('.preview-block', { hasText: '메모장처럼' }).dblclick();
  await expect(full.locator('.preview-block.editing .ProseMirror')).toBeFocused();
  await page.keyboard.press('End');
  await page.keyboard.type(' 닫기');
  await full.getByRole('button', { name: '전체 화면 닫기' }).click();
  await expect(full).toBeHidden();
  await page.keyboard.press('Control+1');
  expect(await sourceText(page)).toContain('- 메모장처럼 가벼운 편집기 닫기');
});

test("a panel's expand button shows its children again without drawing the map twice", async ({ page }) => {
  // UPDATE_NEEDS round 2 follow-up: redrawing while the library was still drawing the
  // expanded node left both trees on the canvas (every node twice).
  await openDemoFile(page, ['기획', 'PRD.md'], 'mindmap');
  await waitForNode(page, '메모장처럼 가벼운 편집기');
  const nodes = page.locator('.mindmap-canvas g.smm-node-container > g.smm-node');
  const all = await nodes.count();
  await node(page, '목표').getByRole('button', { name: '하위 내용을 포함한 프리뷰로 변경' }).click();
  await expect(page.locator('foreignObject .mm-panel')).toBeVisible();
  await expect(nodes).toHaveCount(all - 2);

  await page
    .locator('g.smm-node', { has: page.locator('.mm-panel') })
    .locator('g.smm-expand-btn')
    .click();
  await expect(page.locator('foreignObject .mm-panel')).toHaveCount(0);
  await waitForNode(page, '메모장처럼 가벼운 편집기');
  await page.waitForTimeout(500);
  await expect(nodes).toHaveCount(all);
  await expect(node(page, '목표')).toHaveCount(1);
});
