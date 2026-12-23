/**
 * PRD §6 performance targets, measured in the real UI:
 * typing ≤ 16 ms per keystroke (also on large files), a 1,000-node mind map.
 * Prints the numbers; assertions use the PRD limits.
 */
import { expect, test, type Page } from '@playwright/test';
import { EDITOR, setMode } from './helpers';

function bigDoc(targetChars: number) {
  let out = '# 큰 문서\n';
  let i = 0;
  while (out.length < targetChars) {
    out += `\n## 섹션 ${i}\n\n섹션 ${i}의 본문입니다. ${'마크다운 내용 '.repeat(40)}\n\n- 항목 ${i}-a\n- 항목 ${i}-b\n  - 하위 ${i}\n`;
    i++;
  }
  return out;
}

/** Replaces the editor content by pasting (one transaction, like Ctrl+V) and returns how long that took. */
async function loadText(page: Page, text: string) {
  return page.evaluate(async (t) => {
    const cm = document.querySelector<HTMLElement>('.cm-content')!;
    cm.focus();
    cm.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true, cancelable: true }));
    const data = new DataTransfer();
    data.setData('text/plain', t);
    const start = performance.now();
    cm.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    return performance.now() - start;
  }, text);
}

/**
 * Time per keystroke: the editor update plus the React render it schedules
 * (React runs on a MessageChannel task, so two such ticks include it).
 */
async function keystrokeTimes(page: Page, count = 30) {
  return page.evaluate(async (n) => {
    const tick = () =>
      new Promise<void>((r) => {
        const ch = new MessageChannel();
        ch.port1.onmessage = () => r();
        ch.port2.postMessage(0);
      });
    const cm = document.querySelector<HTMLElement>('.cm-content')!;
    cm.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', ctrlKey: true, bubbles: true, cancelable: true }));
    await tick();
    const times: number[] = [];
    for (let i = 0; i < n; i++) {
      const start = performance.now();
      document.execCommand('insertText', false, 'a');
      await tick();
      await tick();
      times.push(performance.now() - start);
    }
    times.sort((a, b) => a - b);
    return { median: times[Math.floor(n / 2)], p90: times[Math.floor(n * 0.9)] };
  }, count);
}

test('typing stays within 16 ms; a 1,000-node mind map opens and edits', async ({ page }) => {
  test.setTimeout(300_000);
  await page.addInitScript(() => localStorage.setItem('markdownmap.mode', 'editor'));
  await page.goto('/');
  // The window starts with a blank tab (PRD C-15).
  await expect(page.locator(EDITOR)).toBeVisible();
  const report = (k: string, v: string) => console.log(`PERF ${k}: ${v}`);

  for (const [label, size] of [
    ['100K', 100_000],
    ['1M', 1_000_000],
  ] as const) {
    const load = await loadText(page, bigDoc(size));
    // Steady-state typing: let the editor finish its first full syntax parse (done in
    // background slices, ~1 s per 100K characters) before measuring keystrokes.
    await page.waitForTimeout(size / 100);
    const keys = await keystrokeTimes(page);
    report(`${label} chars: paste`, `${load.toFixed(0)} ms`);
    report(`${label} chars: keystroke median / p90`, `${keys.median.toFixed(1)} / ${keys.p90.toFixed(1)} ms`);
    expect(keys.median, `keystroke median at ${label}`).toBeLessThan(16);
  }

  // Mind maps: a typical document (~200 nodes) and a very large one (~1,000 nodes).
  for (const [label, size, minNodes] of [
    ['~200 nodes', 20_000, 200],
    ['~1,000 nodes', 100_000, 1000],
  ] as const) {
    await setMode(page, 'editor');
    await loadText(page, bigDoc(size));
    const t0 = Date.now();
    await setMode(page, 'mindmap');
    await expect.poll(() => page.locator('.smm-node').count(), { timeout: 60_000 }).toBeGreaterThan(minNodes);
    report(`MindMap ${label}: first render`, `${Date.now() - t0} ms`);

    // One edit (Tab on the root) end to end: treeOps → editor → re-parse → redraw → rename box.
    // The map opened centered on where the editor was (the end, PRD C-3); fit to see the root.
    await page.getByTitle('전체 보기').click();
    await page.locator('foreignObject .mm-node.root').click();
    const t1 = Date.now();
    await page.keyboard.press('Tab');
    await expect(page.locator('.mindmap-rename')).toBeVisible({ timeout: 60_000 });
    report(`MindMap ${label}: Tab → new node ready`, `${Date.now() - t1} ms`);
    await page.keyboard.press('Escape');
  }

  // Preview: open, then a click opens the whole document in one editor (M206 item 7).
  for (const [label, size] of [
    ['10K', 10_000],
    ['30K', 30_000],
    ['100K', 100_000],
  ] as const) {
    await setMode(page, 'editor');
    await loadText(page, bigDoc(size));
    await setMode(page, 'preview');
    const t2 = Date.now();
    await expect(page.locator('.preview-sub').nth(Math.floor(size / 1000))).toBeAttached({ timeout: 60_000 });
    report(`Preview ${label} chars: open`, `${Date.now() - t2} ms`);

    const t3 = Date.now();
    await page.locator('.preview-sub').first().click();
    await expect(page.locator('.editing .block-editor[data-ready]')).toHaveCount(1, { timeout: 60_000 });
    report(`Preview ${label} chars: click → editor ready`, `${Date.now() - t3} ms`);
    // Each key: from input until the next frame is painted.
    const keys = await page.evaluate(async () => {
      const times: number[] = [];
      for (let i = 0; i < 20; i++) {
        const t = performance.now();
        document.execCommand('insertText', false, 'x');
        await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
        times.push(performance.now() - t);
      }
      times.sort((x, y) => x - y);
      return { median: times[10], p90: times[18] };
    });
    report(`Preview ${label} chars: keystroke median / p90`, `${keys.median.toFixed(1)} / ${keys.p90.toFixed(1)} ms`);
    const t4 = Date.now();
    await page.keyboard.press('Escape');
    await expect(page.locator('.editing')).toHaveCount(0, { timeout: 60_000 });
    report(`Preview ${label} chars: Esc → saved and closed`, `${Date.now() - t4} ms`);
  }
});
