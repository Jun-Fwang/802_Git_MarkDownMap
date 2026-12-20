import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { baseName, fileSystem, isDesktop } from '../core/fs';
import { classifyDropped } from '../core/fs/drop';
import { splitLineEndings, withLineEndings, type LineEnding } from '../core/fs/lineEndings';
import { Explorer } from './explorer/Explorer';
import { ImageBaseContext } from './localImages';
import { SidebarResizer } from './explorer/SidebarResizer';
import { useSidebarWidth } from './explorer/sidebarWidth';
import { isTextInput } from './dom';
import { DOC_WIDTHS, DOC_WIDTH_LABEL, THEME_LABEL, type DocWidth, type ThemePref } from './theme';
import { ViewErrorBoundary } from './ViewErrorBoundary';
import { MenuBar, type MenuDef } from './MenuBar';
import { ShortcutsDialog } from './ShortcutsDialog';
import { TabBar, type TabDrag } from './TabBar';
import { EditorView, MirrorEditor, type EditorHandle } from './modes/EditorView';
import { MindMapView } from './modes/MindMapView';
import { newMindMapViewState, type MindMapViewState } from './modes/mindMapViewState';
import type { EditFlushHandle } from './modes/BlockList';
import { PreviewView } from './modes/PreviewView';
import { MODES, type Mode } from './modes/modes';
import type { TextEdit } from '../core/treeOps/treeOps';
import { askUnsaved, guardWindowClose, listenFileDrop, setWindowTitle } from './platform';
import { checkForUpdate } from './updater';

/**
 * An open document. `text` is the single source of truth that every view of it
 * shows. `path` is null for a new, never-saved document (`untitled` is its name);
 * `id` is fixed while the document is open (Save As keeps it), so its editor and
 * undo history live until its last tab is closed. One document can have a tab on
 * both sides of a split view.
 */
type Doc = { id: number; path: string | null; untitled?: string } & (
  | { status: 'loading' }
  | { status: 'error'; message: string }
  /** `text` and `savedText` have `\n` line endings; `eol` is the file's own, used when writing it. */
  | { status: 'ok'; text: string; savedText: string; eol?: LineEnding; saveError?: string }
);

/** One side of the window (PRD C-11, C-12): its tabs, the one shown, and its mode. */
interface Pane {
  id: number;
  tabs: number[];
  active: number | null;
  mode: Mode;
}

/** At most two sides, left and right. */
const MAX_PANES = 2;
/** Height of a tab bar (CSS .tabbar): the editors are laid out below it. */
const TABBAR_HEIGHT = 33;
/** Width of the divider between the two sides (CSS .pane-divider). */
const DIVIDER = 4;

const UNTITLED = '제목 없음.md';

const LAST_FOLDER_KEY = 'markdownmap.lastFolder';
const LAST_FILE_KEY = 'markdownmap.lastFile';
const MODE_KEY = 'markdownmap.mode';
/** Open tabs per side: {"panes": [{"files": [...], "active": path, "mode": "editor"}], "focus": 0, "ratio": 0.5}. */
const OPEN_FILES_KEY = 'markdownmap.openFiles';
const remember = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Not remembered; the app still works.
  }
};
const recall = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const forget = (key: string) => {
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
};
const parentDir = (path: string) => path.replace(/[\\/][^\\/]*$/, '') || null;

const docName = (d: Doc) => (d.path ? baseName(d.path) : (d.untitled ?? UNTITLED));
const isDirty = (d: Doc) => d.status === 'ok' && d.text !== d.savedText;
const isMode = (raw: unknown): raw is Mode => MODES.some((m) => m.id === raw);
const paneKey = (paneId: number, docId: number) => `${paneId}:${docId}`;

/** Puts `item` right after `after` (at the end when it is not in the list). */
function insertAfter(list: number[], after: number | null, item: number): number[] {
  const i = after === null ? -1 : list.indexOf(after);
  return i < 0 ? [...list, item] : [...list.slice(0, i + 1), item, ...list.slice(i + 1)];
}

/** Moves the item at `from` to index `to`. */
function move<T>(list: T[], from: number, to: number): T[] {
  const next = list.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

interface SavedPane {
  files: string[];
  active: string | null;
  mode: Mode | null;
}

/** The saved tab session; older versions saved one list of tabs, or only the last file. */
function readSession(
  raw: string | null,
  lastFile: string | null,
): { panes: SavedPane[]; focus: number; ratio: number } {
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((f): f is string => typeof f === 'string') : []);
  try {
    const parsed = JSON.parse(raw ?? '') as Record<string, unknown>;
    const ratio = typeof parsed.ratio === 'number' ? Math.min(0.8, Math.max(0.2, parsed.ratio)) : 0.5;
    if (Array.isArray(parsed.panes)) {
      const panes = (parsed.panes as Record<string, unknown>[]).slice(0, MAX_PANES).map((p) => ({
        files: strings(p.files),
        active: typeof p.active === 'string' ? p.active : null,
        mode: isMode(p.mode) ? p.mode : null,
      }));
      const focus = typeof parsed.focus === 'number' ? parsed.focus : 0;
      return { panes, focus, ratio };
    }
    const active = typeof parsed.active === 'string' ? parsed.active : null;
    return { panes: [{ files: strings(parsed.files), active, mode: null }], focus: 0, ratio };
  } catch {
    return { panes: [{ files: lastFile ? [lastFile] : [], active: lastFile, mode: null }], focus: 0, ratio: 0.5 };
  }
}

const readMode = (): Mode => {
  const raw = recall(MODE_KEY);
  return isMode(raw) ? raw : 'editor';
};

interface WorkspaceProps {
  explorerVisible: boolean;
  onExplorerChange: (visible: boolean) => void;
  theme: ThemePref;
  onSetTheme: (theme: ThemePref) => void;
  docWidth: DocWidth;
  onSetDocWidth: (width: DocWidth) => void;
  /** Window zoom (1 = 100 %) and a step: 1 in, -1 out, 0 back to 100 % (PRD C-18). */
  zoom: number;
  onZoom: (dir: 1 | -1 | 0) => void;
  dark: boolean;
}

