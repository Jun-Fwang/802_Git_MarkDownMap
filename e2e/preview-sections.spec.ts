/**
 * Preview editing as one piece (PRD P-15, M206 items 1 and 7): a click anywhere edits the
 * whole document, as if it were not split into blocks, so headings, lists and paragraphs
 * can be selected, copied, deleted and pasted together across headings.
 */
import { expect, test, type Page } from '@playwright/test';
import { EDITOR, openDemoFile, sourceText, setMode } from './helpers';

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
  await setMode(page, 'preview');
}

async function source(page: Page) {
  await setMode(page, 'editor');
  const text = await sourceText(page);
  await setMode(page, 'preview');
  return text;
}

const editor = (page: Page) => page.locator('.preview-scroll .editing .ProseMirror');

/** Clicks a piece of text and waits until the editor has its caret there. */
async function editAt(page: Page, text: string) {
  await page.locator('.preview-scroll .preview-sub').getByText(text, { exact: true }).click();
  await expect(page.locator('.preview-scroll .editing .block-editor[data-ready]')).toHaveCount(1);
  await page.waitForTimeout(300);
}

test('the preview is one piece, not boxes per heading', async ({ page }) => {
  await openDoc(page);
  const block = page.locator('.preview-scroll .preview-block');
  await expect(block).toHaveCount(1);
  await expect(block.locator('h1')).toHaveText('프로젝트');
  await expect(block.locator('h2')).toHaveText(['기능', '일정']);
  await expect(block.locator('li')).toHaveText(['편집', '저장']);
});

test('a click edits the whole document; headings, text and lists are selected and deleted together', async ({
  page,
}) => {
  await openDoc(page);
  await editAt(page, '기능 설명');
  // The whole document is in one editor.
  await expect(editor(page).locator('h1')).toHaveText('프로젝트');
  await expect(editor(page).locator('h2')).toHaveText(['기능', '일정']);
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
  // A line at a time, to the end of each, until "편집" is selected (keys are not counted:
  // the editor may miss one right after the caret moved).
  await expect
    .poll(async () => {
      await page.keyboard.press('Shift+ArrowDown');
      await page.keyboard.press('Shift+End');
      return page.evaluate(() => window.getSelection()!.toString());
    })
    .toContain('편집');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Escape');
  await expect(editor(page)).toHaveCount(0);
  const text = await source(page);
  expect(text).not.toContain('기능 설명');
  expect(text).not.toContain('### 에디터');
  expect(text).not.toContain('편집');
  expect(text).toMatch(/## 기능\n\n[\s\S]*\* 저장\n\n## 일정/);
});

test('a selection can run across top-level headings', async ({ page }) => {
  await openDoc(page);
  await editAt(page, '소개 문단');
  // From "소개 문단" down through "## 기능" and "기능 설명": all deleted in one go.
  await expect
    .poll(async () => {
      await page.keyboard.press('Home');
      return page.evaluate(() => window.getSelection()!.anchorOffset);
    })
    .toBe(0);
  // Extend a line at a time to the end of that line until "기능 설명" is selected (the
  // editor may miss a key right after the caret moved, so lines are not counted).
  await expect
    .poll(async () => {
      await page.keyboard.press('Shift+ArrowDown');
      await page.keyboard.press('Shift+End');
      return page.evaluate(() => window.getSelection()!.toString());
    })
    .toContain('기능 설명');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Escape');
  await expect(editor(page)).toHaveCount(0);
  const text = await source(page);
  expect(text).not.toContain('소개 문단');
  expect(text).not.toContain('## 기능');
  expect(text).not.toContain('기능 설명');
  // Everything after it is as written.
  expect(text).toContain('### 에디터\n\n* 편집\n* 저장\n\n## 일정\n\n1주차');
});

test('a long document is edited in large parts split at its top-level headings', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  let md = '# 긴 문서\n';
  for (let i = 0; md.length < 40_000; i++) md += `\n## 섹션 ${i}\n\n섹션 ${i}의 본문 ${'내용 '.repeat(100)}\n`;
  await openDoc(page, md);
  const parts = page.locator('.preview-scroll .preview-block');
  await expect.poll(() => parts.count()).toBeGreaterThan(1);
  await expect.poll(() => parts.count()).toBeLessThan(5);
  // A click edits only the part it is in, which still holds several headings.
  await page.locator('.preview-scroll .preview-sub p', { hasText: '섹션 0의 본문' }).click();
  await expect(page.locator('.preview-scroll .editing .block-editor[data-ready]')).toHaveCount(1);
  await page.waitForTimeout(300);
  await expect.poll(() => editor(page).locator('h2').count()).toBeGreaterThan(1);
  await page.keyboard.press('End');
  await page.waitForTimeout(100);
  await page.keyboard.type(' 끝');
  await page.keyboard.press('Escape');
  await expect(editor(page)).toHaveCount(0);
  // Only the clicked paragraph changed; everything else, in this part and the others, is as written.
  const before = md.split('\n');
  // The editor draws only the lines on screen: copy the whole text instead of reading lines.
  await setMode(page, 'editor');
  await page.locator(EDITOR).click();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+c');
  const after = (await page.evaluate(() => navigator.clipboard.readText())).split('\n');
  expect(after).toHaveLength(before.length);
  // (Spaces at the very end of an edited part are trimmed; they do not show in markdown.)
  const changed = after.flatMap((line, n) => (line.trimEnd() === before[n].trimEnd() ? [] : [n]));
  expect(changed).toEqual([before.findIndex((l) => l.startsWith('섹션 0의 본문'))]);
  expect(after[changed[0]]).toContain(' 끝');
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
  // Still one piece.
  await expect(page.locator('.preview-scroll .preview-block')).toHaveCount(1);
});

