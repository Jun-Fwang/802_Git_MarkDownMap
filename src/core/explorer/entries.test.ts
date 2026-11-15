import { describe, expect, it } from 'vitest';
import { createMemoryFs, demoTree } from '../fs/memoryFs';
import { baseName, joinPath, parentPath } from '../fs/paths';
import { isMarkdownFile, normalizeNewFileName, sortEntries } from './entries';

describe('sortEntries', () => {
  it('puts folders first, sorts names naturally, and hides .git', async () => {
    const fs = createMemoryFs('demo', demoTree);
    const names = sortEntries(await fs.readDir('/demo')).map((e) => e.name);
    // Korean collation: digits, then Hangul, then Latin.
    expect(names).toEqual(['기획', '2장.md', '10장.md', '아이디어.md', 'image.png', 'notes.txt', 'README.md']);
  });
});

describe('isMarkdownFile', () => {
  it('accepts .md and .markdown in any case', () => {
    expect(isMarkdownFile('a.md')).toBe(true);
    expect(isMarkdownFile('A.MD')).toBe(true);
    expect(isMarkdownFile('b.markdown')).toBe(true);
    expect(isMarkdownFile('c.txt')).toBe(false);
    expect(isMarkdownFile('md')).toBe(false);
  });
});

describe('paths', () => {
  it('joins with the folder separator style', () => {
    expect(joinPath('D:\\notes', 'a.md')).toBe('D:\\notes\\a.md');
    expect(joinPath('D:\\', 'a.md')).toBe('D:\\a.md');
    expect(joinPath('/demo', 'a.md')).toBe('/demo/a.md');
  });
  it('returns the last segment', () => {
    expect(baseName('D:\\GITHUB_D\\notes\\')).toBe('notes');
    expect(baseName('/demo/기획/PRD.md')).toBe('PRD.md');
    expect(baseName('D:\\')).toBe('D:');
  });
});

describe('memoryFs', () => {
  it('reads nested folders and files', async () => {
    const fs = createMemoryFs('demo', demoTree);
    const sub = await fs.readDir('/demo/기획/회의록');
    expect(sub.map((e) => e.path)).toContain('/demo/기획/회의록/2026-11-08.md');
    expect(await fs.readTextFile('/demo/기획/회의록/2026-11-08.md')).toContain('Phase 0 완료');
    await expect(fs.readTextFile('/demo/기획')).rejects.toThrow();
  });

  it('writes files back', async () => {
    const fs = createMemoryFs('demo', structuredClone(demoTree));
    await fs.writeTextFile('/demo/기획/PRD.md', '# 바뀜\n');
    expect(await fs.readTextFile('/demo/기획/PRD.md')).toBe('# 바뀜\n');
    await expect(fs.writeTextFile('/demo/없음/a.md', 'x')).rejects.toThrow();
  });
});

describe('normalizeNewFileName', () => {
  it('trims and adds .md when the name has no markdown extension', () => {
    expect(normalizeNewFileName('  회의록 ')).toEqual({ name: '회의록.md' });
    expect(normalizeNewFileName('notes.markdown')).toEqual({ name: 'notes.markdown' });
    expect(normalizeNewFileName('A.MD')).toEqual({ name: 'A.MD' });
    expect(normalizeNewFileName('v1.2')).toEqual({ name: 'v1.2.md' });
    expect(normalizeNewFileName('끝에 점...')).toEqual({ name: '끝에 점.md' });
  });

  it('rejects empty names and characters Windows does not allow', () => {
    for (const bad of ['', '   ', '.', '..', 'a/b', 'a\\b', 'a:b', 'a*b', 'a?b', 'a"b', 'a<b', 'a>b', 'a|b', 'a\tb']) {
      expect(normalizeNewFileName(bad)).toHaveProperty('error');
    }
  });
});

describe('memory fs exists', () => {
  it('finds files and folders, not missing paths', async () => {
    const fs = createMemoryFs('demo', demoTree);
    expect(await fs.exists('/demo/README.md')).toBe(true);
    expect(await fs.exists('/demo/기획')).toBe(true);
    expect(await fs.exists('/demo/없음.md')).toBe(false);
  });
});

describe('parentPath', () => {
  it('goes one folder up, stopping at the top', () => {
    expect(parentPath(String.raw`C:\notes\기획`)).toBe(String.raw`C:\notes`);
    expect(parentPath(String.raw`C:\notes\ `.trim())).toBe(String.raw`C:\ `.trim());
    expect(parentPath(String.raw`C:\ `.trim())).toBeNull();
    expect(parentPath(String.raw`\\server\share\a`)).toBe(String.raw`\\server\share`);
    expect(parentPath(String.raw`\\server\share`)).toBeNull();
    expect(parentPath('/demo/기획')).toBe('/demo');
    expect(parentPath('/demo')).toBe('/');
    expect(parentPath('/')).toBeNull();
  });
});
