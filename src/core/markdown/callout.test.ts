import { describe, expect, it } from 'vitest';
import { renderBlocks } from './blocks';
import {
  buildCallout,
  parseCalloutSource,
  setCalloutColor,
  unwrapCallout,
  wrapInCallout,
} from './callout';
import { renderMarkdown } from './render';

describe('parseCalloutSource', () => {
  it('reads type, color and content without the quote prefixes', () => {
    const c = parseCalloutSource('> [!note|yellow]\n> 첫 줄\n>\n> - 목록');
    expect(c).toEqual({ type: 'note', color: 'yellow', fold: '', title: '', inner: '첫 줄\n\n- 목록' });
  });

  it('puts a title first in the content', () => {
    const c = parseCalloutSource('> [!WARNING]- 조심\n> 내용')!;
    expect(c.type).toBe('warning');
    expect(c.fold).toBe('-');
    expect(c.title).toBe('조심');
    expect(c.inner).toBe('조심\n내용');
  });

  it('is null for a plain quote', () => {
    expect(parseCalloutSource('> 그냥 인용')).toBeNull();
    expect(parseCalloutSource('문단 [!note]')).toBeNull();
  });
});

describe('buildCallout / wrap / unwrap / color', () => {
  it('round-trips the content', () => {
    for (const src of ['> [!note|yellow]\n> 첫 줄\n>\n> - 목록', '> [!tip] 제목\n> 내용', '> [!note]']) {
      const c = parseCalloutSource(src)!;
      expect(buildCallout(c, c.inner)).toBe(src);
    }
  });

  it('keeps the edited first line as the title', () => {
    const c = parseCalloutSource('> [!tip] 제목\n> 내용')!;
    expect(buildCallout(c, '새 제목\n\n새 내용')).toBe('> [!tip] 새 제목\n>\n> 새 내용');
  });

  it('wraps several blocks into one callout and unwraps them again', () => {
    const blocks = '# 제목\n\n문단\n\n- 하나\n- 둘';
    const wrapped = wrapInCallout(blocks);
    expect(wrapped).toBe('> [!note]\n> # 제목\n>\n> 문단\n>\n> - 하나\n> - 둘');
    expect(unwrapCallout(wrapped)).toBe(blocks);
    expect(wrapInCallout('문단', 'blue')).toBe('> [!note|blue]\n> 문단');
  });

  it('changes only the color', () => {
    expect(setCalloutColor('> [!note] 제목\n> 내용', 'green')).toBe('> [!note|green] 제목\n> 내용');
    expect(setCalloutColor('> [!note|green]- 제목\n> 내용', null)).toBe('> [!note]- 제목\n> 내용');
    expect(setCalloutColor('> 인용', 'red')).toBeNull();
  });
});

describe('rendering', () => {
  it('renders a callout box with icon, color, title and blocks; a heading inside is plain markup', () => {
    const md = '> [!note|yellow] 알림\n> 첫 줄\n>\n> ## 안의 제목\n>\n> - 목록\n';
    const [block] = renderBlocks(md);
    expect(block.from).toBe(0);
    expect(block.html).toContain('class="callout"');
    expect(block.html).toContain('data-color="yellow"');
    expect(block.html).toContain('<div class="callout-title">알림</div>');
    expect(block.html).toContain('<p>첫 줄</p>');
    expect(block.html).toContain('<h2>안의 제목</h2>');
    expect(block.html).not.toContain('[!note');
  });

  it('uses the type color when there is none, and leaves plain quotes alone', () => {
    expect(renderMarkdown('> [!WARNING]\n> 조심')).toContain('data-color="orange"');
    expect(renderMarkdown('> [!note]\n> 내용')).toContain('data-color="gray"');
    expect(renderMarkdown('> 인용')).toContain('<blockquote>');
  });
});
