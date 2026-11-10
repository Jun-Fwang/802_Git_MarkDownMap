/**
 * Split view (PRD C-12, UPDATE_NEEDS round 3 item 1): two sides, each with its own
 * tabs and mode; the same file on both sides shares one text and one undo history.
 */
import { expect, test, type Page } from '@playwright/test';
import { EDITOR, openDemoFile, sourceText } from './helpers';

const left = (page: Page) => page.locator('[data-pane]').nth(0);
const right = (page: Page) => page.locator('[data-pane]').nth(1);
const modeTab = (page: Page) => page.locator('.mode-switch [aria-selected="true"]');
/** Text of each visible editor on screen, left to right. */
const visibleEditors = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.editor-host:not(.is-hidden)')]
      .sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left)
      .map((el) => [...el.querySelectorAll('.cm-line')].map((l) => l.textContent).join('\n')),
  );

async function splitPrd(page: Page) {
  await openDemoFile(page, ['기획', 'PRD.md']);
  await page.getByRole('button', { name: '오른쪽으로 분할' }).click();
  await expect(page.locator('[data-pane]')).toHaveCount(2);
}

test('the split button shows the same file on the right; typing on one side shows on the other', async ({ page }) => {
  await splitPrd(page);
  await expect(right(page).getByRole('tab', { name: /PRD\.md/ })).toHaveAttribute('aria-selected', 'true');
  // Both sides are laid out side by side.
  const l = (await left(page).boundingBox())!;
  const r = (await right(page).boundingBox())!;
  expect(r.x).toBeGreaterThan(l.x + l.width - 1);

  // Type on the right: the left shows it too, and it is one document.
  await page.locator(EDITOR).click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\n오른쪽에서 입력');
  await expect
    .poll(() => visibleEditors(page))
    .toEqual([expect.stringContaining('오른쪽에서 입력'), expect.stringContaining('오른쪽에서 입력')]);
  await expect(page.getByRole('tab', { name: /PRD\.md/ }).first()).toHaveClass(/dirty/);

  // Type on the left, then undo from the right: one undo history.
  const leftBox = (await left(page).boundingBox())!;
  await page.mouse.click(leftBox.x + leftBox.width / 2, leftBox.y + 120);
  await page.keyboard.press('Control+End');
  await page.keyboard.type(' 왼쪽');
  await expect.poll(async () => (await visibleEditors(page))[1]).toContain('오른쪽에서 입력 왼쪽');
  const rightBox = (await right(page).boundingBox())!;
  await page.mouse.click(rightBox.x + rightBox.width / 2, rightBox.y + 120);
  await page.keyboard.press('Control+z');
  await expect
    .poll(() => visibleEditors(page))
    .toEqual([expect.not.stringContaining('왼쪽'), expect.not.stringContaining('왼쪽')]);
});

test('each side has its own mode; the toolbar and shortcuts follow the side worked in', async ({ page }) => {
  await splitPrd(page);
  // The right side is focused after splitting: Ctrl+3 turns only it into a mind map.
  await page.keyboard.press('Control+3');
  await expect(right(page).locator('.mindmap')).toBeVisible();
  await expect(modeTab(page)).toHaveText('MindMap');
  await expect.poll(async () => (await visibleEditors(page)).length).toBe(1);

  // Clicking the left side makes it the focused one.
  const leftBox = (await left(page).boundingBox())!;
  await page.mouse.click(leftBox.x + leftBox.width / 2, leftBox.y + 120);
  await expect(modeTab(page)).toHaveText('Editor');
  await page.keyboard.press('Control+Shift+V');
  await expect(left(page).locator('.preview-scroll')).toBeVisible();
  await expect(right(page).locator('.mindmap')).toBeVisible();

  // An edit in the left preview shows in the right mind map.
  await left(page).locator('.preview-block', { hasText: '메모장처럼' }).click();
  await expect(left(page).locator('.preview-block.editing .block-editor[data-ready]')).toHaveCount(1);
  await page.waitForTimeout(400);
  await page.keyboard.press('End');
  await page.waitForTimeout(150);
  await page.keyboard.type(' 분할');
  await page.keyboard.press('Escape');
  await expect(
    right(page).locator('foreignObject .mm-node', { hasText: '메모장처럼 가벼운 편집기 분할' }),
  ).toBeVisible();
});

