import { useEffect, useLayoutEffect, useMemo, useRef, type Ref } from 'react';
import { blockIndexAt, renderBlocks } from '../../core/markdown/blocks';
import type { TextEdit } from '../../core/treeOps/treeOps';
import { BlockList, type EditFlushHandle } from './BlockList';

interface PreviewViewProps {
  text: string;
  onEdit: (edit: TextEdit) => void;
  /** Source offset to scroll to on open (kept across mode switches, PRD C-3). */
  getInitialAnchor: () => number;
  onAnchorChange: (offset: number) => void;
  handle: Ref<EditFlushHandle>;
}

/** Preview mode: the document rendered like VS Code's preview (PRD P-1), editable block by block. */
export function PreviewView({ text, onEdit, getInitialAnchor, onAnchorChange, handle }: PreviewViewProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const blocks = useMemo(() => renderBlocks(text), [text]);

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

  return (
    <div className="preview-scroll" ref={scrollRef}>
      <BlockList text={text} onEdit={onEdit} handle={handle} appendable />
    </div>
  );
}
