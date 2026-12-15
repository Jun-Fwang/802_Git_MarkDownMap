import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkRehype from 'remark-rehype';
import rehypeStringify from 'rehype-stringify';
import { calloutHandlers } from './callout';
import { wikiImageText } from './images';
import { htmlLineBreak } from './lineBreak';

// Raw HTML inside markdown is dropped (remark-rehype default; a bare `<br>` excepted), so the output
// is safe to inject with dangerouslySetInnerHTML.
const processor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkRehype, { handlers: { ...calloutHandlers, text: wikiImageText, html: htmlLineBreak } })
  .use(rehypeStringify);

export function renderMarkdown(markdown: string): string {
  return String(processor.processSync(markdown));
}
