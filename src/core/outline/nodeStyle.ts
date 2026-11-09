/**
 * Per-node mind-map style, kept in the markdown itself as an HTML comment at the
 * end of the node's line (PRD M-10, decision D-9):
 *
 *   ## 기능 <!-- mm:{"bg":"#f28b82","bold":true,"shape":"pill"} -->
 *   - 에디터 <!-- mm:{"bg":"#a7ffeb"} -->
 *
 * Renderers (Preview, VS Code, GitHub) hide HTML comments, so the file stays
 * readable markdown. Unknown keys and bad values are ignored, never an error.
 */

export type NodeShape = 'rect' | 'round' | 'pill';

export interface NodeStyle {
  /** Fill color, `#rrggbb`. */
  bg?: string;
  bold?: boolean;
  shape?: NodeShape;
}

const COMMENT = /^<!--\s*mm:([\s\S]*?)\s*-->$/;
const HEX = /^#[0-9a-f]{6}$/i;
const SHAPES: readonly NodeShape[] = ['rect', 'round', 'pill'];

/** Reads an `<!-- mm:{...} -->` comment. Returns null when `html` is not one. */
export function parseStyleComment(html: string): NodeStyle | null {
  const m = COMMENT.exec(html.trim());
  if (!m) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(m[1]);
  } catch {
    return {};
  }
  return cleanStyle(raw);
}

/** Keeps only valid fields. */
export function cleanStyle(raw: unknown): NodeStyle {
  if (!raw || typeof raw !== 'object') return {};
  const r = raw as Record<string, unknown>;
  const style: NodeStyle = {};
  if (typeof r.bg === 'string' && HEX.test(r.bg)) style.bg = r.bg.toLowerCase();
  if (r.bold === true) style.bold = true;
  if (typeof r.shape === 'string' && (SHAPES as readonly string[]).includes(r.shape)) {
    style.shape = r.shape as NodeShape;
  }
  return style;
}

export const isEmptyStyle = (style: NodeStyle) => !style.bg && !style.bold && !style.shape;

/** The comment for a style (fields in a fixed order), or '' for an empty style. */
export function styleComment(style: NodeStyle): string {
  const clean = cleanStyle(style);
  if (isEmptyStyle(clean)) return '';
  const ordered: NodeStyle = {};
  if (clean.bg) ordered.bg = clean.bg;
  if (clean.bold) ordered.bold = true;
  if (clean.shape) ordered.shape = clean.shape;
  return `<!-- mm:${JSON.stringify(ordered)} -->`;
}
