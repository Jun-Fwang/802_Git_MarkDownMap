import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';

export interface TabInfo {
  id: number;
  name: string;
  /** Full path, shown as a tooltip (null for an untitled document). */
  path: string | null;
  dirty: boolean;
}

/** A tab dragged out of its bar: where the pointer is, and whether it was released there. */
export interface TabDrag {
  id: number;
  x: number;
  y: number;
  done: boolean;
}

interface TabBarProps {
  tabs: TabInfo[];
  activeId: number | null;
  /** Accessible name of the bar (each side of a split view has its own). */
  label: string;
  onActivate: (id: number) => void;
  onClose: (id: number) => void;
  /** A tab was dragged from index `from` to index `to` within this bar. */
  onReorder: (from: number, to: number) => void;
  /** A tab is being dragged outside this bar (to the other side of a split view…). */
  onDragOut: (drag: TabDrag | null) => void;
  /** Open the tab on the other side ("split right" when there is only one side). */
  onSplit: (id: number) => void;
  /** Label of the split command for this bar. */
  splitLabel: string;
  /** Show the split button at the right end of the bar. */
  showSplitButton: boolean;
  /** The + after the last tab: a new, empty tab (Ctrl+N / Ctrl+T, as in Notepad). */
  onNew: () => void;
}

/** How far the pointer must move before a press on a tab becomes a drag. */
const DRAG_THRESHOLD = 5;

/**
 * Open documents as tabs, like VS Code's editor tabs (PRD C-11): click to show,
 * ✕ or middle click to close (● marks unsaved changes and turns into ✕ on hover),
 * drag to reorder or to the other side of a split view (C-12), right-click for a
 * menu. Dragging uses pointer events: the desktop app's file-drop handling turns
 * off HTML5 drag and drop in the window.
 */
export function TabBar({
  tabs,
  activeId,
  label,
  onActivate,
  onClose,
  onReorder,
  onDragOut,
  onSplit,
  splitLabel,
  showSplitButton,
  onNew,
}: TabBarProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ index: number; target: number } | null>(null);
  const [menu, setMenu] = useState<{ id: number; x: number; y: number } | null>(null);

  // Keep the active tab in view when it changes (opened, Ctrl+Tab…).
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [activeId]);

  // The context menu closes on a click elsewhere or Esc.
  useEffect(() => {
    if (!menu) return;
    const close = (e: Event) => {
      if (!(e.target as Element | null)?.closest?.('.tab-menu')) setMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu(null);
    };
    document.addEventListener('pointerdown', close, true);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', close, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu]);

  const insideBar = (x: number, y: number) => {
    const r = listRef.current?.getBoundingClientRect();
    return !!r && x >= r.left && x <= r.right && y >= r.top - 8 && y <= r.bottom + 8;
  };

  const startPress = (e: React.PointerEvent, index: number) => {
    if (e.button !== 0 || (e.target as Element).closest('.tab-close')) return;
    const startX = e.clientX;
    const startY = e.clientY;
    const id = tabs[index].id;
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
      if (!dragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) < DRAG_THRESHOLD) return;
      dragging = true;
      if (insideBar(ev.clientX, ev.clientY)) {
        setDrag({ index, target: targetAt(ev.clientX) });
        onDragOut(null);
      } else {
        setDrag({ index, target: -1 });
        onDragOut({ id, x: ev.clientX, y: ev.clientY, done: false });
      }
    };
    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setDrag(null);
      if (!dragging) return;
      if (insideBar(ev.clientX, ev.clientY)) {
        onDragOut(null);
        const to = targetAt(ev.clientX);
        if (to !== index) onReorder(index, to);
      } else {
        onDragOut({ id, x: ev.clientX, y: ev.clientY, done: true });
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    onActivate(id);
  };

  return (
    <div className="tabbar">
      <div className="tabbar-tabs" role="tablist" aria-label={label} ref={listRef}>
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
              onContextMenu={(e) => {
                e.preventDefault();
                onActivate(tab.id);
                setMenu({ id: tab.id, x: e.clientX, y: e.clientY });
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
        <button className="icon-btn tabbar-new" onClick={onNew} title="새 탭 (Ctrl+N)" aria-label="새 탭">
          <Icon name="plus" />
        </button>
      </div>
      {showSplitButton && activeId !== null && (
        <button
          className="icon-btn tabbar-split"
          onClick={() => onSplit(activeId)}
          title={`${splitLabel} (Ctrl+\\)`}
          aria-label={splitLabel}
        >
          <Icon name="split" />
        </button>
      )}
      {menu && (
        <div className="menu tab-menu" role="menu" style={{ position: 'fixed', left: menu.x, top: menu.y }}>
          <button
            role="menuitem"
            onClick={() => {
              setMenu(null);
              onSplit(menu.id);
            }}
          >
            <span>{splitLabel}</span>
            <kbd>Ctrl+\</kbd>
          </button>
          <button
            role="menuitem"
            onClick={() => {
              setMenu(null);
              onClose(menu.id);
            }}
          >
            <span>닫기</span>
            <kbd>Ctrl+W</kbd>
          </button>
        </div>
      )}
    </div>
  );
}
