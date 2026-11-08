import { useState } from 'react';
import { DEFAULT_SIDEBAR_WIDTH } from './sidebarWidth';

/** Drag handle on the explorer's right edge (double-click resets the width), like VS Code. */
export function SidebarResizer({ width, onResize }: { width: number; onResize: (w: number) => void }) {
  const [dragging, setDragging] = useState(false);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = width;
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    setDragging(true);
    const onMove = (ev: PointerEvent) => onResize(startWidth + ev.clientX - startX);
    const onUp = () => {
      setDragging(false);
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
    };
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
  };

  return (
    <div
      className={`sidebar-resizer${dragging ? ' dragging' : ''}`}
      style={{ left: width - 3 }}
      role="separator"
      aria-orientation="vertical"
      aria-label="탐색기 너비 조절"
      aria-valuenow={width}
      title="끌어서 너비 조절 · 더블클릭하면 원래대로"
      onPointerDown={onPointerDown}
      onDoubleClick={() => onResize(DEFAULT_SIDEBAR_WIDTH)}
    />
  );
}
