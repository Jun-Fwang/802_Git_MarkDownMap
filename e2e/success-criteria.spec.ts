/**
 * PRD §8 — the five v1 success criteria, run against the real UI.
 */
import { expect, test } from '@playwright/test';
import { EDITOR, node, openDemoFile, sourceText, waitForNode } from './helpers';

test('1. editing across the three modes loses nothing', async ({ page }) => {
  await openDemoFile(page, ['아이디어.md']);

  // Editor: type a new section at the end.
  await page.locator(EDITOR).click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\n## 추가 섹션\n본문 한 줄');

  // Preview: edit one block in place.
  await page.keyboard.press('Control+2');
  await page.locator('.preview-block', { hasText: '노드 미리보기' }).click();
  await expect(page.locator('.preview-block.editing .ProseMirror')).toBeFocused();
  await page.keyboard.press('End');
  await page.keyboard.type(' 수정');
  await page.keyboard.press('Escape');

  // MindMap: add a child with Tab and name it.
  await page.keyboard.press('Control+3');
  await waitForNode(page, '추가 섹션');
  await node(page, '추가 섹션').click();
  await page.keyboard.press('Tab');
  const rename = page.locator('.mindmap-rename');
  await expect(rename).toBeFocused();
  await rename.fill('새 하위');
  await rename.press('Enter');
  await waitForNode(page, '새 하위');

  await page.keyboard.press('Control+1');
  const text = await sourceText(page);
  expect(text).toContain('### 노드 미리보기 수정');
  expect(text).toContain('## 추가 섹션');
  expect(text).toContain('본문 한 줄');
  expect(text).toContain('### 새 하위');
  expect(text.indexOf('### 새 하위')).toBeGreaterThan(text.indexOf('## 추가 섹션'));
});

test('2. dragging a node in the mind map moves the section in the markdown', async ({ page }) => {
  await openDemoFile(page, ['기획', 'PRD.md'], 'mindmap');
  await waitForNode(page, '세 가지 모드');
  const from = await node(page, '세 가지 모드').boundingBox();
  const to = await node(page, 'PRD').boundingBox();
  await page.mouse.move(from!.x + 10, from!.y + from!.height / 2);
  await page.mouse.down();
  await page.mouse.move(to!.x + to!.width / 2, to!.y + to!.height / 2, { steps: 25 });
  await page.mouse.up();
  // Dropped onto the root: the list item becomes a "##" section at the end (PRD D-5).
  await expect.poll(() => page.evaluate(() => document.title)).toContain('*');
  await page.keyboard.press('Control+1');
  expect(await sourceText(page)).toBe('# PRD\n\n## 목표\n- 메모장처럼 가벼운 편집기\n\n## 세 가지 모드\n');
  // One undo puts it back.
  await page.keyboard.press('Control+3');
  await waitForNode(page, '세 가지 모드');
  await page.locator('.mindmap-canvas').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+1');
  expect(await sourceText(page)).toBe('# PRD\n\n## 목표\n- 메모장처럼 가벼운 편집기\n- 세 가지 모드\n');
});

test("3. the '/' menu in Preview changes the block type", async ({ page }) => {
  await openDemoFile(page, ['기획', 'PRD.md'], 'preview');
  await page.getByRole('button', { name: '+ 끝에 블록 추가' }).click();
  await expect(page.locator('.preview-block.editing .ProseMirror')).toBeFocused();
  await page.keyboard.type('/');
  const menu = page.locator('.milkdown-slash-menu');
  await expect(menu).toBeVisible();
  await menu.getByText('제목 2', { exact: true }).click();
  await page.keyboard.type('슬래시로 만든 제목');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+1');
  expect(await sourceText(page)).toContain('## 슬래시로 만든 제목');
});

test('4. the node preview button shows the subtree rendered as markdown', async ({ page }) => {
  await openDemoFile(page, ['기획', 'PRD.md'], 'mindmap');
  await waitForNode(page, '목표');
  await node(page, '목표').getByRole('button', { name: '하위 내용 미리보기' }).click();
  const card = page.locator('.mindmap-card');
  await expect(card.locator('h2')).toHaveText('목표');
  await expect(card.locator('li')).toHaveText(['메모장처럼 가벼운 편집기', '세 가지 모드']);
});

test('5. saved files are plain markdown and untouched blocks stay byte-for-byte', async ({ page }) => {
  await openDemoFile(page, ['기획', 'PRD.md'], 'preview');
  const original = '# PRD\n\n## 목표\n- 메모장처럼 가벼운 편집기\n- 세 가지 모드\n';

  // Opening a block and closing it without changes must not touch the file (PRD P-9).
  await page.locator('.preview-block', { hasText: '메모장처럼' }).click();
  await expect(page.locator('.preview-block.editing .ProseMirror')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('.topbar-title')).not.toContainText('●');

  // Edit, save, switch files and come back: the saved text is exactly the markdown.
  await page.keyboard.press('Control+1');
  await page.locator(EDITOR).click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('- 저장 확인');
  await page.keyboard.press('Control+s');
  await expect(page.locator('.statusbar')).toContainText('저장됨');
  await page.locator('.explorer-row', { hasText: /^README\.md$/ }).click();
  await page.locator('.explorer-row', { hasText: /^PRD\.md$/ }).click();
  expect(await sourceText(page)).toBe(original + '- 저장 확인');
});

test('closing a tab with unsaved changes asks first', async ({ page }) => {
  await openDemoFile(page, ['아이디어.md']);
  await page.locator(EDITOR).click();
  await page.keyboard.type('x');
  // Another file opens in its own tab: nothing to ask, the change stays in its tab.
  await page.locator('.explorer-row', { hasText: /^README\.md$/ }).click();
  await expect(page.locator('.topbar-title')).toContainText('README.md');
  const asked: string[] = [];
  page.on('dialog', (d) => {
    asked.push(d.message());
    void (asked.length === 1 ? d.dismiss() : d.accept());
  });
  const tab = page.getByRole('tab', { name: /아이디어\.md/ });
  await tab.getByRole('button', { name: '아이디어.md 닫기' }).click();
  await expect(tab).toHaveCount(1); // cancelled
  await tab.getByRole('button', { name: '아이디어.md 닫기' }).click();
  await expect(tab).toHaveCount(0);
  expect(asked).toHaveLength(2);
});
