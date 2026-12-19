import type { Root } from 'mdast';
import { toMarkdown, type Options } from 'mdast-util-to-markdown';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { describe, expect, it } from 'vitest';
import { pairColorSpans, textColorToMarkdown } from './colorTree';

const processor = unified().use(remarkParse).use(remarkGfm).freeze();
const parse = (md: string) => {
  const tree = processor.parse(md);
  pairColorSpans(tree);
  return tree;
};
const write = (tree: Root) =>
  toMarkdown(tree, {
    extensions: [...((processor.data().toMarkdownExtensions ?? []) as Options[]), textColorToMarkdown],
    handlers: { break: (node) => ((node.data as { html?: boolean } | undefined)?.html ? '<br>' : '\\\n') },
  });
const paragraph = (md: string) => (parse(md).children[0] as { children: { type: string }[] }).children;

describe('pairColorSpans', () => {
  it('makes one node of a colour span and its content', () => {
    const kids = paragraph('사과 <span style="color:red">**배**</span> 끝');
    expect(kids.map((k) => k.type)).toEqual(['text', 'textColor', 'text']);
    expect(kids[1]).toMatchObject({ data: { color: 'red' }, children: [{ type: 'strong' }] });
  });

  it('pairs nested spans by depth', () => {
    const kids = paragraph('<span style="color:red">a<span style="color:blue">b</span>c</span>');
    expect(kids).toHaveLength(1);
    expect((kids[0] as unknown as { children: { type: string }[] }).children.map((k) => k.type)).toEqual([
      'text',
      'textColor',
      'text',
    ]);
  });

  it('leaves unpaired tags and other HTML alone', () => {
    expect(paragraph('<span style="color:red">a').map((k) => k.type)).toEqual(['html', 'text']);
    expect(paragraph('<b>a</b>').map((k) => k.type)).toEqual(['html', 'text', 'html']);
  });

  it('reads a <br> among text as a line break', () => {
    expect(paragraph('a<br>b').map((k) => k.type)).toEqual(['text', 'break', 'text']);
  });

  it.each([
    '사과 <span style="color:red">**배**</span> 끝\n',
    '<span style="color:green">a</span><span style="color:blue">b</span>\n',
    '첫 줄<br><span style="color:red">둘째</span>\n',
    '# 제목 <span style="color:red">빨강</span>\n',
  ])('writes back what it read: %j', (md) => {
    expect(write(parse(md))).toBe(md);
  });

  it('keeps a coloured cell and its <br> in a table', () => {
    const md = '| 이름 | 값 |\n| - | - |\n| <span style="color:blue">배</span><br>둘째 | 2 |\n';
    expect(write(parse(md))).toContain('| <span style="color:blue">배</span><br>둘째 | 2 |');
  });
});
