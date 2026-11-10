/**
 * Callouts (PRD P-14): a box grouping blocks, with a background color, stored as
 * `> [!note|color]` (Obsidian style) so the file stays plain markdown.
 */
import { expect, test, type Page } from '@playwright/test';
import { EDITOR, node, openDemoFile, sourceText, waitForNode } from './helpers';

/** A new untitled document with `text`, shown in Preview. */
async function openDoc(page: Page, text: string) {
  await openDemoFile(page, ['기획', 'PRD.md'], 'editor');
  await page.keyboard.press('Control+n');
  await page.locator(EDITOR).click();
  await page.keyboard.insertText(text);
  await page.keyboard.press('Control+2');
}

async function source(page: Page) {
  await page.keyboard.press('Control+1');
  const text = await sourceText(page);
  await page.keyboard.press('Control+2');
  return text;
}

const callout = (page: Page) => page.locator('.preview-scroll .callout');
const blockMenu = (page: Page) => page.getByRole('menu', { name: '블록 메뉴' });

async function ready(page: Page) {
  await expect(page.locator('.preview-block.editing .block-editor[data-ready]')).toHaveCount(1);
  await page.waitForTimeout(400);
}

test('a callout is shown as a colored box; its 🎨 button changes the color in the file', async ({ page }) => {
  await openDoc(page, '# 문서\n\n> [!note|yellow] 알림\n> 첫 줄\n>\n> ## 안의 제목\n\n끝 문단\n');
  await expect(callout(page)).toHaveAttribute('data-color', 'yellow');
  await expect(callout(page).locator('.callout-title')).toHaveText('알림');
  await expect(callout(page)).not.toContainText('[!note');
  // A heading inside a callout is plain text: no fold button.
  await expect(callout(page).locator('.fold-toggle')).toHaveCount(0);

  await callout(page).hover();
  await page.getByRole('button', { name: '콜아웃 배경색' }).click();
  await expect(blockMenu(page).getByRole('menuitemradio', { name: '노랑' })).toHaveAttribute('aria-checked', 'true');
  await blockMenu(page).getByRole('menuitemradio', { name: '파랑' }).click();
  await expect(callout(page)).toHaveAttribute('data-color', 'blue');
  expect(await source(page)).toContain('> [!note|blue] 알림\n> 첫 줄');
});

test('selected blocks are grouped into one callout from the right-click menu, and taken out again', async ({
  page,
}) => {
  await openDoc(page, '# 문서\n\n## 할 일\n\n첫 문단\n\n- 하나\n- 둘\n\n마지막 문단\n');
  // Select from "첫 문단" to "둘".
  const from = (await page.locator('.preview-block', { hasText: '첫 문단' }).boundingBox())!;
  const to = (await page.locator('.preview-block', { hasText: '하나' }).boundingBox())!;
  await page.mouse.move(from.x + 12, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + 80, to.y + to.height - 8, { steps: 8 });
  await page.mouse.up();
  await page.mouse.click(to.x + 40, to.y + 10, { button: 'right' });
  await blockMenu(page).getByRole('menuitem', { name: '선택한 블록 2개를 콜아웃으로 묶기' }).click();
  await expect(callout(page)).toHaveCount(1);
  await expect(callout(page)).toContainText('첫 문단');
  await expect(callout(page)).toContainText('둘');
  expect(await source(page)).toContain('## 할 일\n\n> [!note]\n> 첫 문단\n>\n> - 하나\n> - 둘\n\n마지막 문단');

  // The mind map still shows the section; the callout is its content.
  await page.keyboard.press('Control+3');
  await waitForNode(page, '할 일');
  await expect(node(page, '하나')).toHaveCount(0);
  await page.keyboard.press('Control+2');

  await callout(page).click({ button: 'right' });
  await blockMenu(page).getByRole('menuitem', { name: '콜아웃 해제' }).click();
  await expect(callout(page)).toHaveCount(0);
  expect(await source(page)).toContain('## 할 일\n\n첫 문단\n\n- 하나\n- 둘\n\n마지막 문단');
});

test('editing a callout edits only its content; the quote marks and color stay', async ({ page }) => {
  await openDoc(page, '# 문서\n\n> [!note|green]\n> 안쪽 문단\n');
  await callout(page).getByText('안쪽 문단').click();
  await ready(page);
  await expect(page.locator('.preview-block.editing')).toHaveAttribute('data-color', 'green');
  await expect(page.locator('.preview-block.editing .ProseMirror')).not.toContainText('[!note');
  await page.keyboard.press('End');
  await page.waitForTimeout(150);
  await page.keyboard.type(' 추가');
  await page.keyboard.press('Enter');
  await page.keyboard.type('둘째 줄');
  await page.keyboard.press('Escape');
  await expect(callout(page)).toContainText('둘째 줄');
  expect(await source(page)).toContain('> [!note|green]\n> 안쪽 문단 추가\n>\n> 둘째 줄');
});

test('"/ " → 콜아웃 turns the block being edited into a callout; the menu also makes one block a callout', async ({
  page,
}) => {
  await openDoc(page, '# 문서\n\n바꿀 문단\n\n다른 문단\n');
  await page.locator('.preview-block', { hasText: '바꿀 문단' }).click();
  await ready(page);
  await page.keyboard.press('Home');
  await page.waitForTimeout(150);
  await page.keyboard.type('/ ');
  await page.getByRole('listbox', { name: '줄 형식' }).getByRole('option', { name: /콜아웃/ }).click();
  await expect(callout(page)).toHaveCount(1);
  await expect(callout(page)).toContainText('바꿀 문단');

  await page.locator('.preview-block', { hasText: '다른 문단' }).click({ button: 'right' });
  await blockMenu(page).getByRole('menuitem', { name: '콜아웃으로 만들기' }).click();
  await expect(callout(page)).toHaveCount(2);
  expect(await source(page)).toBe('# 문서\n\n> [!note]\n> 바꿀 문단\n\n> [!note]\n> 다른 문단\n');
});