test('Ctrl+\\ splits, tabs can be dragged to the other side, and the side closes with its last tab', async ({
  page,
}) => {
  await openDemoFile(page, ['아이디어.md']);
  await page.locator('.explorer-row', { hasText: /^README\.md$/ }).click();
  await page.locator(EDITOR).click();
  await page.keyboard.press('Control+\\');
  await expect(page.locator('[data-pane]')).toHaveCount(2);
  await expect(right(page).getByRole('tab')).toHaveText([/README/]);

  // Opening a file goes to the focused (right) side.
  await page.locator('.explorer-row', { hasText: /^2장\.md$/ }).click();
  await expect(right(page).getByRole('tab')).toHaveText([/README/, /2장/]);
  await expect(left(page).getByRole('tab')).toHaveText([/아이디어/, /README/]);

  // Drag "2장" onto the left tab bar: it moves there.
  const from = (await right(page).getByRole('tab', { name: /2장/ }).boundingBox())!;
  const to = (await left(page)
    .getByRole('tab', { name: /아이디어/ })
    .boundingBox())!;
  await page.mouse.move(from.x + 20, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width - 5, to.y + to.height / 2, { steps: 10 });
  await page.mouse.up();
  await expect(right(page).getByRole('tab')).toHaveText([/README/]);
  await expect(left(page).getByRole('tab')).toHaveText([/아이디어/, /2장/, /README/]);

  // Closing the right side's last tab closes the side; README stays open on the left.
  await right(page).getByRole('button', { name: 'README.md 닫기' }).click();
  await expect(page.locator('[data-pane]')).toHaveCount(1);
  await expect(left(page).getByRole('tab')).toHaveText([/아이디어/, /2장/, /README/]);
});

test('dragging the divider changes the widths', async ({ page }) => {
  await splitPrd(page);
  const divider = page.getByRole('separator', { name: /화면 나누기 경계/ });
  const before = (await left(page).boundingBox())!.width;
  const d = (await divider.boundingBox())!;
  await page.mouse.move(d.x + 2, d.y + 200);
  await page.mouse.down();
  await page.mouse.move(d.x + 2 - 150, d.y + 200, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await left(page).boundingBox())!.width).toBeLessThan(before - 100);
  // The editor over the left side follows.
  const widths = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.editor-host:not(.is-hidden)')]
      .map((el) => el.getBoundingClientRect())
      .sort((a, b) => a.left - b.left)
      .map((r) => r.width),
  );
  expect(Math.abs(widths[0] - (await left(page).boundingBox())!.width)).toBeLessThan(3);
});

test('a document open on both sides is closed with its last tab', async ({ page }) => {
  await splitPrd(page);
  await page.locator(EDITOR).click();
  await page.keyboard.type('x');
  const asked: string[] = [];
  page.on('dialog', (d) => {
    asked.push(d.message());
    void d.dismiss();
  });
  // Still open on the left: no question.
  await right(page).getByRole('button', { name: 'PRD.md 닫기' }).click();
  await expect(page.locator('[data-pane]')).toHaveCount(1);
  expect(asked).toHaveLength(0);
  expect(await sourceText(page)).toContain('x');
  // The last tab: asked (and kept, as the question was dismissed).
  await left(page).getByRole('button', { name: 'PRD.md 닫기' }).click();
  await expect.poll(() => asked.length).toBe(1);
  await expect(left(page).getByRole('tab', { name: /PRD\.md/ })).toHaveCount(1);
});
