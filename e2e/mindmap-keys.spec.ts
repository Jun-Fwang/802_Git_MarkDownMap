/**
 * PRD M-5 — adding nodes from the keyboard: Enter adds the next sibling,
 * Tab and Shift+Enter add a child. Each new node opens its name box.
 */
import { expect, test, type Page } from '@playwright/test';
import { node, openDemoFile, sourceText, waitForNode, setMode } from './helpers';

/** Clicks a node's label (its center may be the 📄 button). */
async function select(page: Page, title: string) {
  const box = (await node(page, title).boundingBox())!;
  await page.mouse.click(box.x + 12, box.y + box.height / 2);
}

async function addAndName(page: Page, key: string, name: string) {
  await page.keyboard.press(key);
  const rename = page.locator('.mindmap-rename');
  await expect(rename).toBeFocused();
  await rename.fill(name);
  await rename.press('Enter');
  await waitForNode(page, name);
}

test('Enter adds a sibling, Shift+Enter and Tab add a child', async ({ page }) => {
  await openDemoFile(page, ['아이디어.md'], 'mindmap');
  await waitForNode(page, '마인드맵');

  await select(page, '마인드맵');
  await addAndName(page, 'Enter', '형제');
  // The new node stays selected: Shift+Enter puts a child under it.
  await addAndName(page, 'Shift+Enter', '자식1');
  await select(page, '형제');
  await addAndName(page, 'Tab', '자식2');

  await setMode(page, 'editor');
  // New headings get a blank line before them, as the document already does after "# 아이디어".
  expect(await sourceText(page)).toBe(
    '# 아이디어\n\n## 마인드맵\n### 노드 미리보기\n\n## 형제\n\n### 자식1\n\n### 자식2\n',
  );
});
