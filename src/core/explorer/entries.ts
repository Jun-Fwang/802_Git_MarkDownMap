import type { FsEntry } from '../fs/types';

/** Folders hidden from the explorer, like VS Code's default files.exclude. */
const HIDDEN_NAMES = new Set(['.git', 'node_modules', '.DS_Store', 'Thumbs.db']);

const collator = new Intl.Collator('ko', { numeric: true, sensitivity: 'base' });

export function isMarkdownFile(name: string): boolean {
  return /\.(md|markdown)$/i.test(name);
}

/** Characters Windows does not allow in file names (plus control characters). */
// eslint-disable-next-line no-control-regex
const INVALID_NAME = /[\\/:*?"<>|\x00-\x1f]/;

/**
 * Checks a name typed for a new file (explorer "새 파일"). Trims it (Windows also
 * drops trailing dots) and adds `.md` when it has no markdown extension.
 * Returns the file name, or an error message to show.
 */
export function normalizeNewFileName(input: string): { name: string } | { error: string } {
  const name = input.trim().replace(/\.+$/, '').trim();
  if (!name) return { error: '파일 이름을 입력하세요' };
  if (INVALID_NAME.test(name)) return { error: '이름에 \\ / : * ? " < > | 는 쓸 수 없습니다' };
  return { name: isMarkdownFile(name) ? name : `${name}.md` };
}

/** Explorer order: hidden entries removed, folders first, then natural name order ("2장" before "10장"). */
export function sortEntries(entries: FsEntry[]): FsEntry[] {
  return entries
    .filter((e) => !HIDDEN_NAMES.has(e.name))
    .sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      return collator.compare(a.name, b.name);
    });
}
