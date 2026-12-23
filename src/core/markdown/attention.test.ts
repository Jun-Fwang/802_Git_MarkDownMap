import { describe, expect, it } from 'vitest';
import type { Root } from 'mdast';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { toMarkdown } from 'mdast-util-to-markdown';
import { attentionHandlers, canClose, canOpen } from './attention';

const fromMarkdown = (md: string) => unified().use(remarkParse).parse(md);

const write = (tree: Root, strong?: '*' | '_') =>
  toMarkdown(tree, { handlers: attentionHandlers, ...(strong && { strong }) }).trim();

const para = (...children: unknown[]): Root => ({ type: 'root', children: [{ type: 'paragraph', children }] }) as Root;

describe('attentionHandlers: bold and italics that read back as such (M206 44번)', () => {
  it('writes the letter next to a `**` that touches punctuation as a reference', () => {
    const tree = para({ type: 'text', value: '배' }, { type: 'strong', children: [{ type: 'text', value: '(국산)' }] });
    const md = write(tree);
    expect(md).toBe('&#xBC30;**(국산)**');
    expect(JSON.stringify(fromMarkdown(md).children[0])).toContain('"type":"strong"');
  });

  it('leaves bold that reads as it is unchanged', () => {
    const tree = para({ type: 'strong', children: [{ type: 'text', value: '사과' }] }, { type: 'text', value: '는' });
    expect(write(tree)).toBe('**사과**는');
  });

  // Milkdown sets `marker` as it reads the document.
  it('keeps the marker the node was read with', () => {
    const tree = para(
      { type: 'strong', marker: '_', children: [{ type: 'text', value: '사과' }] },
      { type: 'text', value: ' 와 ' },
      { type: 'emphasis', marker: '_', children: [{ type: 'text', value: '배' }] },
      { type: 'text', value: ' ' },
      { type: 'strong', children: [{ type: 'text', value: '감' }] },
    );
    expect(write(tree)).toBe('__사과__ 와 _배_ **감**');
  });
});

describe('canOpen / canClose', () => {
  it('follow CommonMark: no `**` between a letter and punctuation', () => {
    expect(canOpen('배', '(')).toBe(false);
    expect(canOpen(' ', '(')).toBe(true);
    expect(canOpen('', '(')).toBe(true);
    expect(canOpen('배', '사')).toBe(true);
    expect(canClose(')', '는')).toBe(false);
    expect(canClose(')', '')).toBe(true);
    expect(canClose(')', '.')).toBe(true);
    expect(canClose('과', '는')).toBe(true);
    expect(canOpen('a', ' ')).toBe(false);
  });
});
