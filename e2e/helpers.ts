import { expect, type Page } from '@playwright/test';

/** Shows the folder explorer at start (it is hidden by default, PRD C-15). */
export async function showExplorerAtStart(page: Page) {
  await page.addInitScript(() => {
    try {
      localStorage.setItem('markdownmap.explorerShown', 'true');
    } catch {
      // ignore
    }
  });
}

/** Opens the demo folder and a file in it, in the given mode (with the explorer shown). */
export async function openDemoFile(page: Page, path: string[], mode: 'editor' | 'preview' | 'mindmap' = 'editor') {
  await showExplorerAtStart(page);
  await page.addInitScript((m) => {
    try {
      localStorage.setItem('markdownmap.mode', m);
    } catch {
      // ignore
    }
  }, mode);
  await page.goto('/');
  await page.locator('.explorer-empty').getByRole('button', { name: '폴더 열기' }).click();
  for (const name of path) await page.locator('.explorer-row', { hasText: new RegExp(`^${name}$`) }).click();
  await expect(activeTab(page)).toContainText(path[path.length - 1]);
}

/** The tab shown on the side being worked in. */
export const activeTab = (page: Page) => page.locator('.pane.focused [role="tab"][aria-selected="true"]');

/** The active tab's source editor (each open tab has its own editor). */
export const EDITOR = '.editor-host[data-active] .cm-content';

/** The active document's text as its Editor holds it (the single source of truth). */
export async function sourceText(page: Page): Promise<string> {
  return page.evaluate(() =>
    [...document.querySelectorAll('.editor-host[data-active] .cm-line')].map((l) => l.textContent).join('\n'),
  );
}

export const node = (page: Page, title: string) =>
  page.locator('foreignObject .mm-node', { has: page.locator(`span:text-is("${title}")`) });

/** Waits until the mind map shows a node with this title. */
export async function waitForNode(page: Page, title: string) {
  await expect(node(page, title).first()).toBeVisible();
}

/** Switches the focused side's mode with the toolbar: Preview, or an advanced mode from its drop-down. */
export async function setMode(page: Page, mode: 'editor' | 'preview' | 'mindmap') {
  const bar = page.locator('.mode-switch');
  if (mode === 'preview') {
    await bar.getByRole('button', { name: 'Preview', exact: true }).click();
  } else {
    await bar.locator('.mode-advanced').click();
    await bar.getByRole('menuitemradio', { name: mode === 'editor' ? 'Plain text' : 'MindMap' }).click();
  }
  await expect(page.locator('.status-mode')).toHaveText(
    mode === 'preview' ? 'Preview' : mode === 'editor' ? 'Plain text' : 'MindMap',
  );
}

/** Ctrl+N: a new blank tab (it opens in Preview, M206 45번), turned to Plain text to type its source. */
export async function newPlainTextTab(page: Page) {
  await page.keyboard.press('Control+n');
  await expect(page.locator('.status-mode')).toHaveText('Preview');
  await setMode(page, 'editor');
  await page.locator(EDITOR).click();
}
