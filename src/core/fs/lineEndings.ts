/**
 * Line endings of a file. The app works on `\n` text: the Editor (CodeMirror) counts a
 * `\r\n` as one character, so offsets taken from `\r\n` text (Preview, MindMap) would point
 * elsewhere in its document. A file is read as `\n` text and written back with the line
 * ending it had, so a Windows file stays `\r\n` (PRD P-9).
 */
export type LineEnding = '\n' | '\r\n';

/** The text with `\n` line endings, and the line ending to write it back with. */
export function splitLineEndings(raw: string): { text: string; eol: LineEnding } {
  const eol: LineEnding = raw.includes('\r\n') ? '\r\n' : '\n';
  return { text: raw.replace(/\r\n?/g, '\n'), eol };
}

/** `\n` text written with `eol`. */
export function withLineEndings(text: string, eol: LineEnding): string {
  return eol === '\r\n' ? text.replace(/\r?\n/g, '\r\n') : text;
}
