import { describe, expect, it } from 'vitest';
import { applyEdit } from '../treeOps/treeOps';
import { blockEdit, blockIndexAt, detectStyle, renderBlocks } from './blocks';

describe('renderBlocks', () => {
  it('splits the document into top-level blocks with their source ranges', () => {
    const md = '# Title\n\nHello **world**.\n\n- a\n- b\n\n| x |\n| - |\n| 1 |\n';
    const blocks = renderBlocks(md);
    expect(blocks.map((b) => md.slice(b.from, b.to))).toEqual([
      '# Title',
      'Hello **world**.',
      '- a\n- b',
      '| x |\n| - |\n| 1 |',
    ]);
    expect(blocks[0].html).toBe('<h1>Title</h1>');
    expect(blocks[1].html).toBe('<p>Hello <strong>world</strong>.</p>');
    expect(blocks[3].html).toContain('<table>');
  });

  it('shows <br> as a line break (a table cell has no other) and still drops other HTML', () => {
    const blocks = renderBlocks('| x |\n| - |\n| a<br>b |\n\nc <b>d</b> <script>e</script>\n');
    expect(blocks[0].html).toContain('<td>a<br>b</td>');
    expect(blocks[1].html).not.toContain('<b>');
    expect(blocks[1].html).not.toContain('<script>');
  });

  it('resolves link references defined in another block', () => {
    const blocks = renderBlocks('See [docs][d].\n\n[d]: https://example.com\n');
    expect(blocks[0].html).toBe('<p>See <a href="https://example.com">docs</a>.</p>');
  });

  it('marks generated content (footnote list) as not editable', () => {
    const blocks = renderBlocks('Text[^1].\n\n[^1]: Note.\n');
    expect(blocks.at(-1)!.from).toBe(-1);
    expect(blocks.at(-1)!.html).toContain('Note.');
  });

  it('drops raw HTML', () => {
    expect(renderBlocks('<script>alert(1)</script>\n\nok\n').map((b) => b.html)).toEqual(['<p>ok</p>']);
  });

  it('finds the block at an offset', () => {
    const md = '# A\n\npara\n\n## B\n';
    const blocks = renderBlocks(md);
    expect(blockIndexAt(blocks, 0)).toBe(0);
    expect(blockIndexAt(blocks, md.indexOf('para') + 2)).toBe(1);
    expect(blockIndexAt(blocks, md.length)).toBe(2);
  });
});

describe('blockEdit (PRD P-9)', () => {
  const md = '# T\n\n* a\n* b\n\nend\n';
  const from = md.indexOf('* a');
  const to = md.indexOf('* b') + 3;

  it('changes nothing when the editor output did not change, even if it differs from the source', () => {
    // Milkdown normalizes "* a" to "- a"; that alone must not touch the file.
    expect(blockEdit(md, from, to, '- a\n- b\n', '- a\n- b\n')).toBeNull();
  });

  it('replaces only that block when it was edited', () => {
    const edit = blockEdit(md, from, to, '- a\n- b\n', '- a\n- b\n- c\n')!;
    expect(applyEdit(md, edit)).toBe('# T\n\n- a\n- b\n- c\n\nend\n');
  });

  it('removes an emptied block with its blank line', () => {
    expect(applyEdit(md, blockEdit(md, from, to, '- a\n- b\n', '')!)).toBe('# T\n\nend\n');
    const last = '# T\n\nlast\n';
    const s = last.indexOf('last');
    expect(applyEdit(last, blockEdit(last, s, s + 4, 'last\n', '\n')!)).toBe('# T\n');
  });
});

describe('detectStyle', () => {
  it('keeps the bullet and emphasis characters of the source', () => {
    expect(detectStyle('* a\n* b')).toMatchObject({ bullet: '*' });
    expect(detectStyle('- a')).toMatchObject({ bullet: '-' });
    expect(detectStyle('plain')).toEqual({ bullet: '-', emphasis: '*', strong: '*' });
    expect(detectStyle('an _em_ and __strong__')).toEqual({ bullet: '-', emphasis: '_', strong: '_' });
  });
});
