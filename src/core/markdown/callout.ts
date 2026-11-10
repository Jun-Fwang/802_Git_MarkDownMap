import type { Element, ElementContent } from 'hast';
import type { Blockquote, Paragraph, PhrasingContent, RootContent } from 'mdast';
import { defaultHandlers, type Handlers, type State } from 'mdast-util-to-hast';

/**
 * Callouts (PRD P-14): a box that groups blocks, like Notion's callout, with a
 * background color. Stored the Obsidian way, so the file stays plain markdown and
 * other viewers still show a quote:
 *
 *   > [!note|yellow] optional title
 *   > content…
 *
 * Headings inside a callout are only styled text: they are not mind-map nodes and
 * cannot be folded (the outline only looks at top-level blocks).
 */

/** Background colors, in palette order. */
export const CALLOUT_COLORS = ['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'] as const;
export type CalloutColor = (typeof CALLOUT_COLORS)[number];

export const CALLOUT_COLOR_LABELS: Record<CalloutColor, string> = {
  gray: '회색',
  brown: '갈색',
  orange: '주황',
  yellow: '노랑',
  green: '초록',
  blue: '파랑',
  purple: '보라',
  pink: '분홍',
  red: '빨강',
};

/** The type of callouts made here (Obsidian / GitHub "note"). */
export const DEFAULT_CALLOUT_TYPE = 'note';

/** `[!type]`, `[!type|metadata]`, optionally followed by Obsidian's fold sign. */
const MARKER = /^\[!([A-Za-z][\w-]*)(?:\|([^\]\s]*))?\]([+-]?)/;
/** One level of quote prefix. */
const QUOTE_PREFIX = /^ {0,3}> ?/;

const ICONS: Record<string, string> = {
  note: '💡',
  tip: '💡',
  hint: '💡',
  info: 'ℹ️',
  todo: '☑️',
  important: '❗',
  warning: '⚠️',
  caution: '⚠️',
  attention: '⚠️',
  danger: '🚨',
  error: '🚨',
  bug: '🐞',
  failure: '❌',
  fail: '❌',
  missing: '❌',
  success: '✅',
  check: '✅',
  done: '✅',
  question: '❓',
  help: '❓',
  faq: '❓',
  example: '📋',
  quote: '❝',
  cite: '❝',
  abstract: '📄',
  summary: '📄',
  tldr: '📄',
};

/** Color of a callout written without one (GitHub alerts, other Obsidian types). */
const TYPE_COLORS: Record<string, CalloutColor> = {
  tip: 'green',
  hint: 'green',
  success: 'green',
  check: 'green',
  done: 'green',
  info: 'blue',
  todo: 'blue',
  abstract: 'blue',
  summary: 'blue',
  tldr: 'blue',
  important: 'purple',
  example: 'purple',
  warning: 'orange',
  caution: 'orange',
  attention: 'orange',
  question: 'yellow',
  help: 'yellow',
  faq: 'yellow',
  danger: 'red',
  error: 'red',
  bug: 'red',
  failure: 'red',
  fail: 'red',
  missing: 'red',
};

const isColor = (value: string): value is CalloutColor => (CALLOUT_COLORS as readonly string[]).includes(value);

/** The color a callout is shown with. */
export function calloutColor(type: string, color: string | null): CalloutColor {
  const c = color?.toLowerCase() ?? '';
  if (isColor(c)) return c;
  return TYPE_COLORS[type] ?? 'gray';
}

export const calloutIcon = (type: string) => ICONS[type] ?? '💡';

// ---------------------------------------------------------------------------
// Source: reading and rewriting a callout block's markdown
// ---------------------------------------------------------------------------

export interface CalloutSource {
  /** Lower-case type (`note`). */
  type: string;
  /** The metadata after `|` as written, null if none. */
  color: string | null;
  /** Obsidian fold sign (`+`/`-`), kept as written. */
  fold: string;
  /** Text after the marker on its line ('' when there is no title). */
  title: string;
  /**
   * What is edited: the content without quote prefixes and marker. With a title, its
   * first line is the title (so it can be edited too).
   */
  inner: string;
}

/** Reads a block's source as a callout, or null when it is not one. */
export function parseCalloutSource(source: string): CalloutSource | null {
  const lines = source.replace(/\s+$/, '').split('\n');
  if (!QUOTE_PREFIX.test(lines[0])) return null;
  const first = lines[0].replace(QUOTE_PREFIX, '');
  const m = MARKER.exec(first);
  if (!m) return null;
  const title = first.slice(m[0].length).trim();
  const rest = lines.slice(1).map((l) => l.replace(QUOTE_PREFIX, ''));
  const inner = (title ? [title, ...rest] : rest).join('\n').replace(/^\s*\n/, '').replace(/\s+$/, '');
  return { type: m[1].toLowerCase(), color: m[2] || null, fold: m[3], title, inner };
}

