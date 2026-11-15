import { defaultHandlers, type Handler } from 'mdast-util-to-hast';
import type { Element, ElementContent } from 'hast';

/**
 * Local images (PRD P-16): `![](images/a.png)` is relative to the markdown file, not to
 * the app, so the preview finds the file on disk itself. Obsidian-style `![[a.png]]`
 * embeds are shown too.
 */

const IMAGE_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  avif: 'image/avif',
};

/** MIME type of an image file by its extension; null when it is not an image. */
export function imageType(path: string): string | null {
  const ext = /\.([a-z0-9]+)$/i.exec(path)?.[1]?.toLowerCase();
  return (ext && IMAGE_TYPES[ext]) || null;
}

/** True when a src needs no help from the disk (web address, data, blob…). */
export function isRemoteSrc(src: string): boolean {
  if (/^[a-z]:[\\/]/i.test(src)) return false; // C:\… is a Windows path, not a scheme
  return /^[a-z][a-z0-9+.-]*:/i.test(src) && !/^file:/i.test(src);
}

const dirOf = (path: string) => path.replace(/[\\/][^\\/]*$/, '');

/**
 * Disk path of an image `src` written in the markdown file at `docPath`; null when the
 * src is a web address or there is nothing to resolve it against.
 * `rootPath` (the open folder) is used for `/x.png`, which means "from the folder top".
 */
export function resolveImagePath(src: string, docPath: string | null, rootPath: string | null = null): string | null {
  let s = src.trim();
  if (!s || isRemoteSrc(s)) return null;
  s = s.replace(/[?#].*$/, '');
  if (/^file:/i.test(s)) s = s.replace(/^file:\/*/i, '').replace(/^(?![a-z]:)/i, '/');
  try {
    s = decodeURI(s);
  } catch {
    // Not percent-encoded: keep as written.
  }
  if (/^[a-z]:[\\/]/i.test(s) || /^\\\\/.test(s)) return normalize(s, '\\');
  const base = docPath ? dirOf(docPath) : null;
  const winStyle = (base ?? rootPath ?? '').includes('\\');
  const sep = winStyle ? '\\' : '/';
  if (s.startsWith('/')) {
    // A real absolute path on a slash-style system; from the open folder on Windows.
    if (!winStyle) return normalize(s, sep);
    return rootPath ? normalize(rootPath + sep + s, sep) : null;
  }
  if (!base) return null;
  return normalize(base + sep + s, sep);
}

/** Collapses `.`/`..` and mixed separators into one style. */
function normalize(path: string, sep: string): string {
  const unc = sep === '\\' && /^[\\/]{2}/.test(path);
  const lead = !unc && /^[\\/]/.test(path) ? sep : '';
  const out: string[] = [];
  for (const part of path.split(/[\\/]+/)) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (out.length > (/^[a-z]:$/i.test(out[0] ?? '') ? 1 : 0)) out.pop();
    } else out.push(part);
  }
  return (unc ? '\\\\' : lead) + out.join(sep);
}

/** `![[name.png]]` / `![[name.png|300]]` / `![[name.png|200x100]]` inside text. */
const WIKI_IMAGE = /!\[\[([^\]|\n]+?)(?:\|([^\]\n]*))?\]\]/g;

export interface WikiImage {
  index: number;
  length: number;
  target: string;
  width?: number;
  height?: number;
}

/** Obsidian image embeds found in a text (other embeds, e.g. notes, are left alone). */
export function findWikiImages(text: string): WikiImage[] {
  const found: WikiImage[] = [];
  for (const m of text.matchAll(WIKI_IMAGE)) {
    const target = m[1].trim();
    if (!imageType(target)) continue;
    const size = /^\s*(\d+)(?:\s*x\s*(\d+))?\s*$/.exec(m[2] ?? '');
    found.push({
      index: m.index,
      length: m[0].length,
      target,
      width: size ? Number(size[1]) : undefined,
      height: size?.[2] ? Number(size[2]) : undefined,
    });
  }
  return found;
}

/** remark-rehype text handler: Obsidian image embeds become images (`data-wiki` = look up by name). */
export const wikiImageText: Handler = (state, node) => {
  const value: string = node.value;
  const images = findWikiImages(value);
  if (!images.length) return defaultHandlers.text(state, node);
  const plain = (v: string): ElementContent => ({ type: 'text', value: v });
  const out: ElementContent[] = [];
  let at = 0;
  for (const img of images) {
    if (img.index > at) out.push(plain(value.slice(at, img.index)));
    const el: Element = {
      type: 'element',
      tagName: 'img',
      properties: {
        src: img.target,
        alt: img.target.replace(/^.*[\\/]/, ''),
        dataWiki: '',
        ...(img.width ? { width: img.width } : {}),
        ...(img.height ? { height: img.height } : {}),
      },
      children: [],
    };
    out.push(el);
    at = img.index + img.length;
  }
  if (at < value.length) out.push(plain(value.slice(at)));
  return out;
};
