import { useCallback, useEffect, useState } from 'react';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { DOC_WIDTHS, useDocWidth, useTheme, type DocWidth, type ThemePref } from './app/theme';
import { Workspace } from './app/Workspace';
import { isDesktop } from './core/fs';
import { parseZoom, stepZoom, zoomKey } from './core/zoom';

// A new key: the folder explorer is hidden by default since it became Notepad-like (PRD C-15),
// also for users whose old setting (markdownmap.explorerVisible) had it shown.
const EXPLORER_KEY = 'markdownmap.explorerShown';
const THEME_KEY = 'markdownmap.theme';
const DOC_WIDTH_KEY = 'markdownmap.docWidth';
const ZOOM_KEY = 'markdownmap.zoom';
/** Ctrl+wheel distance (px) for one zoom step: one mouse notch, or a short touchpad pinch. */
const WHEEL_STEP = 60;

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

  // Window zoom (PRD C-18): the webview's own zoom in the app, so every pointer position
  // stays right; CSS zoom in the browser demo.
  const [zoom, setZoom] = useState(() => readStored(ZOOM_KEY, 1, parseZoom));
  useEffect(() => {
    store(ZOOM_KEY, String(zoom));
    if (isDesktop)
      void getCurrentWebview()
        .setZoom(zoom)
        .catch(() => {});
    else document.documentElement.style.zoom = zoom === 1 ? '' : String(zoom);
  }, [zoom]);
  const changeZoom = useCallback((dir: 1 | -1 | 0) => setZoom((z) => (dir === 0 ? 1 : stepZoom(z, dir))), []);

  useEffect(() => store(EXPLORER_KEY, String(explorerVisible)), [explorerVisible]);
  useEffect(() => store(THEME_KEY, theme), [theme]);
  useEffect(() => store(DOC_WIDTH_KEY, docWidth), [docWidth]);

  // Ctrl+E: explorer, everywhere (PRD C-17). Ctrl+B is bold in the editors, so not this.
  // Stopped here so that the Preview editor does not also take it (inline code there).
  // The mode shortcuts belong to the focused side (Workspace).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      // Ctrl + / Ctrl - / Ctrl 0 (with or without Shift: + is Shift+= on most keyboards).
      const zoomDir = zoomKey(e);
      if (zoomDir !== null) {
        e.preventDefault();
        e.stopPropagation();
        changeZoom(zoomDir);
        return;
      }
      if (e.shiftKey) return;
      if (e.code === 'KeyE' || e.key.toLowerCase() === 'e') {
        e.preventDefault();
        e.stopPropagation();
        setExplorerVisible((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [changeZoom]);

  // Ctrl+wheel zooms the window. The mind map takes it first (it zooms the map and stops
  // the event), so this only sees Ctrl+wheel outside the map.
  useEffect(() => {
    let travel = 0;
    let last = 0;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.defaultPrevented) return;
      e.preventDefault();
      if (e.timeStamp - last > 300) travel = 0;
      last = e.timeStamp;
      travel += e.deltaMode === 0 ? e.deltaY : e.deltaY * 40;
      if (Math.abs(travel) < WHEEL_STEP) return;
      changeZoom(travel < 0 ? 1 : -1);
      travel = 0;
    };
    window.addEventListener('wheel', onWheel, { passive: false });
    return () => window.removeEventListener('wheel', onWheel);
  }, [changeZoom]);

  return (
    <Workspace
      explorerVisible={explorerVisible}
      onExplorerChange={setExplorerVisible}
      theme={theme}
      onSetTheme={setTheme}
      docWidth={docWidth}
      onSetDocWidth={setDocWidth}
      zoom={zoom}
      onZoom={changeZoom}
      dark={dark}
    />
  );
}
