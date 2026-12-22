import { useEffect, useLayoutEffect, useRef } from 'react';
import { CALLOUT_COLORS, CALLOUT_COLOR_LABELS, type CalloutColor } from '../../core/markdown/callout';

/** Row and column changes of a table (PRD P-17). */
export type TableOp = 'rowAbove' | 'rowBelow' | 'colLeft' | 'colRight' | 'deleteRow' | 'deleteCol';

/** What the block menu offers at the point it was opened. */
export interface BlockMenuState {
  x: number;
  y: number;
  /** Selected blocks that can be grouped into a callout (their count). */
  wrapCount: number;
  /** The block under the pointer is a callout: its color can be changed, and it can be removed. */
  callout: boolean;
  /** The block under the pointer can be made a callout. */
  single: boolean;
  /** The callout's current color (the swatch shown as chosen). */
  color?: CalloutColor;
  /**
   * Opened on a table cell (or a selected range of cells): its rows and columns can be
   * changed. `header`: the range starts at the header row (nothing goes above it). `rows`:
   * the body rows to delete. `columns`: the columns to delete, 0 when that would be all.
   */
  tableInfo?: { header: boolean; rows: number; columns: number };
}

interface BlockMenuProps {
  menu: BlockMenuState;
  onWrap: () => void;
  onColor: (color: CalloutColor) => void;
  onUnwrap: () => void;
  onTable?: (op: TableOp) => void;
  onClose: () => void;
}

/** Right-click menu of the Preview blocks (and the callout's 🎨 button): callouts (PRD P-14). */
export function BlockMenu({ menu, onWrap, onColor, onUnwrap, onTable, onClose }: BlockMenuProps) {
  const ref = useRef<HTMLDivElement>(null);

  // Closes on a click elsewhere, Esc, or scrolling.
  useEffect(() => {
    const onDown = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('wheel', onClose, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('wheel', onClose);
    };
  }, [onClose]);

  // Stay inside the window.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.right > window.innerWidth - 8) el.style.left = `${Math.max(8, window.innerWidth - r.width - 8)}px`;
    if (r.bottom > window.innerHeight - 8) el.style.top = `${Math.max(8, menu.y - r.height)}px`;
  }, [menu]);

  const act = (f: () => void) => () => {
    onClose();
    f();
  };

  return (
    <div
      ref={ref}
      className="menu block-menu"
      role="menu"
      aria-label="블록 메뉴"
      style={{ position: 'fixed', left: menu.x, top: menu.y }}
    >
      {menu.tableInfo && onTable && (
        <>
          {!menu.tableInfo.header && (
            <button role="menuitem" onClick={act(() => onTable('rowAbove'))}>
              위에 행 추가
            </button>
          )}
          <button role="menuitem" onClick={act(() => onTable('rowBelow'))}>
            아래에 행 추가
          </button>
          <button role="menuitem" onClick={act(() => onTable('colLeft'))}>
            왼쪽에 열 추가
          </button>
          <button role="menuitem" onClick={act(() => onTable('colRight'))}>
            오른쪽에 열 추가
          </button>
          <hr />
          {menu.tableInfo.rows > 0 && (
            <button role="menuitem" onClick={act(() => onTable('deleteRow'))}>
              {menu.tableInfo.rows > 1 ? `행 ${menu.tableInfo.rows}개 삭제` : '행 삭제'}
            </button>
          )}
          {menu.tableInfo.columns > 0 && (
            <button role="menuitem" onClick={act(() => onTable('deleteCol'))}>
              {menu.tableInfo.columns > 1 ? `열 ${menu.tableInfo.columns}개 삭제` : '열 삭제'}
            </button>
          )}
        </>
      )}
      {menu.wrapCount > 1 && (
        <button role="menuitem" onClick={act(onWrap)}>
          선택한 블록 {menu.wrapCount}개를 콜아웃으로 묶기
        </button>
      )}
      {menu.wrapCount <= 1 && menu.single && (
        <button role="menuitem" onClick={act(onWrap)}>
          콜아웃으로 만들기
        </button>
      )}
      {menu.callout && (
        <>
          <div className="block-menu-label">배경색</div>
          <div className="callout-swatches" role="group" aria-label="콜아웃 배경색">
            {CALLOUT_COLORS.map((c) => (
              <button
                key={c}
                role="menuitemradio"
                aria-checked={menu.color === c}
                className="callout-swatch"
                data-color={c}
                title={CALLOUT_COLOR_LABELS[c]}
                aria-label={CALLOUT_COLOR_LABELS[c]}
                onClick={act(() => onColor(c))}
              />
            ))}
          </div>
          <button role="menuitem" onClick={act(onUnwrap)}>
            콜아웃 해제
          </button>
        </>
      )}
    </div>
  );
}
