/**
 * Preview editing (UPDATE_NEEDS round 3): one click edits a block with the caret where
 * it was clicked, the editor keeps the preview's look, "/ " at the start of a line
 * changes its format, no outlines split the page (M206 item 7), the toolbar switches the modes, Ctrl+F finds and replaces, and
 * copying from the preview gives markdown.
 */
import { expect, test, type Page } from '@playwright/test';
import { EDITOR, openDemoFile, sourceText, setMode } from './helpers';

const DOC = '# 제목\n\n앞부분 **굵게** 뒷부분\n\n## 소제목\n\n- 하나\n- 둘\n\n> 인용\n';

/** A new untitled document with DOC, shown in Preview. */
async function openDoc(page: Page) {
  await openDemoFile(page, ['기획', 'PRD.md'], 'editor');
  await page.keyboard.press('Control+n');
  await page.locator(EDITOR).click();
  await page.keyboard.insertText(DOC);
  await setMode(page, 'preview');
  await expect(page.locator('.preview-sub')).toHaveCount(5);
}

const editor = (page: Page) => page.locator('.editing .ProseMirror');
/** Waits until the block editor has its caret in place. */
/** The editor takes the browser's caret move (Home…) a moment after the key. */
const settle = (page: Page) => page.waitForTimeout(150);

async function ready(page: Page) {
  await expect(page.locator('.editing .block-editor[data-ready]')).toHaveCount(1);
  // Right after it takes focus the editor ignores caret moves for a moment (~0.2 s).
  await page.waitForTimeout(400);
}

test('one click edits a block, with the caret where it was clicked', async ({ page }) => {
  await openDoc(page);
  // Click just before "뒷부분" and type: the text goes there.
  const word = page.locator('.preview-block p').getByText('뒷부분', { exact: false });
  const box = (await page.locator('.preview-sub', { hasText: '앞부분' }).boundingBox())!;
  const at = await word.evaluate((p) => {
    const text = [...p.childNodes].find((n) => n.textContent?.includes('뒷부분'))!;
    const r = document.createRange();
    const i = text.textContent!.indexOf('뒷부분');
    r.setStart(text, i);
    r.setEnd(text, i + 1);
    const b = r.getBoundingClientRect();
    return { x: b.left + 1, y: b.top + b.height / 2 };
  });
  expect(at.y).toBeGreaterThan(box.y);
  await page.mouse.click(at.x, at.y);
  await ready(page);
  await expect(editor(page)).toBeFocused();
  await page.keyboard.type('X');
  await page.keyboard.press('Escape');
  await expect(editor(page)).toHaveCount(0);
  await setMode(page, 'editor');
  expect(await sourceText(page)).toContain('앞부분 **굵게** X뒷부분');
});

