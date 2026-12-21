import { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useReducer, useRef, useState, type Ref } from 'react';
import { renderBlocks } from '../../core/markdown/blocks';
import { foldState, foldToLevel, unfoldAt } from '../../core/outline/fold';
import { stableKeys } from '../../core/outline/navigation';
import { buildOutline } from '../../core/outline/outline';
import type { TextEdit } from '../../core/treeOps/treeOps';
import { BlockList, type EditFlushHandle } from './BlockList';
import { notifyCollapsed, type MindMapViewState } from './mindMapViewState';
import { PreviewFind } from './PreviewFind';

interface PreviewViewProps {
  text: string;
  /** File name without extension: the mind map's root title, needed for the same heading keys. */
  fileName: string;
  onEdit: (edit: TextEdit) => void;
  /** Source offset to scroll to on open (kept across mode switches, PRD C-3). */
  getInitialAnchor: () => number;
  onAnchorChange: (offset: number) => void;
  handle: Ref<EditFlushHandle>;
  /** The document's mind-map state: folded headings are its collapsed nodes (PRD P-13). */
  viewState: MindMapViewState;
}

/** Preview mode: the document rendered like VS Code's preview (PRD P-1), editable block by block. */
export function PreviewView({
  text,
  fileName,
  onEdit,
  getInitialAnchor,
  onAnchorChange,
  handle,
  viewState,
}: PreviewViewProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const listHandle = useRef<EditFlushHandle>(null);
  /** The find / replace bar (Ctrl+F, PRD P-24): null while closed. */
  const [find, setFind] = useState<{ seed: string; opened: number } | null>(null);
  useImperativeHandle(handle, () => ({
    flush: () => listHandle.current?.flush(),
    openSearch: () => {
      // Matches are looked for in the rendered page: end a block edit first.
      const selected = window.getSelection()?.toString() ?? '';
      listHandle.current?.flush();
      const seed = selected && !selected.includes('\n') ? selected : '';
      setFind((f) => ({ seed, opened: (f?.opened ?? 0) + 1 }));
    },
  }));
  const blocks = useMemo(() => renderBlocks(text), [text]);
  const outline = useMemo(() => buildOutline(text, fileName), [text, fileName]);
  const keys = useMemo(() => stableKeys(outline), [outline]);

  // `viewState.collapsed` is shared and changed in place: redraw when it changes.
  const [foldVersion, refold] = useReducer((n: number) => n + 1, 0);
  const collapsed = viewState.collapsed;
  // Opening where the user was looking (PRD C-3): unfold the headings hiding that place.
  useState(() => unfoldAt(outline, keys, collapsed, getInitialAnchor()));
  useEffect(() => {
    viewState.listeners.add(refold);
    // A mind map of the same document on the other side shows what was unfolded.
    notifyCollapsed(viewState, refold);
    return () => {
      viewState.listeners.delete(refold);
    };
  }, [viewState]);
  const fold = useMemo(
    () => foldState(blocks, outline, keys, collapsed),
    // foldVersion: `collapsed` changed in place.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [blocks, outline, keys, collapsed, foldVersion],
  );
  const changeFolds = (change: () => void) => {
    change();
    notifyCollapsed(viewState, refold);
    refold();
  };
  const toggleFold = (key: string) =>
    changeFolds(() => {
      if (!collapsed.delete(key)) collapsed.add(key);
    });
  const levels = useMemo(() => [...new Set([...fold.headings.values()].map((h) => h.depth))].sort(), [fold]);

  // Open at the place the user was looking at in the previous mode.
  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    const anchor = getInitialAnchor();
    let el: HTMLElement | null = null;
    for (const b of scroller?.querySelectorAll<HTMLElement>('[data-from]') ?? []) {
      if (Number(b.dataset.from) <= anchor) el = b;
      else break;
    }
    if (el && scroller && anchor > 0) {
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

  return (
    <div className="preview-scroll" ref={scrollRef}>
      {find && (
        <PreviewFind
          scrollRef={scrollRef}
          text={text}
          onEdit={onEdit}
          onClose={() => setFind(null)}
          seed={find.seed}
          opened={find.opened}
        />
      )}
      {levels.length > 0 && (
        <div className="preview-fold-tools" role="toolbar" aria-label="제목 접기">
          <button onClick={() => changeFolds(() => foldToLevel(outline, keys, collapsed, levels[0]))} title="모든 제목 접기">
            모두 접기
          </button>
          <button onClick={() => changeFolds(() => foldToLevel(outline, keys, collapsed, null))} title="모든 제목 펼치기">
            모두 펼치기
          </button>
          {levels.slice(1).map((level) => (
              <button
                key={level}
                onClick={() => changeFolds(() => foldToLevel(outline, keys, collapsed, level))}
                title={`${'#'.repeat(level)} 제목까지만 보기`}
              >
                {'#'.repeat(level)}까지
              </button>
            ))}
        </div>
      )}
      <BlockList text={text} onEdit={onEdit} handle={listHandle} appendable fold={fold} onToggleFold={toggleFold} />
    </div>
  );
}
