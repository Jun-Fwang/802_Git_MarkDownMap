import { useEffect, useRef, useState } from 'react';
import { ADVANCED_MODES, modeLabel, type Mode } from './modes/modes';

interface ModeSwitchProps {
  mode: Mode;
  onChange: (mode: Mode) => void;
  /** Two sides are shown: the buttons change the focused one. */
  split: boolean;
}

/**
 * Preview button plus an "advanced mode" drop-down (Plain text, MindMap) at the right end of
 * the menu bar (PRD C-2). While an advanced mode is on, the Preview button is highlighted as
 * the way back to the main mode.
 */
export function ModeSwitch({ mode, onChange, split }: ModeSwitchProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const advanced = mode !== 'preview';
  const side = split ? ' — 선택한 쪽 화면' : '';

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  return (
    <div className="mode-switch" ref={rootRef} role="group" aria-label="보기 모드">
      <button
        className={advanced ? 'main-mode' : 'active'}
        aria-pressed={!advanced}
        onClick={() => onChange('preview')}
        title={advanced ? `Preview로 돌아가기${side}` : `Preview${side}`}
      >
        Preview
      </button>
      <button
        className={`mode-advanced${advanced ? ' active' : ''}${open ? ' open' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        title={`고급 모드: Plain text · MindMap${side}`}
      >
        {advanced ? `고급: ${modeLabel(mode)}` : '고급 모드'}
        <span className="mode-caret" aria-hidden="true">
          ▾
        </span>
      </button>
      {open && (
        <div className="menu mode-menu" role="menu" aria-label="고급 모드">
          {ADVANCED_MODES.map((m) => (
            <button
              key={m.id}
              role="menuitemradio"
              aria-checked={mode === m.id}
              onClick={() => {
                setOpen(false);
                onChange(m.id);
              }}
            >
              <span className="menu-check" aria-hidden="true">
                {mode === m.id ? '✓' : ''}
              </span>
              <span className="menu-label">{m.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