test('a pasted top-level heading does not split the preview', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openDoc(page);
  await editAt(page, '1주차');
  await page.keyboard.press('End');
  await page.waitForTimeout(100);
  await page.keyboard.press('Enter');
  await page.evaluate(() => navigator.clipboard.writeText('## 회고\n\n잘한 점'));
  await page.keyboard.press('Control+v');
  await page.keyboard.press('Escape');
  await expect(page.locator('.preview-scroll .preview-block')).toHaveCount(1);
  await expect(page.locator('.preview-scroll h2')).toHaveText(['기능', '일정', '회고']);
  expect(await source(page)).toContain('1주차\n\n## 회고\n\n잘한 점');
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

test('numbered lists look the same while edited: gaps of a loose list, number positions (M206 42번)', async ({
  page,
}) => {
  await openDoc(
    page,
    [
      '# 목록',
      '',
      '앞 문단',
      '',
      '- 점 하나',
      '- 점 둘',
      '',
      '끼인 문단',
      '',
      '1. 상위 항목',
      '   1. 하위 항목 하나',
      '   2. 하위 항목 둘',
      '2. 상위 항목 둘',
      '',
      '3. 셋',
      '',
      '10. 열',
      '',
      '끝 문단',
      '',
    ].join('\n'),
  );
  // Each line's text, where it starts, and where its number starts (the preview's marker
  // "N. " ends at the text; the editor draws its own label).
  const layout = (root: string) =>
    page.evaluate((sel) => {
      const scroller = document.querySelector('.preview-scroll')!;
      const ctx = document.createElement('canvas').getContext('2d')!;
      const out: string[] = [];
      const walker = document.createTreeWalker(document.querySelector(sel)!, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const parent = n.parentElement!;
        if (!n.textContent!.trim() || parent.closest('button, .label-wrapper, .preview-fold-tools')) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        const box = range.getClientRects()[0];
        const li = parent.closest('li');
        let num = '';
        const label = li?.querySelector(':scope > .label-wrapper .label.ordered');
        if (label) {
          const r = document.createRange();
          r.selectNodeContents(label);
          num = ` #${Math.round(r.getClientRects()[0].left)}`;
        } else if (li?.parentElement?.tagName === 'OL') {
          const style = getComputedStyle(li);
          ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
          const index =
            Number(li.parentElement.getAttribute('start') ?? 1) + [...li.parentElement.children].indexOf(li);
          num = ` #${Math.round(box.left - ctx.measureText(`${index}. `).width)}`;
        }
        out.push(`${n.textContent!.trim()} ${Math.round(box.top + scroller.scrollTop)},${Math.round(box.left)}${num}`);
      }
      return out;
    }, root);

  const shown = await layout('.preview-scroll .markdown-body');
  expect(shown).toHaveLength(12);
  await editAt(page, '앞 문단');
  const edited = await layout('.preview-scroll .editing .ProseMirror');
  expect(edited).toEqual(shown);
});
