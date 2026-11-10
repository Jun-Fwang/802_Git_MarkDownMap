import { describe, expect, it } from 'vitest';
import { unified } from 'unified';
import remarkRehype from 'remark-rehype';
import type { Root as HastRoot } from 'hast';
import { parseMarkdown } from './parse';
import { hastToMarkdown } from './htmlToMarkdown';

const toHast = unified().use(remarkRehype);
/** Renders like the preview, then converts back. */
const roundTrip = (md: string) => hastToMarkdown(toHast.runSync(parseMarkdown(md)) as HastRoot);

describe('hastToMarkdown', () => {
  it('keeps inline formatting and links as markdown', () => {
    expect(roundTrip('Hello **bold**, *em*, `code` and [a link](https://example.com).')).toBe(
      'Hello **bold**, *em*, `code` and [a link](https://example.com).',
    );
  });

  it('keeps headings, lists, quotes and code blocks', () => {
    const out = roundTrip('## Title\n\n- a\n- b\n  1. c\n\n> quoted\n\n```js\nlet x = 1;\n```');
    expect(out).toMatch(/^## Title\n/);
    expect(out).toMatch(/^- a$/m);
    expect(out).toMatch(/^- b$/m);
    expect(out).toMatch(/^ {2,3}1\. c$/m);
    expect(out).toContain('> quoted');
    expect(out).toContain('```js\nlet x = 1;\n```');
  });

  it('keeps GFM tables, strikethrough and task lists', () => {
    const md = '| x | y |\n| - | - |\n| 1 | 2 |\n\n~~old~~\n\n- [ ] todo\n- [x] done';
    const out = roundTrip(md);
    expect(out).toContain('| x | y |');
    expect(out).toContain('| 1 | 2 |');
    expect(out).toContain('~~old~~');
    expect(out).toContain('- [ ] todo');
    expect(out).toContain('- [x] done');
  });

  it('uses the document style for bullets and emphasis', () => {
    const hast = toHast.runSync(parseMarkdown('- __b__ _e_')) as HastRoot;
    expect(hastToMarkdown(hast, { bullet: '*', emphasis: '_', strong: '_' })).toBe('* __b__ _e_');
  });
});
