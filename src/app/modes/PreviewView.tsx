import { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref } from 'react';
import { blockEdit, blockIndexAt, renderBlocks } from '../../core/markdown/blocks';
import type { TextEdit } from '../../core/treeOps/treeOps';
import { openExternal } from '../platform';
import { BlockEditor, type BlockEditorHandle } from './BlockEditor';

export interface PreviewHandle {
  /** Finishes an in-progress block edit synchronously (before save / file switch). */
  flush(): void;
}

interface PreviewViewProps {
  text: string;
  onEdit: (edit: TextEdit) => void;
  /** Source offset to scroll to on open (kept across mode switches, PRD C-3). */
  getInitialAnchor: () => number;
  onAnchorChange: (offset: number) => void;
  handle: Ref<PreviewHandle>;
}

/**
 * Preview mode: the document rendered like VS Code's preview (PRD P-1).
 * Double-click a block to edit just that block (P-2); the rest of the file is
 * never re-serialized, so untouched text stays exactly as written (P-9).
 */
export function PreviewView({ text, onEdit, getInitialAnchor, onAnchorChange, handle }: PreviewViewProps) {
  const blocks = useMemo(() => renderBlocks(text), [text]);
  const [editing, setEditing] = useState<{ from: number; to: number } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<BlockEditorHandle>(null);

  useImperativeHandle(handle, () => ({
    flush: () => {
      editorRef.current?.commit();
      setEditing(null);
    },
  }));

  // Open at the place the user was looking at in the previous mode.
  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    const el = scroller?.querySelectorAll<HTMLElement>('[data-block]')[blockIndexAt(blocks, getInitialAnchor())];
    if (el && scroller) {
      scroller.scrollTop += el.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 16;
    }
    // Only on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Report the topmost visible block while scrolling.
  useEffect(() => {
    const scroller = scrollRef.current!;
    const onScroll = () => {
      const top = scroller.getBoundingClientRect().top;
      for (const el of scroller.querySelectorAll<HTMLElement>('[data-from]')) {
        if (el.getBoundingClientRect().bottom > top + 4) {
          onAnchorChange(Number(el.dataset.from));
          return;
        }
      }
    };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => scroller.removeEventListener('scroll', onScroll);
  }, [onAnchorChange]);

  const commit = (from: number, to: number) => (initial: string, final: string) => {
    const edit = blockEdit(text, from, to, initial, final);
    if (edit) onEdit(edit);
  };

  // Links open in the system browser; never navigate the app window.
  const onClick = (e: React.MouseEvent) => {
    const link = (e.target as Element).closest('a[href]');
    if (!link || !scrollRef.current?.contains(link)) return;
    e.preventDefault();
    const href = link.getAttribute('href')!;
    if (/^https?:\/\//i.test(href)) void openExternal(href);
  };

  return (
    <div className="preview-scroll" ref={scrollRef} onClick={onClick}>
      <article className="markdown-body">
        {blocks.length === 0 && !editing && (
          <p className="preview-empty" onDoubleClick={() => setEditing({ from: text.length, to: text.length })}>
            빈 문서입니다. 더블클릭해서 쓰기 시작하세요.
          </p>
        )}
        {blocks.map((block, i) => {
          const isEditing = editing !== null && editing.from === block.from && block.from >= 0;
          if (isEditing) {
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
        {editing && editing.from === text.length && blocks.every((b) => b.from !== editing.from) && (
          <div data-block className="preview-block editing">
            <BlockEditor
              source=""
              onCommit={(initial, final) => {
                const edit = blockEdit(text, text.length, text.length, initial, final);
                if (!edit || !edit.insert) return;
                // Separate the new block from the existing text by one blank line.
                const sep = !text.trim() ? '' : text.endsWith('\n\n') ? '' : text.endsWith('\n') ? '\n' : '\n\n';
                onEdit({ from: text.length, to: text.length, insert: sep + edit.insert + '\n' });
              }}
              onRequestClose={() => setEditing(null)}
              handle={editorRef}
            />
          </div>
        )}
      </article>
      {blocks.length > 0 && !editing && (
        <button className="preview-append" onClick={() => setEditing({ from: text.length, to: text.length })}>
          + 끝에 블록 추가
        </button>
      )}
    </div>
  );
}
