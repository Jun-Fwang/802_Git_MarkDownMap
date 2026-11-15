/**
 * Heading sections (PRD P-15, M206 item 1): the preview is edited a section at a time —
 * a top-level heading and everything under it, sub-headings included — so headings,
 * lists and paragraphs can be selected, copied, deleted and pasted together.
 */
import { expect, test, type Page } from '@playwright/test';
import { EDITOR, openDemoFile, sourceText } from './helpers';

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
  '* 편집',
  '* 저장',
  '',
  '## 일정',
  '',
  '1주차',
  '',
].join('\n');

async function openDoc(page: Page, text = DOC) {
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

const section = (page: Page, text: string) => page.locator('.preview-scroll .preview-block', { hasText: text });
const editor = (page: Page) => page.locator('.preview-scroll .editing .ProseMirror');

/** Clicks a piece of text and waits until the section editor has its caret there. */
async function editAt(page: Page, text: string) {
  await page.locator('.preview-scroll .preview-sub').getByText(text, { exact: true }).click();
  await expect(page.locator('.preview-scroll .editing .block-editor[data-ready]')).toHaveCount(1);
  await page.waitForTimeout(300);
}

test('the preview is boxed by top-level heading sections, sub-headings included', async ({ page }) => {
  await openDoc(page);
  await expect(page.locator('.preview-scroll .preview-block')).toHaveCount(3);
  const features = section(page, '기능 설명');
  await expect(features.locator('h2')).toHaveText('기능');
  await expect(features.locator('h3')).toHaveText('에디터');
  await expect(features.locator('li')).toHaveText(['편집', '저장']);
  await expect(section(page, '1주차').locator('h2')).toHaveText('일정');
});

test('a click edits the whole section; headings, text and lists are selected and deleted together', async ({
  page,
}) => {
  await openDoc(page);
  await editAt(page, '기능 설명');
  // The whole section is in one editor.
  await expect(editor(page).locator('h2')).toHaveText('기능');
  await expect(editor(page).locator('h3')).toHaveText('에디터');
  await expect(editor(page).locator('li')).toHaveCount(2);

  // Select from the start of "기능 설명" to the end of "편집" and delete it.
  // (Home until the caret is at the line start: right after opening, the editor may still miss a key.)
  const caretAt = () =>
    page.evaluate(() => {
      const s = window.getSelection()!;
      return `${s.anchorNode?.textContent}@${s.anchorOffset}`;
    });
  await expect
    .poll(async () => {
      await page.keyboard.press('Home');
      return caretAt();
    })
    .toBe('기능 설명@0');
  for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Shift+End');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Escape');
  await expect(editor(page)).toHaveCount(0);
  const text = await source(page);
  expect(text).toContain('## 기능\n\n* 저장');
  expect(text).not.toContain('기능 설명');
  expect(text).not.toContain('### 에디터');
});

test('pasted markdown keeps its headings and lists; untouched blocks keep their text', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openDoc(page);
  await editAt(page, '기능 설명');
  await page.keyboard.press('End');
  await page.waitForTimeout(100);
  await page.keyboard.press('Enter');
  await page.evaluate(() => navigator.clipboard.writeText('### 붙인 제목\n\n- 가\n- 나\n\n붙인 문단'));
  await page.keyboard.press('Control+v');
  await expect(editor(page).locator('h3', { hasText: '붙인 제목' })).toHaveCount(1);
  await expect(editor(page).locator('li', { hasText: '가' })).toHaveCount(1);
  await page.keyboard.press('Escape');

  const text = await source(page);
  // New lists use the document's own bullet.
  expect(text).toContain('기능 설명\n\n### 붙인 제목\n\n* 가\n* 나\n\n붙인 문단\n\n### 에디터');
  // The list nobody touched keeps its `*` bullets.
  expect(text).toContain('* 편집\n* 저장');
  // The new sub-heading belongs to the same section.
  await expect(section(page, '붙인 제목').locator('h2')).toHaveText('기능');
});

test('a pasted top-level heading starts a new section', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openDoc(page);
  await editAt(page, '1주차');
  await page.keyboard.press('End');
  await page.waitForTimeout(100);
  await page.keyboard.press('Enter');
  await page.evaluate(() => navigator.clipboard.writeText('## 회고\n\n잘한 점'));
  await page.keyboard.press('Control+v');
  await page.keyboard.press('Escape');
  await expect(page.locator('.preview-scroll .preview-block')).toHaveCount(4);
  await expect(section(page, '잘한 점').locator('h2')).toHaveText('회고');
});

test('copying across headings and lists inside the editor gives markdown', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openDoc(page);
  await editAt(page, '기능 설명');
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+c');
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('## 기능');
  expect(copied).toContain('### 에디터');
  expect(copied).toMatch(/[-*] 편집/);
});

test('editing text next to a callout keeps the callout and other blocks as written', async ({ page }) => {
  const md = '# 문서\n\n## 메모\n\n> [!note|yellow]\n> 콜아웃 안\n\n* 하나\n* 둘\n\n고칠 문단\n';
  await openDoc(page, md);
  await editAt(page, '고칠 문단');
  await page.keyboard.press('End');
  await page.waitForTimeout(100);
  await page.keyboard.type(' 고침');
  await page.keyboard.press('Escape');
  expect(await source(page)).toBe(md.replace('고칠 문단', '고칠 문단 고침'));
  await expect(page.locator('.preview-scroll .callout')).toHaveAttribute('data-color', 'yellow');
});
