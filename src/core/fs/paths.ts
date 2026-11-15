/** Joins a folder path and a child name, keeping the folder's separator style (\ on Windows). */
export function joinPath(dir: string, name: string): string {
  const sep = dir.includes('\\') ? '\\' : '/';
  return dir.endsWith('/') || dir.endsWith('\\') ? dir + name : dir + sep + name;
}

/** Last segment of a path (folder or file name). */
export function baseName(path: string): string {
  const trimmed = path.replace(/[\\/]+$/, '');
  const parts = trimmed.split(/[\\/]/);
  return parts[parts.length - 1] || trimmed;
}

/**
 * Folder above `path` (explorer "up" button), or null at the top: a drive (`C:\`),
 * a network share (`\\server\share`) or `/`.
 */
export function parentPath(path: string): string | null {
  const p = path.replace(/[\\/]+$/, '');
  if (!p || /^[a-z]:$/i.test(p) || /^\\\\[^\\]+\\[^\\]+$/.test(p)) return null;
  const cut = p.search(/[\\/][^\\/]*$/);
  if (cut < 0) return null;
  const parent = p.slice(0, cut);
  if (/^[a-z]:$/i.test(parent)) return parent + '\\';
  if (/^\\\\[^\\]+$/.test(parent)) return null; // \\server alone is not a folder
  return parent || '/';
}
