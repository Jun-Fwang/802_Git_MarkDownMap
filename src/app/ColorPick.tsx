import { TEXT_COLORS, type TextColor } from '../core/markdown/textColor';

const COLOR_LABELS: Record<TextColor, string> = { red: '빨강', green: '초록', blue: '파랑' };

/**
 * The R / G / B / ✕ buttons shown after Ctrl+K (PRD P-19). A press on them does not take
 * the focus (the text being edited keeps its selection).
 */
export function ColorPick({ x, y, onPick }: { x: number; y: number; onPick: (color: TextColor | null) => void }) {
  return (
    <div
      className="color-pick"
      role="toolbar"
      aria-label="글자 색"
      style={{ left: x, top: y }}
      onMouseDown={(e) => e.preventDefault()}
    >
      {TEXT_COLORS.map((color) => (
        <button
          key={color}
          type="button"
          className={`color-pick-${color}`}
          title={`${COLOR_LABELS[color]} (${color[0].toUpperCase()})`}
          onClick={() => onPick(color)}
        >
          {color[0].toUpperCase()}
        </button>
      ))}
      <button type="button" className="color-pick-clear" title="색 지우기 (X)" onClick={() => onPick(null)}>
        ✕
      </button>
    </div>
  );
}
