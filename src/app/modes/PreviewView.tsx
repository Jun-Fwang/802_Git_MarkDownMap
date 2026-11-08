import { useMemo } from 'react';
import { renderMarkdown } from '../../core/markdown/render';

/** Preview mode: the document rendered like VS Code's markdown preview (read-only for now, PRD P-1). */
export function PreviewView({ text }: { text: string }) {
  const html = useMemo(() => renderMarkdown(text), [text]);
  return (
    <div className="preview-scroll">
      <article className="markdown-body" dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}
