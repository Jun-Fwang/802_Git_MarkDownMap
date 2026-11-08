import { useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { blockEdit, renderBlocks } from '../../core/markdown/blocks';
import type { Range } from '../../core/outline/outline';
import type { TextEdit } from '../../core/treeOps/treeOps';
import { openExternal } from '../platform';
import { BlockEditor, type BlockEditorHandle } from './BlockEditor';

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
}

/**
 * Rendered markdown blocks; double-click one to edit just that block (PRD P-2).
 * The rest of the file is never re-serialized, so untouched text stays exactly
 * as written (P-9). Used by the Preview mode and the mind-map cards (M-9).
 */
export function BlockList({ text, range, onEdit, handle, appendable = false }: BlockListProps) {
  const allBlocks = useMemo(() => renderBlocks(text), [text]);
  const blocks = useMemo(
    () => (range ? allBlocks.filter((b) => b.from >= range[0] && b.to <= range[1]) : allBlocks),
    [allBlocks, range],
  );
  const [editing, setEditing] = useState<{ from: number; to: number } | null>(null);
  const editorRef = useRef<BlockEditorHandle>(null);

  useImperativeHandle(handle, () => ({
    flush: () => {
      editorRef.current?.commit();
      setEditing(null);
    },
  }));

  const commit = (from: number, to: number) => (initial: string, final: string) => {
    const edit = blockEdit(text, from, to, initial, final);
    if (edit) onEdit(edit);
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
    const link = (e.target as Element).closest('a[href]');
    if (!link) return;
    e.preventDefault();
    const href = link.getAttribute('href')!;
    if (/^https?:\/\//i.test(href)) void openExternal(href);
  };

  const appending = editing !== null && editing.from === text.length && blocks.every((b) => b.from !== text.length);

  return (
    <>
      <article className="markdown-body" onClick={onClick}>
        {blocks.length === 0 && !editing && (
          <p
            className="preview-empty"
            onDoubleClick={appendable ? () => setEditing({ from: text.length, to: text.length }) : undefined}
          >
            {appendable ? '빈 문서입니다. 더블클릭해서 쓰기 시작하세요.' : '(내용 없음)'}
          </p>
        )}
        {blocks.map((block, i) => {
          if (editing !== null && editing.from === block.from && block.from >= 0) {
            return (
              <div key={`edit-${block.from}`} data-block data-from={block.from} className="preview-block editing">
                <BlockEditor
                  source={text.slice(block.from, block.to)}
                  onCommit={commit(block.from, block.to)}
                  onRequestClose={() => setEditing(null)}
                  handle={editorRef}
                />
              </div>
            );
          }
          const editable = block.from >= 0;
          return (
            <div
              key={`${i}-${block.from}`}
              data-block
              data-from={editable ? block.from : undefined}
              className={`preview-block${editable ? ' editable' : ''}`}
              title={editable ? '더블클릭해서 편집' : undefined}
              onDoubleClick={
                editable
                  ? (e) => {
                      e.stopPropagation();
                      if ((e.target as Element).closest('a')) return;
                      // A second double-click while editing first finishes the current block.
                      if (editing) setEditing(null);
                      else setEditing({ from: block.from, to: block.to });
                    }
                  : undefined
              }
              dangerouslySetInnerHTML={{ __html: block.html }}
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
