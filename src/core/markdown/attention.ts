import { defaultHandlers, type Attention, type Handle, type Handlers } from 'mdast-util-to-markdown';

type AttentionHandle = Handle & { attention: Attention; peek?: Handle };

/**
 * The standard handler, with the marker the node was read with first (Milkdown keeps it as
 * the node's `marker`), so a document's `__bold__` stays `__bold__`.
 */
function keepMarker(builtin: Handle): AttentionHandle {
  const base = builtin as AttentionHandle;
  const handle: AttentionHandle = Object.assign((...args: Parameters<Handle>) => builtin(...args), {
    peek: base.peek,
    attention: ((node, state) => {
      const info = base.attention(node, state);
      const marker = (node as { marker?: unknown }).marker;
      return typeof marker === 'string' && info.markers.includes(marker)
        ? { ...info, markers: [marker, ...info.markers.filter((m) => m !== marker)] }
        : info;
    }) satisfies Attention,
  });
  return handle;
}

/**
 * Bold and italics written so that they read back as bold and italics (PRD P-21, M206 44번).
 * Milkdown's own handlers put the marks around the text whatever is next to it, but a `**`
 * between a letter and punctuation can neither open nor close: `배**(국산)**` and
 * `**50%**를` are not bold, and saved again they became `\*\*`. The standard handlers then
 * write the letter next to it as a character reference (`&#xBC30;**(국산)**`).
 */
export const attentionHandlers: Partial<Handlers> = {
  strong: keepMarker(defaultHandlers.strong),
  emphasis: keepMarker(defaultHandlers.emphasis),
};

const PUNCTUATION = /[\p{P}\p{S}]/u;
const WHITESPACE = /\s/u;

/** As CommonMark sorts the character next to a `*` run: 1 space or none, 2 punctuation, 0 other. */
function kind(char: string | undefined): 0 | 1 | 2 {
  if (!char || WHITESPACE.test(char)) return 1;
  return PUNCTUATION.test(char) ? 2 : 0;
}

/** Whether a `**` between `before` and `after` (single characters, '' for none) opens bold. */
export function canOpen(before: string, after: string): boolean {
  const next = kind(after);
  return next === 0 || (next === 2 && kind(before) !== 0);
}

/** Whether a `**` between `before` and `after` closes bold. */
export function canClose(before: string, after: string): boolean {
  const previous = kind(before);
  return previous === 0 || (previous === 2 && kind(after) !== 0);
}

/** A character as a reference (`&#xBC30;`), as the standard writer does. */
export const characterReference = (char: string) => `&#x${char.codePointAt(0)!.toString(16).toUpperCase()};`;
