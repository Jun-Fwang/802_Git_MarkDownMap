import { expect, type Page } from '@playwright/test';

/** Opens the demo folder and a file in it, in the given mode. */
export async function openDemoFile(page: Page, path: string[], mode: 'editor' | 'preview' | 'mindmap' = 'editor') {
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
  await expect(page.locator('.topbar-title')).toContainText(path[path.length - 1]);
}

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
