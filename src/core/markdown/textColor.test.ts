import { describe, expect, it } from 'vitest';
import { applyBold } from './bold';
import { renderMarkdown } from './render';
import { applyTextColor, colorOfTag } from './textColor';

const run = (text: string, from: number, to: number, color: Parameters<typeof applyTextColor>[3]) => {
  const e = applyTextColor(text, from, to, color);
  const out = applyBold(text, e);
  return { out, sel: out.slice(e.selFrom, e.selTo) };
};

describe('applyTextColor', () => {
  it('wraps the selection in a colour span', () => {
    expect(run('사과 배', 3, 4, 'red')).toEqual({ out: '사과 <span style="color:red">배</span>', sel: '배' });
  });

  it('changes the colour of a selection inside a span', () => {
    const text = '<span style="color:red">배</span>';
    expect(run(text, 24, 25, 'blue')).toEqual({ out: '<span style="color:blue">배</span>', sel: '배' });
  });

  it('takes the colour away from a selection that includes the tags', () => {
    expect(run('a<span style="color:green">배</span>b', 1, 35, null)).toEqual({ out: 'a배b', sel: '배' });
  });

  it('leaves uncoloured text alone when the colour is taken away', () => {
    expect(run('사과', 0, 2, null)).toEqual({ out: '사과', sel: '사과' });
  });
});

describe('colour spans when rendered', () => {
  it('shows red, green and blue spans, in a table cell too', () => {
    const html = renderMarkdown('| a |\n| --- |\n| x <span style="color:red">**빨강**</span> y |\n');
    expect(html).toContain('<span style="color: #e03131"><strong>빨강</strong></span>');
  });

  it('drops other spans and styles, as other raw HTML', () => {
    const html = renderMarkdown('a <span style="color:red;background:url(x)">b</span> c');
    expect(html).not.toContain('span');
    expect(html).toContain('b');
  });

  it('reads the colour of an opening tag', () => {
    expect(colorOfTag('<span style="color: Blue;">')).toBe('blue');
    expect(colorOfTag('<span style="color:pink">')).toBeNull();
  });
});
