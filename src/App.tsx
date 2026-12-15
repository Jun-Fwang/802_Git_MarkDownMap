import { useEffect, useState } from 'react';
import { DOC_WIDTHS, useDocWidth, useTheme, type DocWidth, type ThemePref } from './app/theme';
import { Workspace } from './app/Workspace';

// A new key: the folder explorer is hidden by default since it became Notepad-like (PRD C-15),
// also for users whose old setting (markdownmap.explorerVisible) had it shown.
const EXPLORER_KEY = 'markdownmap.explorerShown';
const THEME_KEY = 'markdownmap.theme';
const DOC_WIDTH_KEY = 'markdownmap.docWidth';

const readStored = <T,>(key: string, fallback: T, parse: (raw: string) => T | undefined): T => {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : (parse(raw) ?? fallback);
  } catch {
    return fallback;
  }
};
const store = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage unavailable: the setting still works for this session.
  }
};

export default function App() {
  const [explorerVisible, setExplorerVisible] = useState(() =>
    readStored(EXPLORER_KEY, false, (raw) => raw === 'true'),
  );

  const [theme, setTheme] = useState<ThemePref>(() =>
    readStored<ThemePref>(THEME_KEY, 'system', (raw) =>
      ['system', 'light', 'dark'].includes(raw) ? (raw as ThemePref) : undefined,
    ),
  );
  const dark = useTheme(theme);

  const [docWidth, setDocWidth] = useState<DocWidth>(() =>
    readStored<DocWidth>(DOC_WIDTH_KEY, 'normal', (raw) =>
      (DOC_WIDTHS as readonly string[]).includes(raw) ? (raw as DocWidth) : undefined,
    ),
  );
  useDocWidth(docWidth);

  useEffect(() => store(EXPLORER_KEY, String(explorerVisible)), [explorerVisible]);
  useEffect(() => store(THEME_KEY, theme), [theme]);
  useEffect(() => store(DOC_WIDTH_KEY, docWidth), [docWidth]);

  // Ctrl+E: explorer, everywhere (PRD C-17). Ctrl+B is bold in the editors, so not this.
  // Stopped here so that the Preview editor does not also take it (inline code there).
  // The mode shortcuts belong to the focused side (Workspace).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
      if (e.code === 'KeyE' || e.key.toLowerCase() === 'e') {
        e.preventDefault();
        e.stopPropagation();
        setExplorerVisible((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  return (
    <Workspace
      explorerVisible={explorerVisible}
      onExplorerChange={setExplorerVisible}
      theme={theme}
      onSetTheme={setTheme}
      docWidth={docWidth}
      onSetDocWidth={setDocWidth}
      dark={dark}
    />
  );
}
