import { createContext } from 'react';
import { baseName, fileSystem } from '../core/fs';
import { imageType, isRemoteSrc, resolveImagePath } from '../core/markdown/images';

/**
 * Local images (PRD P-16). The rendered markdown keeps `src` as written; this swaps it
 * for the image read from disk, resolved against the markdown file's folder.
 */

/** Where the shown markdown lives: its file and the open folder. */
export interface ImageBase {
  docPath: string | null;
  rootPath: string | null;
}

export const ImageBaseContext = createContext<ImageBase>({ docPath: null, rootPath: null });

/** Disk path → object URL (null: could not be read). Kept for the app's lifetime. */
const loaded = new Map<string, Promise<string | null>>();

function loadPath(path: string): Promise<string | null> {
  let p = loaded.get(path);
  if (!p) {
    p = fileSystem
      .readImage(path)
      .then((bytes) => URL.createObjectURL(new Blob([bytes as BlobPart], { type: imageType(path) ?? '' })))
      .catch(() => null);
    loaded.set(path, p);
  }
  return p;
}

/** `![[name.png]]`: Obsidian looks the name up anywhere in the vault; here, in the open folder. */
const found = new Map<string, Promise<string | null>>();
const SKIP_DIRS = new Set(['node_modules', 'target', 'dist']);
const MAX_DIRS = 2000;

function findInFolder(root: string, name: string): Promise<string | null> {
  const key = `${root}\n${name}`;
  let p = found.get(key);
  if (!p) {
    p = (async () => {
      const want = name.toLowerCase();
      const queue = [root];
      for (let seen = 0; queue.length && seen < MAX_DIRS; seen++) {
        const dir = queue.shift()!;
        try {
          for (const e of await fileSystem.readDir(dir)) {
            if (e.isDirectory) {
              if (!e.name.startsWith('.') && !SKIP_DIRS.has(e.name)) queue.push(e.path);
            } else if (e.name.toLowerCase() === want) return e.path;
          }
        } catch {
          // Unreadable folder: skip it.
        }
      }
      return null;
    })();
    found.set(key, p);
  }
  return p;
}

/** Object URL of an image as written in the markdown; null when it cannot be found. */
export async function localImageUrl(src: string, wiki: boolean, base: ImageBase): Promise<string | null> {
  const direct = resolveImagePath(src, base.docPath, base.rootPath);
  if (direct) {
    const url = await loadPath(direct);
    if (url || !wiki) return url;
  }
  // An embed by name: the file may be in another folder (e.g. Obsidian's attachments).
  if (wiki && base.rootPath && !/[\\/]/.test(src)) {
    const path = await findInFolder(base.rootPath, baseName(src));
    if (path) return loadPath(path);
  }
  return null;
}

/**
 * Shows the local images inside `container` (rendered markdown). Images the editor
 * owns (ProseMirror) are left to its own image view. Safe to call again: each image
 * is handled once per `src`.
 */
export function showLocalImages(container: HTMLElement, base: ImageBase): void {
  for (const img of container.querySelectorAll<HTMLImageElement>('img')) {
    if (img.closest('.ProseMirror')) continue;
    const src = img.getAttribute('src') ?? '';
    // Already shown, or still loading.
    if (img.dataset.localSrc !== undefined && (src === img.dataset.shownSrc || src === img.dataset.localSrc)) continue;
    const wiki = img.dataset.wiki !== undefined;
    if (!wiki && isRemoteSrc(src)) continue;
    img.dataset.localSrc = src;
    void localImageUrl(src, wiki, base).then((url) => {
      if (img.dataset.localSrc !== src) return; // replaced meanwhile
      if (url) {
        img.dataset.shownSrc = url;
        img.src = url;
        img.classList.remove('image-missing');
      } else {
        img.dataset.shownSrc = src;
        img.classList.add('image-missing');
        img.title = `이미지를 찾을 수 없습니다: ${src}`;
      }
    });
  }
}