export function Workspace({
  explorerVisible,
  onExplorerChange,
  theme,
  onSetTheme,
  docWidth,
  onSetDocWidth,
  zoom,
  onZoom,
  dark,
}: WorkspaceProps) {
  const [rootPath, setRootPath] = useState<string | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [panes, setPanes] = useState<Pane[]>(() => [{ id: 1, tabs: [], active: null, mode: readMode() }]);
  /** The side the user worked in last: shortcuts, the toolbar and the title follow it. */
  const [focusId, setFocusId] = useState(1);
  /** Left side's share of the width when split. */
  const [ratio, setRatio] = useState(0.5);
  const nextDocId = useRef(1);
  const nextPaneId = useRef(2);
  const [explorerVersion, setExplorerVersion] = useState(0);
  const [sidebarWidth, setSidebarWidth] = useSidebarWidth();

  const focused = panes.find((p) => p.id === focusId) ?? panes[0];
  const mode = focused.mode;
  const docById = (id: number | null) => (id === null ? null : (docs.find((d) => d.id === id) ?? null));
  const doc = docById(focused.active);
  const dirty = doc ? isDirty(doc) : false;
  const fileName = doc ? docName(doc) : null;

  // Latest state for imperative actions (several updates in one go, async file reads).
  const docsRef = useRef(docs);
  const panesRef = useRef(panes);
  const focusRef = useRef(focusId);
  useEffect(() => {
    docsRef.current = docs;
    panesRef.current = panes;
    focusRef.current = focusId;
  });
  const updateDocs = (next: Doc[]) => {
    docsRef.current = next;
    setDocs(next);
  };
  const updatePanes = (next: Pane[]) => {
    panesRef.current = next;
    setPanes(next);
  };
  const updateFocus = (id: number) => {
    focusRef.current = id;
    setFocusId(id);
  };
  const focusedPane = () => panesRef.current.find((p) => p.id === focusRef.current) ?? panesRef.current[0];

  // Every open document has one editor (its text and undo history), kept mounted and
  // laid out over the side that shows it; the other side gets a mirror of it (C-12).
  const editors = useRef(new Map<number, EditorHandle>());
  const mirrors = useRef(new Map<string, EditorHandle>());
  /** Per side: an unfinished preview / mind-map edit. */
  const modeHandles = useRef(new Map<number, EditFlushHandle>());
  /** Per side and document: the source offset being read, kept across mode and tab switches (C-3). */
  const anchors = useRef(new Map<string, number>());
  /** Per document: mind-map collapsed nodes / preview panels. */
  const mindMapStates = useRef(new Map<number, MindMapViewState>());
  // Ref callbacks that keep their identity: a new one would make the editor hand out a
  // new handle object, and a mirror holding the old one would be built again.
  const editorRefs = useRef(new Map<number, (h: EditorHandle | null) => void>());
  const editorRefFor = (docId: number) => {
    let fn = editorRefs.current.get(docId);
    if (!fn) {
      fn = (h) => {
        if (h) editors.current.set(docId, h);
        else editors.current.delete(docId);
      };
      editorRefs.current.set(docId, fn);
    }
    return fn;
  };
  const mirrorRefs = useRef(new Map<string, (h: EditorHandle | null) => void>());
  const mirrorRefFor = (key: string) => {
    let fn = mirrorRefs.current.get(key);
    if (!fn) {
      fn = (h) => {
        if (h) mirrors.current.set(key, h);
        else mirrors.current.delete(key);
      };
      mirrorRefs.current.set(key, fn);
    }
    return fn;
  };

  /** The side whose area the document's own editor covers: the first side showing it in Editor mode. */
  const ownerOf = (docId: number, list: Pane[]) =>
    list.find((p) => p.mode === 'editor' && p.active === docId)?.id ?? null;
  /** The editor a side shows now (its document's editor, or a mirror of it). */
  const shownEditor = (pane: Pane, list: Pane[]) => {
    if (pane.mode !== 'editor' || pane.active === null) return undefined;
    return ownerOf(pane.active, list) === pane.id
      ? editors.current.get(pane.active)
      : mirrors.current.get(paneKey(pane.id, pane.active));
  };

  /** Whether a document differs from the file (the editor may be ahead of the reported text). */
  const hasUnsaved = useCallback(
    (d: Doc) => d.status === 'ok' && (editors.current.get(d.id)?.getText() ?? d.text) !== d.savedText,
    [],
  );
  /** The latest `saveDoc` (defined below), for the window-close guard registered once. */
  const saveDocRef = useRef<(d: Doc) => Promise<boolean>>(async () => false);
  /** Ends in-progress preview / mind-map edits on every side. */
  const flushModeEdits = useCallback(() => modeHandles.current.forEach((h) => h.flush()), []);

  useEffect(
    () =>
      guardWindowClose(
        () => {
          flushModeEdits();
          return docsRef.current.some(hasUnsaved);
        },
        () => docsRef.current.filter(hasUnsaved).map(docName).join("', '"),
        async () => {
          for (const d of docsRef.current.filter(hasUnsaved)) if (!(await saveDocRef.current(d))) return false;
          return true;
        },
      ),
    [flushModeEdits, hasUnsaved],
  );

  // New version on GitHub Releases: ask a few seconds after start (desktop only).
  useEffect(() => {
    const timer = window.setTimeout(
      () =>
        void checkForUpdate(() => {
          flushModeEdits();
          const names = docsRef.current.filter(hasUnsaved).map(docName);
          return names.length ? names.join("', '") : null;
        }),
      3000,
    );
    return () => window.clearTimeout(timer);
  }, [flushModeEdits, hasUnsaved]);

  /** Before a side shows something else: finish its edit and remember where it was being read. */
  const leave = (pane: Pane) => {
    if (pane.active === null) return;
    modeHandles.current.get(pane.id)?.flush();
    const editor = shownEditor(pane, panesRef.current);
    // A large document's last keystrokes may not be reported yet; other views need them.
    editors.current.get(pane.active)?.flushChange();
    if (editor) anchors.current.set(paneKey(pane.id, pane.active), editor.getAnchor());
  };

  const setPane = (id: number, change: Partial<Pane>) =>
    updatePanes(panesRef.current.map((p) => (p.id === id ? { ...p, ...change } : p)));

  /** Shows a tab on a side and makes that side the focused one. */
  const activateTab = (paneId: number, docId: number) => {
    const pane = panesRef.current.find((p) => p.id === paneId);
    if (!pane) return;
    if (pane.active !== docId) {
      leave(pane);
      setPane(paneId, { active: docId });
    }
    updateFocus(paneId);
  };

  /** Ctrl+1/2/3, Ctrl+Shift+V, the toolbar: the focused side's mode (C-2). */
  const changeMode = (next: Mode) => {
    const pane = focusedPane();
    if (pane.mode === next) return;
    leave(pane);
    setPane(pane.id, { mode: next });
    remember(MODE_KEY, next);
  };

  // A side that starts showing the document's own editor again (back to Editor mode, or
  // the other side stopped showing it) scrolls it to where that side was reading.
  const shownBy = useRef(new Map<number, string>());
  useLayoutEffect(() => {
    for (const pane of panes) {
      const was = shownBy.current.get(pane.id);
      const owner = pane.active !== null && ownerOf(pane.active, panes) === pane.id;
      const now = owner ? `${pane.active}` : '';
      shownBy.current.set(pane.id, now);
      if (!owner || now === was) continue;
      const anchor = anchors.current.get(paneKey(pane.id, pane.active!));
      const editor = editors.current.get(pane.active!);
      editor?.flushChange();
      if (anchor !== undefined) editor?.reveal(anchor);
    }
  }, [panes]);

  const getInitialAnchor = (paneId: number, docId: number) => () => anchors.current.get(paneKey(paneId, docId)) ?? 0;
  const onAnchorChange = (paneId: number, docId: number) => (offset: number) => {
    anchors.current.set(paneKey(paneId, docId), offset);
  };

  useEffect(() => {
    setWindowTitle(fileName ? `${fileName}${dirty ? ' *' : ''} — MarkDownMap` : 'MarkDownMap');
  }, [fileName, dirty]);

  /** Opens a folder in the explorer, showing the explorer (it is hidden by default, PRD C-15). */
  const showFolder = (folder: string) => {
    setExpandOnOpen([]);
    setRootPath(folder);
    onExplorerChangeRef.current(true);
  };
  const onExplorerChangeRef = useRef(onExplorerChange);
  useEffect(() => {
    onExplorerChangeRef.current = onExplorerChange;
  });
  const openFolder = async () => {
    const picked = await fileSystem.pickFolder();
    if (picked) showFolder(picked);
  };

  /** Explorer "up" (PRD C-13): the folder above becomes the top, with the one we left open. */
  const [expandOnOpen, setExpandOnOpen] = useState<string[]>([]);
  const goUp = async () => {
    if (!rootPath) return;
    try {
      const parent = await fileSystem.parentFolder(rootPath);
      if (!parent) return;
      setExpandOnOpen([rootPath]);
      setRootPath(parent);
    } catch (err) {
      console.warn('상위 폴더를 열 수 없습니다', err);
    }
  };

  /** The open document for `path`, or a new one being read. */
  const ensureDoc = (path: string): number => {
    const open = docsRef.current.find((d) => d.path === path);
    if (open) return open.id;
    const id = nextDocId.current++;
    updateDocs([...docsRef.current, { id, path, status: 'loading' }]);
    void (async () => {
      let loaded: Doc;
      try {
        const { text, eol } = splitLineEndings(await fileSystem.readTextFile(path));
        loaded = { id, path, status: 'ok', text, savedText: text, eol };
      } catch (err) {
        loaded = { id, path, status: 'error', message: String(err) };
      }
      // The tab may have been closed while reading.
      updateDocs(docsRef.current.map((d) => (d.id === id ? loaded : d)));
    })();
    return id;
  };

  /** Shows a document on a side: its tab if it has one there, else a new tab right of the active one. */
  const showOn = (paneId: number, docId: number) => {
    const pane = panesRef.current.find((p) => p.id === paneId);
    if (!pane) return;
    if (!pane.tabs.includes(docId)) setPane(paneId, { tabs: insertAfter(pane.tabs, pane.active, docId) });
    activateTab(paneId, docId);
  };

  /** A new document nobody has typed in yet (the blank tab the window always has, PRD C-15). */
  const isBlank = (d: Doc | undefined) =>
    !!d && d.path === null && d.status === 'ok' && (editors.current.get(d.id)?.getText() ?? d.text) === '';

  /**
   * Opens a file on the focused side (PRD C-11). Like Notepad, a file opened over the
   * blank untitled tab takes its place instead of opening next to it.
   */
  const openFile = async (path: string) => {
    const pane = focusedPane();
    const current = docsRef.current.find((d) => d.id === pane.active);
    const id = ensureDoc(path);
    showOn(pane.id, id);
    const shownElsewhere = panesRef.current.some((p) => p.id !== pane.id && p.tabs.includes(current?.id ?? -1));
    if (current && current.id !== id && isBlank(current) && !shownElsewhere) {
      removeTab(pane.id, current.id);
      forgetDocIfUnused(current.id);
    }
  };

  /** Ctrl+N / Ctrl+T: an empty, untitled document in a new tab (saved with Save As). */
  const newFile = (toEditor = true) => {
    const id = nextDocId.current++;
    // The lowest number no open document uses, like Notepad's "제목 없음" tabs.
    const taken = new Set(docsRef.current.map(docName));
    let n = 1;
    const nameFor = (k: number) => (k === 1 ? UNTITLED : UNTITLED.replace(/\.md$/, ` ${k}.md`));
    while (taken.has(nameFor(n))) n++;
    const untitled = nameFor(n);
    updateDocs([...docsRef.current, { id, path: null, untitled, status: 'ok', text: '', savedText: '' }]);
    showOn(focusedPane().id, id);
    if (toEditor) changeMode('editor');
  };

  /** Takes a tab off a side (the side closes when it was its last tab and there is another). */
  const removeTab = (paneId: number, docId: number) => {
    const list = panesRef.current;
    const pane = list.find((p) => p.id === paneId);
    if (!pane) return;
    const index = pane.tabs.indexOf(docId);
    const tabs = pane.tabs.filter((t) => t !== docId);
    if (pane.active === docId) modeHandles.current.get(paneId)?.flush();
    if (tabs.length === 0 && list.length > 1) {
      const rest = list.filter((p) => p.id !== paneId);
      updatePanes(rest);
      if (focusRef.current === paneId) updateFocus(rest[0].id);
      modeHandles.current.delete(paneId);
      return;
    }
    // Like VS Code: the tab that takes its place (to the right), else the one to the left.
    const active = pane.active === docId ? (tabs[Math.min(index, tabs.length - 1)] ?? null) : pane.active;
    setPane(paneId, { tabs, active });
  };

  /** Drops a document that has no tab left anywhere. */
  const forgetDocIfUnused = (docId: number) => {
    if (panesRef.current.some((p) => p.tabs.includes(docId))) return;
    updateDocs(docsRef.current.filter((d) => d.id !== docId));
    mindMapStates.current.delete(docId);
    editorRefs.current.delete(docId);
    for (const key of [...anchors.current.keys()]) if (key.endsWith(`:${docId}`)) anchors.current.delete(key);
  };

  /** Closes a tab, asking first if this is the document's last tab and it has unsaved changes. */
  const closeTab = async (paneId: number, docId: number) => {
    const pane = panesRef.current.find((p) => p.id === paneId);
    if (pane?.active === docId) modeHandles.current.get(paneId)?.flush();
    const target = docsRef.current.find((d) => d.id === docId);
    const elsewhere = panesRef.current.some((p) => p.id !== paneId && p.tabs.includes(docId));
    if (target && !elsewhere && hasUnsaved(target)) {
      const choice = await askUnsaved(docName(target));
      if (choice === 'cancel' || (choice === 'save' && !(await saveDoc(target)))) return;
    }
    removeTab(paneId, docId);
    forgetDocIfUnused(docId);
  };

  /** Opens a tab on the other side, splitting the window first when there is one side (C-12). */
  const split = (paneId: number, docId: number) => {
    const list = panesRef.current;
    const from = list.find((p) => p.id === paneId);
    if (!from) return;
    const other = list.find((p) => p.id !== paneId);
    if (other) return showOn(other.id, docId);
    leave(from);
    const id = nextPaneId.current++;
    updatePanes([...list, { id, tabs: [docId], active: docId, mode: from.mode }]);
    updateFocus(id);
  };

  /** A tab dragged onto the other side (moves it there) or onto the right edge (splits). */
  const [splitZone, setSplitZone] = useState(false);
  const documentRef = useRef<HTMLElement>(null);
  const dropTarget = (fromPane: number, x: number, y: number): { pane: number; index: number } | 'split' | null => {
    const inside = (r: DOMRect | undefined, pad = 0) =>
      !!r && x >= r.left && x <= r.right && y >= r.top - pad && y <= r.bottom + pad;
    for (const pane of panesRef.current) {
      if (pane.id === fromPane) continue;
      const el = documentRef.current?.querySelector<HTMLElement>(`[data-pane="${pane.id}"]`);
      const bar = el?.querySelector<HTMLElement>('.tabbar');
      if (bar && inside(bar.getBoundingClientRect(), 8)) {
        const tabs = [...bar.querySelectorAll<HTMLElement>('[role="tab"]')];
        const i = tabs.findIndex((t) => {
          const r = t.getBoundingClientRect();
          return x < r.left + r.width / 2;
        });
        return { pane: pane.id, index: i < 0 ? tabs.length : i };
      }
      if (inside(el?.getBoundingClientRect())) return { pane: pane.id, index: pane.tabs.length };
    }
    const area = documentRef.current?.getBoundingClientRect();
    if (area && panesRef.current.length < MAX_PANES && inside(area) && x > area.right - area.width * 0.25) {
      if (y >= area.top + TABBAR_HEIGHT) return 'split';
    }
    return null;
  };
  const onTabDragOut = (paneId: number) => (drag: TabDrag | null) => {
    if (!drag) return setSplitZone(false);
    const target = dropTarget(paneId, drag.x, drag.y);
    if (!drag.done) return setSplitZone(target === 'split');
    setSplitZone(false);
    if (!target) return;
    const from = panesRef.current.find((p) => p.id === paneId);
    if (!from) return;
    if (target === 'split') {
      // The dragged tab moves to the new right side (stays too if it was the only one).
      const keep = from.tabs.length === 1;
      split(paneId, drag.id);
      if (!keep) removeTab(paneId, drag.id);
      return;
    }
    const to = panesRef.current.find((p) => p.id === target.pane);
    if (!to) return;
    if (!to.tabs.includes(drag.id)) {
      const tabs = to.tabs.slice();
      tabs.splice(target.index, 0, drag.id);
      setPane(to.id, { tabs });
    }
    removeTab(paneId, drag.id);
    activateTab(to.id, drag.id);
  };

  const cycleTab = (step: number) => {
    const pane = focusedPane();
    if (pane.tabs.length < 2) return;
    const index = pane.tabs.indexOf(pane.active ?? -1);
    activateTab(pane.id, pane.tabs[(index + step + pane.tabs.length) % pane.tabs.length]);
  };

  /** Ctrl+O: pick a markdown file anywhere on disk. */
  const openFileDialog = async () => {
    const path = await fileSystem.pickFile();
    if (path) await openFile(path);
  };

  // ----- drag & drop from Windows Explorer (like VS Code) -----
  const [dropActive, setDropActive] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const openFileRef = useRef(openFile);
  const showFolderRef = useRef(showFolder);
  useEffect(() => {
    openFileRef.current = openFile;
    showFolderRef.current = showFolder;
  });
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(
    () =>
      listenFileDrop(async (event) => {
        if (event.type !== 'drop') {
          setDropActive(event.type === 'enter');
          return;
        }
        setDropActive(false);
        const { folder, file, skipped } = await classifyDropped(event.paths, fileSystem);
        if (folder) showFolderRef.current(folder);
        if (file) await openFileRef.current(file);
        if (!folder && !file) setNotice('폴더나 마크다운(.md) 파일만 열 수 있습니다');
        else if (skipped.length) setNotice(`${skipped.length}개 항목은 열 수 없어 건너뛰었습니다`);
      }),
    [],
  );
  // In a plain browser a dropped file would replace the page; ignore it there.
  useEffect(() => {
    if (isDesktop) return;
    const prevent = (e: DragEvent) => e.preventDefault();
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      setNotice('끌어서 열기는 데스크톱 앱에서 사용할 수 있습니다');
    };
    window.addEventListener('dragover', prevent);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragover', prevent);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  const onTextChange = useCallback(
    (id: number, text: string) =>
      setDocs((prev) => {
        const next = prev.map((d) => (d.id === id && d.status === 'ok' ? { ...d, text, saveError: undefined } : d));
        docsRef.current = next;
        return next;
      }),
    [],
  );
  /** An edit from a preview / mind map of document `id`. */
  const applyEditTo = useCallback((id: number, edit: TextEdit) => editors.current.get(id)?.applyEdit(edit), []);

  /** Writes a document to `target` (its own path, or a new one for Save As). */
  const writeTo = useCallback(async (id: number, target: string, text: string) => {
    try {
      const d = docsRef.current.find((doc) => doc.id === id);
      await fileSystem.writeTextFile(target, withLineEndings(text, (d?.status === 'ok' && d.eol) || '\n'));
      setDocs((prev) =>
        prev.map((d) => (d.id === id && d.status === 'ok' ? { ...d, path: target, savedText: text } : d)),
      );
      return true;
    } catch (err) {
      setDocs((prev) => prev.map((d) => (d.id === id && d.status === 'ok' ? { ...d, saveError: String(err) } : d)));
      return false;
    }
  }, []);

  /**
   * Saves one document: to its own file, or to a picked path for Save As and untitled
   * documents. False when the pick was cancelled or the write failed.
   */
  const saveDoc = useCallback(
    async (d: Doc, pickPath = !d.path) => {
      if (d.status !== 'ok') return false;
      const text = editors.current.get(d.id)?.getText() ?? d.text;
      if (!pickPath && d.path) return text === d.savedText || writeTo(d.id, d.path, text);
      let target = await fileSystem.pickSavePath(docName(d), d.path ? parentDir(d.path) : rootPath);
      if (!target) return false;
      if (!/\.(md|markdown)$/i.test(target)) target += '.md';
      const ok = await writeTo(d.id, target, text);
      if (ok) setExplorerVersion((v) => v + 1);
      return ok;
    },
    [rootPath, writeTo],
  );
  useEffect(() => {
    saveDocRef.current = saveDoc;
  }, [saveDoc]);

  /** Ctrl+Shift+S (and Ctrl+S on an untitled document). */
  const saveAs = useCallback(async () => {
    flushModeEdits();
    if (doc?.status === 'ok') await saveDoc(doc, true);
  }, [doc, saveDoc, flushModeEdits]);

  const save = useCallback(async () => {
    flushModeEdits();
    if (doc?.status === 'ok') await saveDoc(doc);
  }, [doc, saveDoc, flushModeEdits]);

  // ----- reopen the last folder and the open tabs on start (PRD C-7, C-11, C-12) -----
  useEffect(() => {
    if (rootPath) remember(LAST_FOLDER_KEY, rootPath);
  }, [rootPath]);
  const [restored, setRestored] = useState(false);
  const pathOf = (id: number | null) => docById(id)?.path ?? null;
  const session = JSON.stringify({
    panes: panes.map((p) => ({
      files: p.tabs.flatMap((t) => {
        const d = docById(t);
        return d?.path && d.status !== 'error' ? [d.path] : [];
      }),
      active: pathOf(p.active),
      mode: p.mode,
    })),
    focus: Math.max(0, panes.indexOf(focused)),
    ratio,
  });
  const activePath = doc?.path ?? null;
  useEffect(() => {
    if (!restored) return; // keep the saved session until it has been read
    remember(OPEN_FILES_KEY, session);
    if (activePath) remember(LAST_FILE_KEY, activePath);
  }, [restored, session, activePath]);

  // Keyboard handlers and the start-up restore read the latest actions through a ref.
  const actions = useRef({ newFile, openFileDialog, closeTab, cycleTab, split, changeMode, save, saveAs, restore });
  useEffect(() => {
    actions.current = { newFile, openFileDialog, closeTab, cycleTab, split, changeMode, save, saveAs, restore };
  });
  async function restore() {
    const folder = recall(LAST_FOLDER_KEY);
    const saved = readSession(recall(OPEN_FILES_KEY), recall(LAST_FILE_KEY));
    // Access granted in an earlier session is restored by the app shell; anything that
    // moved or is no longer allowed is skipped quietly.
    if (folder) {
      try {
        if (await fileSystem.isDirectory(folder)) setRootPath((current) => current ?? folder);
      } catch {
        forget(LAST_FOLDER_KEY);
      }
    }
    setRatio(saved.ratio);
    const ids: number[] = [];
    for (const [i, sp] of saved.panes.entries()) {
      let paneId = panesRef.current[0].id;
      if (i > 0) {
        paneId = nextPaneId.current++;
        updatePanes([...panesRef.current, { id: paneId, tabs: [], active: null, mode: sp.mode ?? 'editor' }]);
      } else if (sp.mode) {
        setPane(paneId, { mode: sp.mode });
      }
      ids.push(paneId);
      for (const file of sp.files) {
        try {
          if (!(await fileSystem.isDirectory(file))) showOn(paneId, ensureDoc(file));
        } catch {
          // moved, deleted or no longer allowed
        }
      }
      const active = docsRef.current.find((d) => d.path === sp.active);
      const pane = panesRef.current.find((p) => p.id === paneId);
      if (active && pane?.tabs.includes(active.id)) activateTab(paneId, active.id);
    }
    // A right side whose files are all gone closes.
    const rest = panesRef.current.filter((p, i) => i === 0 || p.tabs.length > 0);
    if (rest.length !== panesRef.current.length) updatePanes(rest);
    updateFocus((rest.find((p) => p.id === ids[saved.focus]) ?? rest[0]).id);
    setRestored(true);
  }
  useEffect(() => {
    void actions.current.restore();
  }, []);
  // Like Notepad, the window always has a tab: a blank one at start and after the last tab
  // closes. It keeps the side's mode (opening a file next would otherwise change it).
  const windowEmpty = restored && panes.length === 1 && panes[0].tabs.length === 0;
  useEffect(() => {
    if (windowEmpty) actions.current.newFile(false);
  }, [windowEmpty]);

  // Ctrl+1/2/3: the focused side's mode (PRD C-2); Ctrl+Shift+V: its next mode. Taken in
  // the capture phase, before an editor reads Ctrl+Shift+V as "paste as plain text".
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      if (e.shiftKey && key === 'v') {
        e.preventDefault();
        e.stopPropagation();
        const current = (panesRef.current.find((p) => p.id === focusRef.current) ?? panesRef.current[0]).mode;
        actions.current.changeMode(MODES[(MODES.findIndex((m) => m.id === current) + 1) % MODES.length].id);
        return;
      }
      const target = !e.shiftKey && MODES.find((m) => m.key === key);
      if (target) {
        e.preventDefault();
        actions.current.changeMode(target.id);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  // Ctrl+R / Ctrl+Shift+R / F5 would reload the app window (WebView2): the open tabs and
  // unsaved changes would be gone. Only the default is stopped: Ctrl+K, R still colours.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const reload = e.key === 'F5' || ((e.ctrlKey || e.metaKey) && !e.altKey && e.code === 'KeyR');
      if (reload) e.preventDefault();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  // The window's own right-click menu (WebView2) also has 새로 고침 and 뒤로: not shown on
  // the page. Kept where it has cut / copy / paste: text boxes, editors, selected text.
  // Bubble phase: menus of the app's own (explorer, Preview, map) have already run.
  useEffect(() => {
    const onMenu = (e: MouseEvent) => {
      if (e.defaultPrevented || isTextInput(e.target)) return;
      if (window.getSelection()?.isCollapsed === false) return;
      e.preventDefault();
    };
    window.addEventListener('contextmenu', onMenu);
    return () => window.removeEventListener('contextmenu', onMenu);
  }, []);

  // F1: the shortcut list (PRD C-19).
  const closeShortcuts = useCallback(() => setShortcutsOpen(false), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'F1' || e.ctrlKey || e.altKey || e.shiftKey || e.metaKey) return;
      e.preventDefault();
      setShortcutsOpen((open) => !open);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Ctrl+S saves from any mode. Outside the Editor, Ctrl+Z / Ctrl+Y (Ctrl+Shift+Z) use the
  // editor's history too, so there is one undo history for every mode (PRD C-5).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      const pane = panesRef.current.find((p) => p.id === focusRef.current) ?? panesRef.current[0];
      const a = actions.current;
      // Ctrl+Tab / Ctrl+Shift+Tab: next / previous tab (C-11)
      if (key === 'tab') {
        e.preventDefault();
        a.cycleTab(e.shiftKey ? -1 : 1);
        return;
      }
      // Ctrl+S save · Ctrl+Shift+S save as · Ctrl+N / Ctrl+T new tab · Ctrl+O open (C-1) · Ctrl+W close tab (C-11) · Ctrl+\ split (C-12)
      const active = pane.active;
      let command: (() => unknown) | null = null;
      if (key === 's') command = e.shiftKey ? a.saveAs : a.save;
      else if ((key === 'n' || key === 't') && !e.shiftKey) command = a.newFile;
      else if (key === 'o' && !e.shiftKey) command = a.openFileDialog;
      else if (key === 'w' && !e.shiftKey && active !== null) command = () => a.closeTab(pane.id, active);
      else if (key === '\\' && active !== null) command = () => a.split(pane.id, active);
      if (command) {
        e.preventDefault();
        void command();
        return;
      }
      if (pane.mode === 'editor' || isTextInput(e.target) || active === null) return;
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        editors.current.get(active)?.undo();
      } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
        e.preventDefault();
        editors.current.get(active)?.redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ----- the divider between the two sides -----
  const startDividerDrag = (e: React.PointerEvent) => {
    e.preventDefault();
    const area = documentRef.current!.getBoundingClientRect();
    const onMove = (ev: PointerEvent) => setRatio(Math.min(0.8, Math.max(0.2, (ev.clientX - area.left) / area.width)));
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      document.body.classList.remove('resizing-panes');
    };
    document.body.classList.add('resizing-panes');
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const isSplit = panes.length > 1;
  /** Where a side is, for the editors laid out over it. */
  const paneBox = (index: number): React.CSSProperties => {
    if (!isSplit) return { left: 0, width: '100%' };
    const left = `${ratio * 100}%`;
    return index === 0
      ? { left: 0, width: `calc(${left} - ${DIVIDER / 2}px)` }
      : { left: `calc(${left} + ${DIVIDER / 2}px)`, right: 0 };
  };
  const mindMapState = (docId: number) => {
    let state = mindMapStates.current.get(docId);
    if (!state) mindMapStates.current.set(docId, (state = newMindMapViewState()));
    return state;
  };
  const modeHandleFor = (paneId: number) => (h: EditFlushHandle | null) => {
    if (h) modeHandles.current.set(paneId, h);
    else modeHandles.current.delete(paneId);
  };

  const activeEditor = focused.active !== null ? editors.current.get(focused.active) : undefined;
  const splitLabel = isSplit ? '다른 쪽 화면에서 열기' : '오른쪽으로 분할';
  /** Notepad-style text menus (PRD C-15); every command also has its shortcut. */
  const menus: MenuDef[] = [
    {
      label: '파일',
      items: [
        { label: '새 탭', shortcut: 'Ctrl+N', run: () => newFile() },
        { label: '열기…', shortcut: 'Ctrl+O', run: openFileDialog },
        { label: '폴더 열기…', run: openFolder },
        null,
        { label: '저장', shortcut: 'Ctrl+S', run: save, disabled: doc?.status !== 'ok' },
        { label: '다른 이름으로 저장…', shortcut: 'Ctrl+Shift+S', run: saveAs, disabled: doc?.status !== 'ok' },
        null,
        {
          label: '탭 닫기',
          shortcut: 'Ctrl+W',
          run: () => focused.active !== null && closeTab(focused.id, focused.active),
          disabled: focused.active === null,
        },
      ],
    },
    {
      label: '편집',
      items: [
        {
          label: '실행 취소',
          shortcut: 'Ctrl+Z',
          run: () => (flushModeEdits(), activeEditor?.undo()),
          disabled: !activeEditor,
        },
        {
          label: '다시 실행',
          shortcut: 'Ctrl+Y',
          run: () => (flushModeEdits(), activeEditor?.redo()),
          disabled: !activeEditor,
        },
        null,
        {
          label: '찾기 / 바꾸기',
          shortcut: 'Ctrl+F',
          run: () => shownEditor(focused, panes)?.openSearch(),
          disabled: mode !== 'editor' || !activeEditor,
        },
      ],
    },
    {
      label: '보기',
      items: [
        ...MODES.map((m) => ({
          label: m.label,
          shortcut: `Ctrl+${m.key}`,
          run: () => changeMode(m.id),
          checked: mode === m.id,
        })),
        {
          label: '다음 모드',
          shortcut: 'Ctrl+Shift+V',
          run: () => changeMode(MODES[(MODES.findIndex((m) => m.id === mode) + 1) % MODES.length].id),
        },
        null,
        {
          label: '탐색기',
          shortcut: 'Ctrl+E',
          run: () => onExplorerChange(!explorerVisible),
          checked: explorerVisible,
        },
        {
          label: splitLabel,
          shortcut: 'Ctrl+\\',
          run: () => focused.active !== null && split(focused.id, focused.active),
          disabled: focused.active === null,
        },
        null,
        ...(['system', 'light', 'dark'] as const).map((t) => ({
          label: `테마: ${THEME_LABEL[t]}`,
          run: () => onSetTheme(t),
          checked: theme === t,
        })),
        null,
        ...DOC_WIDTHS.map((w) => ({
          label: `문서 너비: ${DOC_WIDTH_LABEL[w]}`,
          run: () => onSetDocWidth(w),
          checked: docWidth === w,
        })),
        null,
        { label: '확대', shortcut: 'Ctrl++', run: () => onZoom(1) },
        { label: '축소', shortcut: 'Ctrl+-', run: () => onZoom(-1) },
        { label: `원래 크기 (지금 ${Math.round(zoom * 100)}%)`, shortcut: 'Ctrl+0', run: () => onZoom(0) },
      ],
    },
    {
      label: '도움말',
      items: [{ label: '단축키 보기', shortcut: 'F1', run: () => setShortcutsOpen(true) }],
    },
  ];

  return (
    <div className="app">
      <MenuBar menus={menus}>
        <div className="mode-switch" role="tablist" aria-label="보기 모드">
          {MODES.map((m) => (
            <button
              key={m.id}
              role="tab"
              aria-selected={mode === m.id}
              className={mode === m.id ? 'active' : undefined}
              onClick={() => changeMode(m.id)}
              title={`${m.label} (Ctrl+${m.key})${isSplit ? ' — 선택한 쪽 화면' : ''}`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </MenuBar>

      <div
        className={`workspace${explorerVisible ? '' : ' explorer-hidden'}`}
        style={{ '--sidebar-width': `${sidebarWidth}px` } as React.CSSProperties}
      >
        {explorerVisible && <SidebarResizer width={sidebarWidth} onResize={setSidebarWidth} />}
        {dropActive && (
          <div className="drop-overlay" aria-live="polite">
            <div>
              <strong>놓아서 열기</strong>
              <span>폴더 → 탐색기에서 열기 · .md 파일 → 새 탭으로 열기</span>
            </div>
          </div>
        )}
        {/* Hidden, not unmounted: expanded folders survive Ctrl+E. */}
        <Explorer
          key={rootPath ?? ''}
          hidden={!explorerVisible}
          rootPath={rootPath}
          selectedPath={doc?.path ?? null}
          onOpenFolder={openFolder}
          onGoUp={() => void goUp()}
          initialExpanded={expandOnOpen}
          onSelectFile={openFile}
          version={explorerVersion}
        />
        <section className={`document${isSplit ? ' split' : ''}`} ref={documentRef}>
          {panes.map((pane, index) => {
            const paneDoc = docById(pane.active);
            const owner = paneDoc ? ownerOf(paneDoc.id, panes) : null;
            const isFocused = pane.id === focused.id;
            const source = paneDoc ? editors.current.get(paneDoc.id) : undefined;
            return [
              index > 0 && (
                <div
                  key="divider"
                  className="pane-divider"
                  role="separator"
                  aria-orientation="vertical"
                  aria-label="화면 나누기 경계 (끌어서 폭 조절, 더블클릭: 반반)"
                  onPointerDown={startDividerDrag}
                  onDoubleClick={() => setRatio(0.5)}
                />
              ),
              <div
                key={pane.id}
                data-pane={pane.id}
                className={`pane${isFocused ? ' focused' : ''}`}
                style={isSplit && index === 0 ? { flex: `0 0 calc(${ratio * 100}% - ${DIVIDER / 2}px)` } : undefined}
                onPointerDownCapture={() => {
                  if (focusRef.current !== pane.id) updateFocus(pane.id);
                }}
              >
                {pane.tabs.length > 0 && (
                  <TabBar
                    tabs={pane.tabs.flatMap((t) => {
                      const d = docById(t);
                      return d ? [{ id: d.id, name: docName(d), path: d.path, dirty: isDirty(d) }] : [];
                    })}
                    activeId={pane.active}
                    label={index === 0 ? '열린 파일' : '열린 파일 (오른쪽 화면)'}
                    onActivate={(id) => activateTab(pane.id, id)}
                    onClose={(id) => void closeTab(pane.id, id)}
                    onReorder={(from, to) => setPane(pane.id, { tabs: move(pane.tabs, from, to) })}
                    onDragOut={onTabDragOut(pane.id)}
                    onSplit={(id) => split(pane.id, id)}
                    splitLabel={splitLabel}
                    showSplitButton={!isSplit}
                    onNew={() => {
                      updateFocus(pane.id);
                      newFile();
                    }}
                  />
                )}
                <div className="document-body">
                  {paneDoc?.status === 'ok' ? (
                    // Images are found next to this document's file (PRD P-16).
                    <ImageBaseContext.Provider value={{ docPath: paneDoc.path, rootPath }}>
                      {/* The other side already shows this document's editor: a mirror of it here. */}
                      {pane.mode === 'editor' && owner !== pane.id && source && (
                        <MirrorEditor
                          key={`mirror:${paneDoc.id}`}
                          source={source}
                          active={isFocused}
                          initialAnchor={anchors.current.get(paneKey(pane.id, paneDoc.id)) ?? 0}
                          onLeave={(anchor) => anchors.current.set(paneKey(pane.id, paneDoc.id), anchor)}
                          handle={mirrorRefFor(paneKey(pane.id, paneDoc.id))}
                        />
                      )}
                      {pane.mode === 'preview' && (
                        <ViewErrorBoundary key={`preview:${paneDoc.id}`} label="Preview">
                          <PreviewView
                            key={`preview:${paneDoc.id}`}
                            text={paneDoc.text}
                            fileName={stripExt(docName(paneDoc))}
                            onEdit={(edit) => applyEditTo(paneDoc.id, edit)}
                            getInitialAnchor={getInitialAnchor(pane.id, paneDoc.id)}
                            onAnchorChange={onAnchorChange(pane.id, paneDoc.id)}
                            handle={modeHandleFor(pane.id)}
                            viewState={mindMapState(paneDoc.id)}
                          />
                        </ViewErrorBoundary>
                      )}
                      {pane.mode === 'mindmap' && (
                        <ViewErrorBoundary key={`mindmap:${paneDoc.id}`} label="MindMap">
                          <MindMapView
                            key={`mindmap:${paneDoc.id}`}
                            text={paneDoc.text}
                            fileName={stripExt(docName(paneDoc))}
                            onEdit={(edit) => applyEditTo(paneDoc.id, edit)}
                            getInitialAnchor={getInitialAnchor(pane.id, paneDoc.id)}
                            onAnchorChange={onAnchorChange(pane.id, paneDoc.id)}
                            handle={modeHandleFor(pane.id)}
                            dark={dark}
                            viewState={mindMapState(paneDoc.id)}
                          />
                        </ViewErrorBoundary>
                      )}
                    </ImageBaseContext.Provider>
                  ) : paneDoc?.status === 'loading' ? (
                    <div className="document-note">불러오는 중…</div>
                  ) : paneDoc?.status === 'error' ? (
                    <div className="document-note error">파일을 읽을 수 없습니다: {paneDoc.message}</div>
                  ) : (
                    <EmptyDocument onNewFile={() => newFile()} onOpenFile={openFileDialog} />
                  )}
                </div>
              </div>,
            ];
          })}
          {/* Each document's own editor, laid out over the side that shows it (hidden otherwise). */}
          <div
            className="editor-layer"
            style={{ top: TABBAR_HEIGHT }}
            onPointerDownCapture={(e) => {
              // The editors are not inside their side's element: focus the side under the pointer.
              for (const pane of panesRef.current) {
                const r = documentRef.current
                  ?.querySelector<HTMLElement>(`[data-pane="${pane.id}"]`)
                  ?.getBoundingClientRect();
                if (r && e.clientX >= r.left && e.clientX <= r.right) {
                  if (focusRef.current !== pane.id) updateFocus(pane.id);
                  return;
                }
              }
            }}
          >
            {docs.map((d) => {
              if (d.status !== 'ok') return null;
              const ownerId = ownerOf(d.id, panes);
              const ownerIndex = panes.findIndex((p) => p.id === ownerId);
              return (
                <EditorView
                  key={`editor:${d.id}`}
                  initialText={d.text}
                  onChange={(text) => onTextChange(d.id, text)}
                  hidden={ownerIndex < 0}
                  active={focused.active === d.id && (focused.mode !== 'editor' || ownerId === focused.id)}
                  style={{ position: 'absolute', top: 0, bottom: 0, ...paneBox(ownerIndex) }}
                  handle={editorRefFor(d.id)}
                />
              );
            })}
          </div>
          {splitZone && <div className="split-drop-zone" aria-hidden="true" />}
        </section>
      </div>

      <footer className="statusbar">
        {doc?.status === 'ok' ? (
          <>
            <span title={doc.path ?? '아직 저장하지 않은 새 파일'}>{fileName}</span>
            {doc.saveError ? (
              <span className="status-error" title={doc.saveError}>
                저장 실패
              </span>
            ) : (
              <span>{dirty ? '저장 안 됨' : '저장됨'}</span>
            )}
            <WordCount text={doc.text} />
          </>
        ) : (
          <span>{doc ? fileName : '열린 문서 없음'}</span>
        )}
        {notice && <span className="status-notice">{notice}</span>}
        {zoom !== 1 && (
          <button className="status-zoom" title="원래 크기로 (Ctrl+0)" onClick={() => onZoom(0)}>
            {Math.round(zoom * 100)}%
          </button>
        )}
        <span className="status-mode">{MODES.find((m) => m.id === mode)!.label}</span>
      </footer>
      {shortcutsOpen && <ShortcutsDialog onClose={closeShortcuts} />}
    </div>
  );
}

/** Shown when a side has no document. */
function EmptyDocument({ onNewFile, onOpenFile }: { onNewFile: () => void; onOpenFile: () => void }) {
  return (
    <div className="document-empty">
      <h1>MarkDownMap</h1>
      <p>새 탭을 만들거나 .md 파일을 여세요.</p>
      <p className="empty-actions">
        <button className="primary-btn" onClick={onNewFile}>
          새 탭
        </button>
        <button className="secondary-btn" onClick={onOpenFile}>
          파일 열기
        </button>
      </p>
      {isDesktop && <p className="hint">Windows 탐색기에서 폴더나 .md 파일을 이 창으로 끌어와도 됩니다.</p>}
      {!isDesktop && <p className="hint">브라우저에서 실행 중이라 실제 디스크 대신 데모 폴더를 보여줍니다.</p>}
      <p className="hint">
        <kbd>Ctrl</kbd>+<kbd>N</kbd> 새 파일 · <kbd>Ctrl</kbd>+<kbd>O</kbd> 열기 · <kbd>Ctrl</kbd>+<kbd>S</kbd> 저장 ·{' '}
        <kbd>Ctrl</kbd>+<kbd>1</kbd>/<kbd>2</kbd>/<kbd>3</kbd> 모드 · <kbd>Ctrl</kbd>+<kbd>\</kbd> 화면 나누기 ·{' '}
        <kbd>Ctrl</kbd>+<kbd>B</kbd> 폴더 탐색기
      </p>
    </div>
  );
}

const stripExt = (name: string) => name.replace(/\.(md|markdown)$/i, '');
const countWords = (text: string) => (text.trim() ? text.trim().split(/\s+/).length : 0);

/**
 * Word count for the status bar, recounted 250 ms after typing stops: counting a
 * large document on every keystroke would cost more than the 16 ms typing budget.
 */
function WordCount({ text }: { text: string }) {
  const [count, setCount] = useState(() => countWords(text));
  useEffect(() => {
    const t = setTimeout(() => setCount(countWords(text)), 250);
    return () => clearTimeout(t);
  }, [text]);
  return <span>{count.toLocaleString()} 단어</span>;
}
