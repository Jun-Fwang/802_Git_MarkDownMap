import { isMarkdownFile } from '../explorer/entries';
import { baseName } from './paths';
import type { FileSystem } from './types';

export interface DropResult {
  /** First dropped folder: opened in the explorer. */
  folder: string | null;
  /** First dropped markdown file: opened in the editor. */
  file: string | null;
  /** Dropped items that cannot be opened (other file types, unreadable paths). */
  skipped: string[];
}

/**
 * Sorts paths dropped from the OS file manager, like VS Code: a folder becomes the
 * workspace, a markdown file is opened. Retries once, because the permission for a
 * dropped path is granted by the app shell at the same moment the drop arrives.
 */
export async function classifyDropped(paths: string[], fs: FileSystem, retryDelayMs = 150): Promise<DropResult> {
  const result: DropResult = { folder: null, file: null, skipped: [] };
  for (const path of paths) {
    let isDir: boolean;
    try {
      isDir = await fs.isDirectory(path);
    } catch {
      try {
        await new Promise((r) => setTimeout(r, retryDelayMs));
        isDir = await fs.isDirectory(path);
      } catch {
        result.skipped.push(path);
        continue;
      }
    }
    if (isDir) result.folder ??= path;
    else if (isMarkdownFile(baseName(path))) result.file ??= path;
    else result.skipped.push(path);
  }
  return result;
}
