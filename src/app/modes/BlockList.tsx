import { useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { blockEdit, renderBlocks } from '../../core/markdown/blocks';
import type { FoldState } from '../../core/outline/fold';
import type { Range } from '../../core/outline/outline';
import type { TextEdit } from '../../core/treeOps/treeOps';
import { openExternal } from '../platform';
import { BlockEditor, type BlockEditorHandle } from './BlockEditor';
import { selectionMarkdown } from './copyMarkdown';

export interface EditFlushHandle {
  /** Finishes an in-progress block edit synchronously (before save / file switch / close). */
  flush(): void;
}

interface BlockListProps {
  /** The whole document; offsets in edits are always document offsets. */
  text: string;
  /** Show only the blocks inside this source range (a mind-map card); whole document if omitted. */
  range?: Range;
  onEdit: (edit: TextEdit) => void;
  handle: Ref<EditFlushHandle>;
  /** Offer "add a block at the end" (whole-document preview only). */
  appendable?: boolean;
  /** Headings can be folded (whole-document preview only, PRD P-13). */
  fold?: FoldState;
  onToggleFold?: (key: string) => void;
}

/** Puts the fold button inside a heading's element (the block's html is a single `<hN>`). */
function withFoldButton(html: string, folded: boolean, title: string) {
  const label = folded ? `${title} 펼치기` : `${title} 접기`;
  const button = `<button type="button" class="fold-toggle" aria-expanded="${!folded}" aria-label="${escapeAttr(label)}" title="${folded ? '펼치기' : '접기'}"></button>`;
  return html.replace(/^<h[1-6][^>]*>/, (open) => open + button);
}

const escapeAttr = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Rendered markdown blocks; click one to edit just that block where it was clicked (PRD P-2).
 * The rest of the file is never re-serialized, so untouched text stays exactly
 * as written (P-9). Used by the Preview mode and the mind-map cards (M-9).
 */
export function BlockList({ text, range, onEdit, handle, appendable = false, fold, onToggleFold }: BlockListProps) {
  const allBlocks = useMemo(() => renderBlocks(text), [text]);
  const blocks = useMemo(
    () =>
      allBlocks.filter(
        (b) => (!range || (b.from >= range[0] && b.to <= range[1])) && !(b.from >= 0 && fold?.hidden.has(b.from)),
      ),
    [allBlocks, range, fold],
  );
  /** Block being edited; `caret`: the screen point that was clicked (the caret goes there). */
  const [editing, setEditing] = useState<{ from: number; to: number; caret?: { x: number; y: number } } | null>(null);
  const editorRef = useRef<BlockEditorHandle>(null);
  const articleRef = useRef<HTMLElement>(null);
  /** Where a left-button press started, on which block (source start, screen top), in which text. */
  const pressed = useRef<{ x: number; y: number; from: number; top: number; base: string } | null>(null);
  /** The last edit made here and the text it applied to. */
  const lastEdit = useRef<{ base: string; edit: TextEdit } | null>(null);

  useImperativeHandle(handle, () => ({
    flush: () => {
      editorRef.current?.commit();
      setEditing(null);
    },
  }));

  const commit = (from: number, to: number) => (initial: string, final: string) => {
    const edit = blockEdit(text, from, to, initial, final);
    if (!edit) return;
    lastEdit.current = { base: text, edit };
    onEdit(edit);
  };

  const appendCommit = (initial: string, final: string) => {
    const edit = blockEdit(text, text.length, text.length, initial, final);
    if (!edit || !edit.insert) return;
    // Separate the new block from the existing text by one blank line.
    const sep = !text.trim() ? '' : text.endsWith('\n\n') ? '' : text.endsWith('\n') ? '\n' : '\n\n';
    onEdit({ from: text.length, to: text.length, insert: sep + edit.insert + '\n' });
  };

  // Links open in the system browser; never navigate the app window.
  const onClick = (e: React.MouseEvent) => {
    const toggle = (e.target as Element).closest<HTMLElement>('.fold-toggle');
    if (toggle) {
      const from = Number(toggle.closest<HTMLElement>('[data-from]')?.dataset.from);
      const heading = fold?.headings.get(from);
      if (heading) onToggleFold?.(heading.key);
      return;
    }
    const link = (e.target as Element).closest('a[href]');
    if (!link) return;
    e.preventDefault();
    const href = link.getAttribute('href')!;
    if (/^https?:\/\//i.test(href)) void openExternal(href);
  };

  // A click (press and release in place) on a block edits it, with the caret where it
  // was clicked (UPDATE_NEEDS round 3, item 2). The block is the one pressed: the press
  // closes an open editor first, which may change the text and move the blocks below it.
  const onMouseDown = (e: React.MouseEvent) => {
    pressed.current = null;
    const target = e.target as Element;
    if (e.button !== 0 || target.closest('a[href], .preview-block.editing, input, button')) return;
    const el = target.closest<HTMLElement>('[data-block]');
    if (el?.dataset.from === undefined) return;
    const top = el.getBoundingClientRect().top;
    pressed.current = { x: e.clientX, y: e.clientY, from: Number(el.dataset.from), top, base: text };
  };
  const onMouseUp = (e: React.MouseEvent) => {
    const start = pressed.current;
    pressed.current = null;
    if (!start || e.button !== 0 || e.detail > 1) return;
    // Dragging selects text (to copy it) instead.
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 4) return;
    // The press closed an editor whose edit changed the text: the block may have moved.
    let from = start.from;
    const last = lastEdit.current;
    if (start.base !== text && last?.base === start.base && from >= last.edit.to) {
      from += last.edit.insert.length - (last.edit.to - last.edit.from);
    }
    const block = blocks.find((b) => b.from === from);
    if (!block) return;
    const el = articleRef.current?.querySelector<HTMLElement>(`[data-block][data-from="${block.from}"]`);
    const moved = el ? el.getBoundingClientRect().top - start.top : 0;
    setEditing({ from: block.from, to: block.to, caret: { x: start.x, y: start.y + moved } });
  };

  // Copying rendered text puts its markdown on the clipboard (UPDATE_NEEDS round 3, item 6).
  const onCopy = (e: React.ClipboardEvent) => {
    const md = articleRef.current && selectionMarkdown(articleRef.current, text, blocks);
    if (md === null || md === undefined) return;
    e.preventDefault();
    e.clipboardData.setData('text/plain', md);
  };

  const appending = editing !== null && editing.from === text.length && blocks.every((b) => b.from !== text.length);

  return (
    <>
      <article
        className="markdown-body"
        ref={articleRef}
        onClick={onClick}
        onMouseDown={onMouseDown}
        onMouseUp={onMouseUp}
        onCopy={onCopy}
      >
        {blocks.length === 0 && !editing && (
          <p
            className="preview-empty"
            onClick={appendable ? () => setEditing({ from: text.length, to: text.length }) : undefined}
          >
            {appendable ? '빈 문서입니다. 클릭해서 쓰기 시작하세요.' : '(내용 없음)'}
          </p>
        )}
        {blocks.map((block, i) => {
          if (editing !== null && editing.from === block.from && block.from >= 0) {
            return (
              <div key={`edit-${block.from}`} data-block data-from={block.from} className="preview-block editing">
                <BlockEditor
                  source={text.slice(block.from, block.to)}
                  caret={editing.caret}
                  onCommit={commit(block.from, block.to)}
                  onRequestClose={() => setEditing(null)}
                  handle={editorRef}
                />
              </div>
            );
          }
          const editable = block.from >= 0;
          const heading = editable ? fold?.headings.get(block.from) : undefined;
          const hiddenCount = heading ? fold?.hiddenCount.get(block.from) : undefined;
          const folded = hiddenCount !== undefined;
          const html = heading ? withFoldButton(block.html, folded, headingText(block.html)) : block.html;
          return (
            <div
              key={`${i}-${block.from}`}
              data-block
              data-from={editable ? block.from : undefined}
              data-folded={folded ? hiddenCount : undefined}
              className={`preview-block${editable ? ' editable' : ''}${heading ? ' foldable' : ''}`}
              title={editable ? '클릭해서 편집' : undefined}
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        })}
        {appending && (
          <div data-block className="preview-block editing">
            <BlockEditor source="" onCommit={appendCommit} onRequestClose={() => setEditing(null)} handle={editorRef} />
          </div>
        )}
      </article>
      {appendable && blocks.length > 0 && !editing && (
        <button className="preview-append" onClick={() => setEditing({ from: text.length, to: text.length })}>
          + 끝에 블록 추가
        </button>
      )}
    </>
  );
}

/** Plain text of a heading's html (for the fold button's label). */
function headingText(html: string) {
  return html
    .replace(/<[^>]*>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();
}
