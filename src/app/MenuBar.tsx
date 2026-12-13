import { useEffect, useRef, useState, type ReactNode } from 'react';

/** One command of a menu; `checked` shows a ✓ (a toggle, or the chosen one of a group). */
export interface MenuCommand {
  label: string;
  shortcut?: string;
  run: () => unknown;
  disabled?: boolean;
  checked?: boolean;
}

/** A menu's items; null is a separator. */
export type MenuItem = MenuCommand | null;

export interface MenuDef {
  label: string;
  items: MenuItem[];
}

interface MenuBarProps {
  menus: MenuDef[];
  /** Shown at the right end of the bar (the mode switch). */
  children?: ReactNode;
}

/**
 * A plain text menu bar like Windows Notepad's (PRD C-15): click a name to open its menu,
 * move to another name while one is open to switch, Esc or a click outside closes.
 */
export function MenuBar({ menus, children }: MenuBarProps) {
  const [open, setOpen] = useState<number | null>(null);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open === null) return;
    const onDown = (e: PointerEvent) => {
      if (!barRef.current?.contains(e.target as Node)) setOpen(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(null);
    };
    document.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <header className="menubar" ref={barRef}>
      <nav className="menubar-menus" role="menubar" aria-label="메뉴">
        {menus.map((menu, i) => (
          <div className="menubar-item" key={menu.label}>
            <button
              role="menuitem"
              className={open === i ? 'open' : undefined}
              aria-haspopup="menu"
              aria-expanded={open === i}
              onClick={() => setOpen(open === i ? null : i)}
              onPointerEnter={() => {
                if (open !== null && open !== i) setOpen(i);
              }}
            >
              {menu.label}
            </button>
            {open === i && (
              <div className="menu" role="menu" aria-label={menu.label}>
                {menu.items.map((item, j) =>
                  item ? (
                    <button
                      key={item.label}
                      role={item.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
                      aria-checked={item.checked}
                      disabled={item.disabled}
                      onClick={() => {
                        setOpen(null);
                        void item.run();
                      }}
                    >
                      <span className="menu-check" aria-hidden="true">
                        {item.checked ? '✓' : ''}
                      </span>
                      <span className="menu-label">{item.label}</span>
                      {item.shortcut && <kbd>{item.shortcut}</kbd>}
                    </button>
                  ) : (
                    <hr key={`sep-${j}`} />
                  ),
                )}
              </div>
            )}
          </div>
        ))}
      </nav>
      {children}
    </header>
  );
}
