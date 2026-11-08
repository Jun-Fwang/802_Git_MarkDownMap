import type { FsEntry } from '../fs/types';

/** Folders hidden from the explorer, like VS Code's default files.exclude. */
const HIDDEN_NAMES = new Set(['.git', 'node_modules', '.DS_Store', 'Thumbs.db']);

const collator = new Intl.Collator('ko', { numeric: true, sensitivity: 'base' });

export function isMarkdownFile(name: string): boolean {
  return /\.(md|markdown)$/i.test(name);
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
