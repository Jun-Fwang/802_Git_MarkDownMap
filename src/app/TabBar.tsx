import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';

export interface TabInfo {
  id: number;
  name: string;
  /** Full path, shown as a tooltip (null for an untitled document). */
  path: string | null;
  dirty: boolean;
}

interface TabBarProps {
  tabs: TabInfo[];
  activeId: number | null;
  onActivate: (id: number) => void;
  onClose: (id: number) => void;
  /** A tab was dragged from index `from` to index `to`. */
  onReorder: (from: number, to: number) => void;
}

/** How far the pointer must move before a press on a tab becomes a drag. */
const DRAG_THRESHOLD = 5;

/**
 * Open documents as tabs, like VS Code's editor tabs (PRD C-11): click to show,
 * ✕ or middle click to close (● marks unsaved changes and turns into ✕ on hover),
 * drag to reorder. Dragging uses pointer events: the desktop app's file-drop
 * handling turns off HTML5 drag and drop in the window.
 */
export function TabBar({ tabs, activeId, onActivate, onClose, onReorder }: TabBarProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ index: number; target: number } | null>(null);

  // Keep the active tab in view when it changes (opened, Ctrl+Tab…).
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [activeId]);

  const startPress = (e: React.PointerEvent, index: number) => {
    if (e.button !== 0 || (e.target as Element).closest('.tab-close')) return;
    const startX = e.clientX;
    let dragging = false;
    const targetAt = (x: number) => {
      const els = [...(listRef.current?.querySelectorAll<HTMLElement>('[role="tab"]') ?? [])];
      // The slot whose middle is right of the pointer; past the last one: the end.
      const i = els.findIndex((el) => {
        const r = el.getBoundingClientRect();
        return x < r.left + r.width / 2;
      });
      const slot = i < 0 ? els.length : i;
      // Removing the dragged tab first shifts the slots after it.
      return slot > index ? slot - 1 : slot;
    };
    const onMove = (ev: PointerEvent) => {
      if (!dragging && Math.abs(ev.clientX - startX) < DRAG_THRESHOLD) return;
      dragging = true;
      setDrag({ index, target: targetAt(ev.clientX) });
    };
    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setDrag(null);
      if (!dragging) return;
      const to = targetAt(ev.clientX);
      if (to !== index) onReorder(index, to);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    onActivate(tabs[index].id);
  };

  return (
    <div className="tabbar" role="tablist" aria-label="열린 파일" ref={listRef}>
      {tabs.map((tab, i) => {
        const active = tab.id === activeId;
        const dropBefore = drag && drag.target === i && drag.target < drag.index;
        const dropAfter = drag && drag.target === i && drag.target > drag.index;
        return (
          <div
            key={tab.id}
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            className={[
              'tab',
              active ? 'active' : '',
              tab.dirty ? 'dirty' : '',
              drag?.index === i ? 'dragging' : '',
              dropBefore ? 'drop-before' : '',
              dropAfter ? 'drop-after' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            title={tab.path ?? `${tab.name} (저장하지 않은 새 파일)`}
            onPointerDown={(e) => startPress(e, i)}
            onMouseDown={(e) => {
              // No autoscroll cursor on middle press.
              if (e.button === 1) e.preventDefault();
            }}
            onAuxClick={(e) => {
              if (e.button === 1) onClose(tab.id);
            }}
          >
            <span className="tab-name">{tab.name}</span>
            <button
              className="tab-close"
              title={tab.dirty ? '닫기 (저장 안 됨) · Ctrl+W' : '닫기 · Ctrl+W'}
              aria-label={`${tab.name} 닫기`}
              tabIndex={-1}
              onClick={(e) => {
                e.stopPropagation();
                onClose(tab.id);
              }}
            >
              <span className="tab-dirty-dot" aria-hidden="true">
                ●
              </span>
              <Icon name="close" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
