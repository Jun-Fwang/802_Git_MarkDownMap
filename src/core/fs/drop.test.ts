import { describe, expect, it } from 'vitest';
import { classifyDropped } from './drop';
import { createMemoryFs, demoTree } from './memoryFs';

const fs = createMemoryFs('demo', demoTree);

describe('classifyDropped', () => {
  it('opens a dropped folder as the workspace and a dropped markdown file in the editor', async () => {
    expect(await classifyDropped(['/demo/기획', '/demo/아이디어.md'], fs, 0)).toEqual({
      folder: '/demo/기획',
      file: '/demo/아이디어.md',
      skipped: [],
    });
  });

  it('takes the first folder and the first markdown file when several are dropped', async () => {
    const r = await classifyDropped(['/demo/2장.md', '/demo/기획', '/demo/10장.md', '/demo/기획/회의록'], fs, 0);
    expect(r.folder).toBe('/demo/기획');
    expect(r.file).toBe('/demo/2장.md');
  });

  it('skips other file types and paths that cannot be read', async () => {
    expect(await classifyDropped(['/demo/image.png', '/demo/없음.md'], fs, 0)).toEqual({
      folder: null,
      file: null,
      skipped: ['/demo/image.png', '/demo/없음.md'],
    });
  });

  it('retries once when the path is not readable yet', async () => {
    let calls = 0;
    const flaky = {
      ...fs,
      isDirectory: async (p: string) => (++calls === 1 ? Promise.reject(new Error('not yet')) : fs.isDirectory(p)),
    };
    expect((await classifyDropped(['/demo/아이디어.md'], flaky, 0)).file).toBe('/demo/아이디어.md');
    expect(calls).toBe(2);
  });
});