test('dragging over text selects it instead of starting to edit', async ({ page }) => {
  await openDoc(page);
  const block = page.locator('.preview-sub', { hasText: '앞부분' });
  const box = (await block.boundingBox())!;
  await page.mouse.move(box.x + 12, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 120, box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect(editor(page)).toHaveCount(0);
  expect(await page.evaluate(() => window.getSelection()!.toString().length)).toBeGreaterThan(0);
});

test('a block keeps its look while it is edited', async ({ page }) => {
  await openDoc(page);
  const look = (sel: string) =>
    page.locator(sel).evaluate((el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return { left: Math.round(r.left), top: Math.round(r.top), size: cs.fontSize, weight: cs.fontWeight };
    });
  for (const [blockText, tag] of [
    ['소제목', 'h2'],
    ['앞부분', 'p'],
  ] as const) {
    const block = page.locator('.preview-sub', { hasText: blockText });
    const before = await look(`.preview-sub:has-text("${blockText}") ${tag}`);
    await block.click();
    await expect(editor(page)).toBeFocused();
    const after = await look(`.editing .ProseMirror ${tag}:has-text("${blockText}")`);
    expect(after).toEqual(before);
    await page.keyboard.press('Escape');
    await expect(editor(page)).toHaveCount(0);
  }
});

test('"/ " at the start of a written line changes that line\'s format', async ({ page }) => {
  await openDoc(page);
  await page.locator('.preview-sub', { hasText: '앞부분' }).click();
  await ready(page);
  await page.keyboard.press('Home');
  await settle(page);
  await page.keyboard.type('/ ');
  const menu = page.getByRole('listbox', { name: '줄 형식' });
  await expect(menu).toBeVisible();
  // ↓ to "제목 1", ↓ to "제목 2", Enter.
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(menu).toHaveCount(0);
  await expect(editor(page).locator('h2', { hasText: '앞부분' })).toHaveCount(1);
  // Esc in the menu closes only the menu; here it closes the editor.
  await page.keyboard.press('Escape');
  await setMode(page, 'editor');
  expect(await sourceText(page)).toContain('## 앞부분 **굵게** 뒷부분');

  // A list item, chosen with the mouse.
  await setMode(page, 'preview');
  await page.locator('.preview-sub', { hasText: '인용' }).click();
  await ready(page);
  await page.keyboard.press('Home');
  await settle(page);
  await page.keyboard.type('/ ');
  await page.getByRole('option', { name: '체크리스트' }).click();
  await page.keyboard.press('Escape');
  await setMode(page, 'editor');
  expect(await sourceText(page)).toMatch(/^[-*] \[ \] 인용$/m);
});

test('Esc in the line-format menu closes the menu, not the editor', async ({ page }) => {
  await openDoc(page);
  await page.locator('.preview-sub', { hasText: '앞부분' }).click();
  await ready(page);
  await page.keyboard.press('Home');
  await settle(page);
  await page.keyboard.type('/ ');
  await expect(page.getByRole('listbox', { name: '줄 형식' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('listbox', { name: '줄 형식' })).toHaveCount(0);
  await expect(editor(page)).toBeFocused();
});

test('the preview shows no outlines, reading or editing (M206 item 7)', async ({ page }) => {
  await openDoc(page);
  const frame = (sel: string) =>
    page
      .locator(sel)
      .first()
      .evaluate((el) => {
        const cs = getComputedStyle(el);
        return { border: cs.borderTopColor, shadow: cs.boxShadow };
      });
  expect(await frame('.preview-block')).toEqual({ border: 'rgba(0, 0, 0, 0)', shadow: 'none' });
  await page.locator('.preview-sub', { hasText: '앞부분' }).click();
  await ready(page);
  expect(await frame('.preview-block.editing')).toEqual({ border: 'rgba(0, 0, 0, 0)', shadow: 'none' });
});

test('the toolbar: Preview, and Plain text · MindMap under 고급 모드; no mode shortcuts', async ({ page }) => {
  await openDemoFile(page, ['기획', 'PRD.md'], 'preview');
  const bar = page.locator('.mode-switch');
  const preview = bar.getByRole('button', { name: 'Preview', exact: true });
  const advanced = bar.locator('.mode-advanced');
  await expect(bar.getByRole('button')).toHaveCount(2);
  await expect(preview).toHaveClass('active');
  await expect(advanced).toHaveText(/^고급 모드/);

  await advanced.click();
  await expect(bar.getByRole('menuitemradio')).toHaveText(['Plain text', 'MindMap']);
  await bar.getByRole('menuitemradio', { name: 'Plain text' }).click();
  await expect(page.locator('.status-mode')).toHaveText('Plain text');
  await expect(advanced).toHaveText(/^고급: Plain text/);
  // In an advanced mode the Preview button is highlighted as the way back.
  await expect(preview).toHaveClass('main-mode');
  expect(await preview.evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe('none');

  // The old shortcuts do nothing now (Ctrl+Shift+V pastes nothing either).
  await page.locator(EDITOR).click();
  const before = await sourceText(page);
  for (const key of ['Control+1', 'Control+2', 'Control+Shift+V']) await page.keyboard.press(key);
  await expect(page.locator('.status-mode')).toHaveText('Plain text');
  expect(await sourceText(page)).toBe(before);

  await preview.click();
  await expect(page.locator('.preview-scroll')).toBeVisible();
  await expect(preview).toHaveClass('active');
});

test('Ctrl+F in Preview finds the text shown and replaces it in the source', async ({ page }) => {
  await openDemoFile(page, ['기획', 'PRD.md'], 'editor');
  await page.keyboard.press('Control+n');
  await page.locator(EDITOR).click();
  await page.keyboard.insertText('# 사과 목록\n\n사과는 **사과**다. [사과](사과.md)\n\n- 풋사과\n- 배\n');
  await setMode(page, 'preview');
  await page.locator('.preview-scroll').click({ position: { x: 5, y: 5 } });

  await page.keyboard.press('Control+f');
  const find = page.locator('.preview-find');
  await expect(find.getByLabel('찾을 내용')).toBeFocused();
  await page.keyboard.type('사과');
  // Seen: the heading, 사과는, **사과**, the link text, 풋사과 (not the link's file name).
  await expect(find.locator('.preview-find-count')).toHaveText('1/5');
  const highlighted = () =>
    page.evaluate(() => {
      const h = CSS.highlights.get('find-current');
      return h ? [...h].map((r) => (r as Range).toString()) : [];
    });
  expect(await highlighted()).toEqual(['사과']);
  await page.keyboard.press('Enter');
  await expect(find.locator('.preview-find-count')).toHaveText('2/5');
  await page.keyboard.press('Shift+Enter');
  await expect(find.locator('.preview-find-count')).toHaveText('1/5');

  // Replace the current one (the heading), then the rest at once.
  await find.getByLabel('바꿀 내용').fill('배');
  await find.getByRole('button', { name: '바꾸기', exact: true }).click();
  await expect(find.locator('.preview-find-count')).toHaveText('1/4');
  await expect(page.locator('.preview-sub h1')).toHaveText('배 목록');
  await find.getByRole('button', { name: '모두 바꾸기' }).click();
  await expect(find.locator('.preview-find-count')).toHaveText('없음');
  await expect(find.locator('.preview-find-note')).toHaveText('4곳을 바꿨어요.');

  await page.keyboard.press('Escape');
  await expect(find).toHaveCount(0);
  await setMode(page, 'editor');
  expect(await sourceText(page)).toBe('# 배 목록\n\n배는 **배**다. [배](사과.md)\n\n- 풋배\n- 배\n');
  // One step undoes the whole "replace all".
  await setMode(page, 'preview');
  await page.locator('.preview-scroll').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+z');
  await setMode(page, 'editor');
  expect(await sourceText(page)).toBe('# 배 목록\n\n사과는 **사과**다. [사과](사과.md)\n\n- 풋사과\n- 배\n');
});

test('copying from the preview gives markdown', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openDoc(page);
  const copy = async () => {
    await page.keyboard.press('Control+c');
    return page.evaluate(() => navigator.clipboard.readText());
  };
  const select = (fromText: string, toText: string) =>
    page.evaluate(
      ([a, b]) => {
        const find = (t: string) => {
          const w = document.createTreeWalker(document.querySelector('.preview-scroll')!, NodeFilter.SHOW_TEXT);
          let n: Node | null;
          while ((n = w.nextNode())) if (n.textContent!.includes(t)) return { n, i: n.textContent!.indexOf(t) };
          throw new Error(t);
        };
        const s = find(a);
        const e = find(b);
        const r = document.createRange();
        r.setStart(s.n, s.i);
        r.setEnd(e.n, e.i + b.length);
        window.getSelection()!.removeAllRanges();
        window.getSelection()!.addRange(r);
      },
      [fromText, toText],
    );

  // Several blocks: their source exactly.
  await select('제목', '소제목');
  expect(await copy()).toBe('# 제목\n\n앞부분 **굵게** 뒷부분\n\n## 소제목');
  // A whole block.
  await select('하나', '둘');
  expect(await copy()).toBe('- 하나\n- 둘');
  // Part of a block: that part as markdown.
  await select('굵게', '뒷부');
  expect(await copy()).toBe('**굵게** 뒷부');
});

test('Ctrl+B makes text bold while editing in the preview; Ctrl+E toggles the explorer', async ({ page }) => {
  await openDoc(page);
  const workspace = page.locator('.workspace');
  await expect(workspace).not.toHaveClass(/explorer-hidden/);

  // In the block editor: bold, and the explorer stays.
  await page.locator('.preview-sub').getByText('뒷부분', { exact: false }).click();
  await ready(page);
  await page.keyboard.press('End');
  await settle(page);
  for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Control+b');
  await expect(editor(page).locator('strong', { hasText: '뒷부분' })).toHaveCount(1);
  await expect(workspace).not.toHaveClass(/explorer-hidden/);
  await page.keyboard.press('Escape');
  await setMode(page, 'editor');
  expect(await sourceText(page)).toContain('**뒷부분**');

  // Ctrl+B no longer touches the explorer; Ctrl+E does.
  await page.keyboard.press('Control+b');
  await expect(workspace).not.toHaveClass(/explorer-hidden/);
  await page.keyboard.press('Control+e');
  await expect(workspace).toHaveClass(/explorer-hidden/);
  await page.keyboard.press('Control+e');
  await expect(workspace).not.toHaveClass(/explorer-hidden/);
  // In the source editor Ctrl+B is bold too.
  await page.locator(EDITOR).click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\n끝말');
  for (let i = 0; i < 2; i++) await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Control+b');
  expect(await sourceText(page)).toContain('\n**끝말**');
  await expect(workspace).not.toHaveClass(/explorer-hidden/);
});
