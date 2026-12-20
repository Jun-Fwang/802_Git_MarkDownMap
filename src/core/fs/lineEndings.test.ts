import { describe, expect, it } from 'vitest';
import { splitLineEndings, withLineEndings } from './lineEndings';

describe('line endings', () => {
  it('reads a Windows file as \\n text and writes it back as it was', () => {
    const raw = '# 표\r\n\r\n| a | b |\r\n| --- | --- |\r\n';
    const { text, eol } = splitLineEndings(raw);
    expect(text).toBe('# 표\n\n| a | b |\n| --- | --- |\n');
    expect(eol).toBe('\r\n');
    expect(withLineEndings(text, eol)).toBe(raw);
  });

  it('keeps \\n files as they are', () => {
    expect(splitLineEndings('a\nb\n')).toEqual({ text: 'a\nb\n', eol: '\n' });
    expect(withLineEndings('a\nb\n', '\n')).toBe('a\nb\n');
  });

  it('turns a lone \\r into a line break too', () => {
    expect(splitLineEndings('a\r\nb\rc').text).toBe('a\nb\nc');
  });
});