/** Quotes every line of `inner` (blank lines become `>`). */
const quoteLines = (lines: string[]) => lines.map((l) => (l.trim() ? `> ${l}` : '>')).join('\n');

const markerOf = (type: string, color: string | null, fold = '') => `[!${type}${color ? `|${color}` : ''}]${fold}`;

/**
 * Writes a callout back after its content was edited. A callout that had a title keeps
 * the edited content's first line as its title.
 */
export function buildCallout(callout: Omit<CalloutSource, 'inner'>, inner: string): string {
  const lines = inner.replace(/\s+$/, '').split('\n');
  const marker = markerOf(callout.type, callout.color, callout.fold);
  if (callout.title && lines[0]?.trim()) {
    return quoteLines([`${marker} ${lines[0].trim()}`, ...lines.slice(1)]);
  }
  return quoteLines([marker, ...(lines.length === 1 && !lines[0] ? [] : lines)]);
}

/** Turns blocks (their source, blank lines between them included) into one callout. */
export function wrapInCallout(source: string, color: CalloutColor | null = null): string {
  return buildCallout({ type: DEFAULT_CALLOUT_TYPE, color, fold: '', title: '' }, source);
}

/** The callout's content as plain blocks again (a title becomes the first line). */
export function unwrapCallout(source: string): string | null {
  return parseCalloutSource(source)?.inner ?? null;
}

/** The same callout with another background color (`null`: the type's own color). */
export function setCalloutColor(source: string, color: CalloutColor | null): string | null {
  const callout = parseCalloutSource(source);
  if (!callout) return null;
  const nl = source.indexOf('\n');
  const firstLine = nl < 0 ? source : source.slice(0, nl);
  const prefix = QUOTE_PREFIX.exec(firstLine)![0];
  const afterPrefix = firstLine.slice(prefix.length);
  const oldMarker = MARKER.exec(afterPrefix)![0];
  const line = prefix + markerOf(callout.type, color, callout.fold) + afterPrefix.slice(oldMarker.length);
  return nl < 0 ? line : line + source.slice(nl);
}

// ---------------------------------------------------------------------------
// Rendering: blockquote → callout box (remark-rehype handler)
// ---------------------------------------------------------------------------

/** Splits the first paragraph's inline content at the end of its first line. */
function splitFirstLine(kids: PhrasingContent[]): [PhrasingContent[], PhrasingContent[]] {
  const title: PhrasingContent[] = [];
  const rest: PhrasingContent[] = [];
  let inTitle = true;
  for (const kid of kids) {
    if (!inTitle) rest.push(kid);
    else if (kid.type === 'break') inTitle = false;
    else if (kid.type === 'text' && kid.value.includes('\n')) {
      const i = kid.value.indexOf('\n');
      if (i > 0) title.push({ ...kid, value: kid.value.slice(0, i) });
      const after = kid.value.slice(i + 1);
      if (after) rest.push({ ...kid, value: after });
      inTitle = false;
    } else title.push(kid);
  }
  return [title, rest];
}

function callout(state: State, node: Blockquote): Element {
  const first = node.children[0];
  const text = first?.type === 'paragraph' ? first.children[0] : undefined;
  const m = text?.type === 'text' ? MARKER.exec(text.value) : null;
  if (!m || !text || text.type !== 'text' || first.type !== 'paragraph') {
    return defaultHandlers.blockquote(state, node);
  }
  const type = m[1].toLowerCase();
  const afterMarker = text.value.slice(m[0].length).replace(/^[ \t]+/, '');
  const inline: PhrasingContent[] = [
    ...(afterMarker ? [{ ...text, value: afterMarker }] : []),
    ...first.children.slice(1),
  ];
  const [titleKids, restKids] = splitFirstLine(inline);
  const hasTitle = titleKids.some((k) => k.type !== 'text' || k.value.trim());
  const body: RootContent[] = [
    ...(restKids.length ? [{ type: 'paragraph', children: restKids } as Paragraph] : []),
    ...node.children.slice(1),
  ];

  const content: ElementContent[] = [];
  if (hasTitle) {
    content.push({
      type: 'element',
      tagName: 'div',
      properties: { className: ['callout-title'] },
      children: state.all({ type: 'paragraph', children: titleKids }),
    });
  }
  content.push(...state.wrap(state.all({ type: 'blockquote', children: body } as Blockquote), true));

  const result: Element = {
    type: 'element',
    tagName: 'div',
    properties: {
      className: ['callout'],
      dataCallout: type,
      dataColor: calloutColor(type, m[2] || null),
    },
    children: [
      {
        type: 'element',
        tagName: 'span',
        properties: { className: ['callout-icon'], ariaHidden: 'true' },
        children: [{ type: 'text', value: calloutIcon(type) }],
      },
      { type: 'element', tagName: 'div', properties: { className: ['callout-content'] }, children: content },
    ],
  };
  state.patch(node, result);
  return state.applyData(node, result);
}

/** remark-rehype handlers that render callouts. */
export const calloutHandlers: Partial<Handlers> = { blockquote: callout };
