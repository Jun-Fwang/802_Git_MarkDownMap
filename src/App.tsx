import { useEffect, useState } from 'react';
import { MODES, type Mode } from './app/modes/modes';
import { nextTheme, useTheme, type ThemePref } from './app/theme';
import { Workspace } from './app/Workspace';

const EXPLORER_KEY = 'markdownmap.explorerVisible';
const MODE_KEY = 'markdownmap.mode';
const THEME_KEY = 'markdownmap.theme';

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
    readStored(EXPLORER_KEY, true, (raw) => raw !== 'false'),
  );
  const [mode, setMode] = useState<Mode>(() =>
    readStored<Mode>(MODE_KEY, 'editor', (raw) => MODES.find((m) => m.id === raw)?.id),
  );

  const [theme, setTheme] = useState<ThemePref>(() =>
    readStored<ThemePref>(THEME_KEY, 'system', (raw) =>
      ['system', 'light', 'dark'].includes(raw) ? (raw as ThemePref) : undefined,
    ),
  );
  const dark = useTheme(theme);

  useEffect(() => store(EXPLORER_KEY, String(explorerVisible)), [explorerVisible]);
  useEffect(() => store(THEME_KEY, theme), [theme]);
  useEffect(() => store(MODE_KEY, mode), [mode]);

  // Ctrl+B: explorer (as in VS Code). Ctrl+1/2/3: Editor / Preview / MindMap (PRD C-2).
  // Ctrl+Shift+V: the next mode, Editor → Preview → MindMap → Editor (UPDATE_NEEDS round 3).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      if (e.shiftKey && key === 'v') {
        // Capture phase, before an editor takes it as "paste as plain text".
        e.preventDefault();
        e.stopPropagation();
        setMode((m) => MODES[(MODES.findIndex((x) => x.id === m) + 1) % MODES.length].id);
        return;
      }
      if (e.shiftKey) return;
      if (key === 'b') {
        e.preventDefault();
        setExplorerVisible((v) => !v);
        return;
      }
      const target = MODES.find((m) => m.key === key);
      if (target) {
        e.preventDefault();
        setMode(target.id);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  return (
    <Workspace
      mode={mode}
      onModeChange={setMode}
      explorerVisible={explorerVisible}
      onToggleExplorer={() => setExplorerVisible((v) => !v)}
      theme={theme}
      onCycleTheme={() => setTheme(nextTheme)}
      dark={dark}
    />
  );
}
