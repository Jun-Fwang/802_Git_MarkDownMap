import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { baseName, fileSystem, isDesktop } from '../core/fs';
import { classifyDropped } from '../core/fs/drop';
import { Explorer } from './explorer/Explorer';
import { SidebarResizer } from './explorer/SidebarResizer';
import { useSidebarWidth } from './explorer/sidebarWidth';
import { isTextInput } from './dom';
import { THEME_LABEL, type ThemePref } from './theme';
import { Icon } from './Icon';
import { TabBar } from './TabBar';
import { EditorView, type EditorHandle } from './modes/EditorView';
import { MindMapView } from './modes/MindMapView';
import { newMindMapViewState, type MindMapViewState } from './modes/mindMapViewState';
import type { EditFlushHandle } from './modes/BlockList';
import { PreviewView } from './modes/PreviewView';
import { MODES, type Mode } from './modes/modes';
import type { TextEdit } from '../core/treeOps/treeOps';
import { confirmDiscard, guardWindowClose, listenFileDrop, setWindowTitle } from './platform';

/**
 * An open document (one tab). `text` is the single source of truth that every mode
 * shows. `path` is null for a new, never-saved document (`untitled` is its name);
 * `id` is fixed for the tab's life (Save As keeps it), so its views and undo history
 * are kept until the tab is closed.
 */
type Doc = { id: number; path: string | null; untitled?: string } & (
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ok'; text: string; savedText: string; saveError?: string }
);

const UNTITLED = '제목 없음.md';

const LAST_FOLDER_KEY = 'markdownmap.lastFolder';
const LAST_FILE_KEY = 'markdownmap.lastFile';
/** Open tabs and the active one: {"files": [...paths], "active": path | null}. */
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

/** Puts `item` right after the tab `afterId` (at the end when there is none). */
function insertAfter(list: Doc[], afterId: number | null, item: Doc): Doc[] {
  const i = list.findIndex((d) => d.id === afterId);
  return i < 0 ? [...list, item] : [...list.slice(0, i + 1), item, ...list.slice(i + 1)];
}

/** Moves the item at `from` to index `to`. */
function move<T>(list: T[], from: number, to: number): T[] {
  const next = list.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/** The saved tab session; an older version only remembered the last file. */
function readSession(raw: string | null, lastFile: string | null): { files: string[]; active: string | null } {
  try {
    const parsed = JSON.parse(raw ?? '') as { files?: unknown; active?: unknown };
    const files = Array.isArray(parsed.files) ? parsed.files.filter((f): f is string => typeof f === 'string') : [];
    return { files, active: typeof parsed.active === 'string' ? parsed.active : null };
  } catch {
    return { files: lastFile ? [lastFile] : [], active: lastFile };
  }
}

interface WorkspaceProps {
  mode: Mode;
  onModeChange: (mode: Mode) => void;
  explorerVisible: boolean;
  onToggleExplorer: () => void;
  theme: ThemePref;
  onCycleTheme: () => void;
  dark: boolean;
}

export function Workspace({
  mode,
  onModeChange,
  explorerVisible,
  onToggleExplorer,
  theme,
  onCycleTheme,
  dark,
}: WorkspaceProps) {
  const [rootPath, setRootPath] = useState<string | null>(null);
  /** Open documents in tab order (PRD C-11). */
  const [docs, setDocs] = useState<Doc[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const doc = docs.find((d) => d.id === activeId) ?? null;
  const nextDocId = useRef(1);
  const untitledCount = useRef(0);
  const [explorerVersion, setExplorerVersion] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useSidebarWidth();

  const dirty = doc ? isDirty(doc) : false;
  const fileName = doc ? docName(doc) : null;

  // Every open document has its own editor, kept mounted so each keeps its undo
  // history; the preview / mind map show the active one and may hold an unfinished edit.
  const editorHandles = useRef(new Map<number, EditorHandle>());
  const modeHandle = useRef<EditFlushHandle>(null);
  /** Per document: source offset the user is looking at, kept across mode and tab switches (PRD C-3). */
  const anchors = useRef(new Map<number, number>());
  /** Per document: mind-map collapsed nodes / preview panels (kept across mode and tab switches). */
  const mindMapStates = useRef(new Map<number, MindMapViewState>());
  const docsRef = useRef(docs);
  const activeRef = useRef(activeId);
  const modeRef = useRef(mode);
  useEffect(() => {
    docsRef.current = docs;
    activeRef.current = activeId;
    modeRef.current = mode;
  });

  const editorOf = useCallback((id: number | null) => (id === null ? undefined : editorHandles.current.get(id)), []);
  /** Whether a document differs from the file (the editor may be ahead of the reported text). */
  const hasUnsaved = useCallback(
    (d: Doc) => d.status === 'ok' && (editorHandles.current.get(d.id)?.getText() ?? d.text) !== d.savedText,
    [],
  );
  /** Ends an in-progress preview / mind-map edit (it belongs to the active document). */
  const flushModeEdit = useCallback(() => modeHandle.current?.flush(), []);

  useEffect(
    () =>
      guardWindowClose(
        () => {
          flushModeEdit();
          return docsRef.current.some(hasUnsaved);
        },
        () => docsRef.current.filter(hasUnsaved).map(docName).join("', '"),
      ),
    [flushModeEdit, hasUnsaved],
  );

  /** Shows another tab, keeping where the current one was being read. */
  const activate = useCallback(
    (id: number) => {
      const current = activeRef.current;
      if (id === current) return;
      flushModeEdit();
      const editor = editorOf(current);
      // A large document's last keystrokes may not be reported yet.
      editor?.flushChange();
      if (current !== null && modeRef.current === 'editor' && editor) anchors.current.set(current, editor.getAnchor());
      activeRef.current = id;
      setActiveId(id);
    },
    [flushModeEdit, editorOf],
  );

  // Keep the reading position when switching modes.
  const prevMode = useRef(mode);
  useLayoutEffect(() => {
    const prev = prevMode.current;
    prevMode.current = mode;
    if (prev === mode) return;
    const id = activeRef.current;
    const editor = editorOf(id);
    // The other views need the editor's last keystrokes.
    editor?.flushChange();
    if (id === null || !editor) return;
    if (prev === 'editor') anchors.current.set(id, editor.getAnchor());
    if (mode === 'editor') editor.reveal(anchors.current.get(id) ?? 0);
  }, [mode, editorOf]);
  // Read by a newly shown view before this component's layout effect has run,
  // so it asks the editor directly when the editor was the previous mode.
  const getInitialAnchor = useCallback(() => {
    const id = activeRef.current;
    if (id === null) return 0;
    const saved = anchors.current.get(id) ?? 0;
    return prevMode.current === 'editor' ? (editorOf(id)?.getAnchor() ?? saved) : saved;
  }, [editorOf]);
  const onAnchorChange = useCallback((offset: number) => {
    if (activeRef.current !== null) anchors.current.set(activeRef.current, offset);
  }, []);

  useEffect(() => {
    setWindowTitle(fileName ? `${fileName}${dirty ? ' *' : ''} — MarkDownMap` : 'MarkDownMap');
  }, [fileName, dirty]);

  const openFolder = async () => {
    const picked = await fileSystem.pickFolder();
    if (picked) setRootPath(picked);
  };

  /** Opens a file in a new tab right of the active one, or shows its tab if it is open already. */
  const openFile = async (path: string) => {
    const open = docsRef.current.find((d) => d.path === path);
    if (open) return activate(open.id);
    const id = nextDocId.current++;
    const tab: Doc = { id, path, status: 'loading' };
    docsRef.current = insertAfter(docsRef.current, activeRef.current, tab);
    setDocs(docsRef.current);
    activate(id);
    let loaded: Doc;
    try {
      const text = await fileSystem.readTextFile(path);
      loaded = { id, path, status: 'ok', text, savedText: text };
    } catch (err) {
      loaded = { id, path, status: 'error', message: String(err) };
    }
    // The tab may have been closed while reading.
    setDocs((prev) => prev.map((d) => (d.id === id ? loaded : d)));
  };

  /** Ctrl+N: an empty, untitled document in a new tab (saved with Save As). */
  const newFile = () => {
    const id = nextDocId.current++;
    const n = ++untitledCount.current;
    const untitled = n === 1 ? UNTITLED : UNTITLED.replace(/\.md$/, ` ${n}.md`);
    docsRef.current = insertAfter(docsRef.current, activeRef.current, {
      id,
      path: null,
      untitled,
      status: 'ok',
      text: '',
      savedText: '',
    });
    setDocs(docsRef.current);
    activate(id);
    onModeChange('editor');
  };

  /** Closes a tab, asking first if it has unsaved changes. */
  const closeTab = async (id: number) => {
    if (id === activeRef.current) flushModeEdit();
    const target = docsRef.current.find((d) => d.id === id);
    if (!target) return;
    if (hasUnsaved(target) && !(await confirmDiscard(docName(target)))) return;
    const list = docsRef.current;
    const index = list.findIndex((d) => d.id === id);
    const rest = list.filter((d) => d.id !== id);
    if (id === activeRef.current) {
      // Like VS Code: the tab that takes its place (to the right), else the one to the left.
      const next = rest[Math.min(index, rest.length - 1)] ?? null;
      activeRef.current = next?.id ?? null;
      setActiveId(activeRef.current);
    }
    docsRef.current = rest;
    setDocs(rest);
    anchors.current.delete(id);
    mindMapStates.current.delete(id);
  };

  const cycleTab = (step: number) => {
    const list = docsRef.current;
    if (list.length < 2) return;
    const index = list.findIndex((d) => d.id === activeRef.current);
    activate(list[(index + step + list.length) % list.length].id);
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
  useEffect(() => {
    openFileRef.current = openFile;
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
        if (folder) setRootPath(folder);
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
      setDocs((prev) => prev.map((d) => (d.id === id && d.status === 'ok' ? { ...d, text, saveError: undefined } : d))),
    [],
  );
  /** An edit from the preview / mind map of document `id` (which may no longer be the active one). */
  const applyEditTo = useCallback((id: number, edit: TextEdit) => editorOf(id)?.applyEdit(edit), [editorOf]);

  /** Writes a document to `target` (its own path, or a new one for Save As). */
  const writeTo = useCallback(async (id: number, target: string, text: string) => {
    try {
      await fileSystem.writeTextFile(target, text);
      setDocs((prev) =>
        prev.map((d) => (d.id === id && d.status === 'ok' ? { ...d, path: target, savedText: text } : d)),
      );
      return true;
    } catch (err) {
      setDocs((prev) => prev.map((d) => (d.id === id && d.status === 'ok' ? { ...d, saveError: String(err) } : d)));
      return false;
    }
  }, []);

  /** Ctrl+Shift+S (and Ctrl+S on an untitled document). */
  const saveAs = useCallback(async () => {
    flushModeEdit();
    if (doc?.status !== 'ok') return;
    const text = editorOf(doc.id)?.getText() ?? doc.text;
    let target = await fileSystem.pickSavePath(docName(doc), doc.path ? parentDir(doc.path) : rootPath);
    if (!target) return;
    if (!/\.(md|markdown)$/i.test(target)) target += '.md';
    if (await writeTo(doc.id, target, text)) setExplorerVersion((v) => v + 1);
  }, [doc, rootPath, writeTo, flushModeEdit, editorOf]);

  const save = useCallback(async () => {
    flushModeEdit();
    if (doc?.status !== 'ok') return;
    if (!doc.path) return saveAs();
    const text = editorOf(doc.id)?.getText() ?? doc.text;
    if (text === doc.savedText) return;
    await writeTo(doc.id, doc.path, text);
  }, [doc, saveAs, writeTo, flushModeEdit, editorOf]);

  // ----- reopen the last folder and the open tabs on start (PRD C-7, C-11) -----
  useEffect(() => {
    if (rootPath) remember(LAST_FOLDER_KEY, rootPath);
  }, [rootPath]);
  const [restored, setRestored] = useState(false);
  const activePath = doc?.path ?? null;
  const session = JSON.stringify({
    files: docs.flatMap((d) => (d.path && d.status !== 'error' ? [d.path] : [])),
    active: activePath,
  });
  useEffect(() => {
    if (!restored) return; // keep the saved session until it has been read
    remember(OPEN_FILES_KEY, session);
    if (activePath) remember(LAST_FILE_KEY, activePath);
  }, [restored, session, activePath]);
  const activateRef = useRef(activate);
  useEffect(() => {
    activateRef.current = activate;
  });
  useEffect(() => {
    const folder = recall(LAST_FOLDER_KEY);
    const saved = readSession(recall(OPEN_FILES_KEY), recall(LAST_FILE_KEY));
    void (async () => {
      // Access granted in an earlier session is restored by the app shell; anything that
      // moved or is no longer allowed is skipped quietly.
      if (folder) {
        try {
          if (await fileSystem.isDirectory(folder)) setRootPath((current) => current ?? folder);
        } catch {
          forget(LAST_FOLDER_KEY);
        }
      }
      for (const file of saved.files) {
        try {
          if (!(await fileSystem.isDirectory(file))) await openFileRef.current(file);
        } catch {
          // moved, deleted or no longer allowed
        }
      }
      const active = docsRef.current.find((d) => d.path === saved.active);
      if (active) activateRef.current(active.id);
      setRestored(true);
    })();
  }, []);

  const newFileRef = useRef(newFile);
  const openFileDialogRef = useRef(openFileDialog);
  const closeTabRef = useRef(closeTab);
  const cycleTabRef = useRef(cycleTab);
  useEffect(() => {
    newFileRef.current = newFile;
    openFileDialogRef.current = openFileDialog;
    closeTabRef.current = closeTab;
    cycleTabRef.current = cycleTab;
  });

  // Ctrl+S saves from any mode. Outside the Editor, Ctrl+Z / Ctrl+Y (Ctrl+Shift+Z) use the
  // editor's history too, so there is one undo history for every mode (PRD C-5).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      // Ctrl+Tab / Ctrl+Shift+Tab: next / previous tab (PRD C-11)
      if (key === 'tab') {
        e.preventDefault();
        cycleTabRef.current(e.shiftKey ? -1 : 1);
        return;
      }
      // Ctrl+S save · Ctrl+Shift+S save as · Ctrl+N new · Ctrl+O open (PRD C-1) · Ctrl+W close tab (C-11)
      let command: (() => unknown) | null = null;
      if (key === 's') command = e.shiftKey ? saveAs : save;
      else if (key === 'n' && !e.shiftKey) command = newFileRef.current;
      else if (key === 'o' && !e.shiftKey) command = openFileDialogRef.current;
      else if (key === 'w' && !e.shiftKey) {
        const id = activeRef.current;
        if (id !== null) command = () => closeTabRef.current(id);
      }
      if (command) {
        e.preventDefault();
        void command();
        return;
      }
      if (mode === 'editor' || isTextInput(e.target)) return;
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        editorOf(activeRef.current)?.undo();
      } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
        e.preventDefault();
        editorOf(activeRef.current)?.redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [save, saveAs, mode, editorOf]);

  let mindMapState: MindMapViewState | null = null;
  if (doc && mode === 'mindmap') {
    mindMapState = mindMapStates.current.get(doc.id) ?? newMindMapViewState();
    mindMapStates.current.set(doc.id, mindMapState);
  }

  return (
    <div className="app">
      <header className="topbar">
        <button
          className={`icon-btn${explorerVisible ? ' active' : ''}`}
          onClick={onToggleExplorer}
          title={`탐색기 ${explorerVisible ? '숨기기' : '표시'} (Ctrl+B)`}
          aria-pressed={explorerVisible}
        >
          <Icon name="sidebar" />
        </button>
        <div className="file-menu">
          <button
            className={`icon-btn${menuOpen ? ' active' : ''}`}
            onClick={() => setMenuOpen((v) => !v)}
            title="파일"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
          >
            <Icon name="menu" />
          </button>
          {menuOpen && (
            <FileMenu
              onClose={() => setMenuOpen(false)}
              items={[
                ['새 파일', 'Ctrl+N', newFile],
                ['파일 열기…', 'Ctrl+O', openFileDialog],
                ['폴더 열기…', '', openFolder],
                null,
                ['저장', 'Ctrl+S', save, doc?.status !== 'ok'],
                ['다른 이름으로 저장…', 'Ctrl+Shift+S', saveAs, doc?.status !== 'ok'],
                null,
                ['탭 닫기', 'Ctrl+W', () => activeId !== null && closeTab(activeId), activeId === null],
              ]}
            />
          )}
        </div>
        <span className="topbar-title">
          {fileName ? (
            <>
              {fileName}
              {dirty && (
                <span className="dirty-dot" title="저장 안 됨">
                  {' '}
                  ●
                </span>
              )}
            </>
          ) : (
            'MarkDownMap'
          )}
        </span>
        <button
          className="icon-btn"
          onClick={onCycleTheme}
          title={`테마: ${THEME_LABEL[theme]} (클릭해서 바꾸기)`}
          aria-label={`테마: ${THEME_LABEL[theme]}`}
        >
          <Icon name={theme === 'system' ? 'theme-system' : theme === 'light' ? 'sun' : 'moon'} />
        </button>
        <div className="mode-switch" role="tablist" aria-label="보기 모드">
          {MODES.map((m) => (
            <button
              key={m.id}
              role="tab"
              aria-selected={mode === m.id}
              className={mode === m.id ? 'active' : undefined}
              onClick={() => onModeChange(m.id)}
              title={`${m.label} (Ctrl+${m.key})`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </header>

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
        {/* Hidden, not unmounted: expanded folders survive Ctrl+B. */}
        <Explorer
          key={rootPath ?? ''}
          hidden={!explorerVisible}
          rootPath={rootPath}
          selectedPath={doc?.path ?? null}
          onOpenFolder={openFolder}
          onSelectFile={openFile}
          version={explorerVersion}
        />
        <section className="document">
          {docs.length > 0 && (
            <TabBar
              tabs={docs.map((d) => ({ id: d.id, name: docName(d), path: d.path, dirty: isDirty(d) }))}
              activeId={activeId}
              onActivate={activate}
              onClose={(id) => void closeTab(id)}
              onReorder={(from, to) => {
                docsRef.current = move(docsRef.current, from, to);
                setDocs(docsRef.current);
              }}
            />
          )}
          <div className="document-body">
            {/* One editor per open document, keyed by its id: each keeps its own undo history. */}
            {docs.map((d) =>
              d.status === 'ok' ? (
                <EditorView
                  key={`editor:${d.id}`}
                  initialText={d.text}
                  onChange={(text) => onTextChange(d.id, text)}
                  hidden={mode !== 'editor' || d.id !== activeId}
                  active={d.id === activeId}
                  handle={(h: EditorHandle | null) => {
                    if (h) editorHandles.current.set(d.id, h);
                    else editorHandles.current.delete(d.id);
                  }}
                />
              ) : null,
            )}
            {doc?.status === 'ok' ? (
              <>
                {mode === 'preview' && (
                  <PreviewView
                    key={`preview:${doc.id}`}
                    text={doc.text}
                    onEdit={(edit) => applyEditTo(doc.id, edit)}
                    getInitialAnchor={getInitialAnchor}
                    onAnchorChange={onAnchorChange}
                    handle={modeHandle}
                  />
                )}
                {mode === 'mindmap' && mindMapState && (
                  <MindMapView
                    key={`mindmap:${doc.id}`}
                    text={doc.text}
                    fileName={stripExt(fileName!)}
                    onEdit={(edit) => applyEditTo(doc.id, edit)}
                    getInitialAnchor={getInitialAnchor}
                    onAnchorChange={onAnchorChange}
                    handle={modeHandle}
                    dark={dark}
                    viewState={mindMapState}
                  />
                )}
              </>
            ) : doc?.status === 'loading' ? (
              <div className="document-note">불러오는 중…</div>
            ) : doc?.status === 'error' ? (
              <div className="document-note error">파일을 읽을 수 없습니다: {doc.message}</div>
            ) : (
              <div className="document-empty">
                <h1>MarkDownMap</h1>
                <p>왼쪽 탐색기에서 폴더를 열고 .md 파일을 선택하세요.</p>
                <p className="empty-actions">
                  <button className="primary-btn" onClick={newFile}>
                    새 파일
                  </button>
                  <button className="secondary-btn" onClick={openFileDialog}>
                    파일 열기
                  </button>
                </p>
                {isDesktop && <p className="hint">Windows 탐색기에서 폴더나 .md 파일을 이 창으로 끌어와도 됩니다.</p>}
                {!isDesktop && (
                  <p className="hint">브라우저에서 실행 중이라 실제 디스크 대신 데모 폴더를 보여줍니다.</p>
                )}
                <p className="hint">
                  <kbd>Ctrl</kbd>+<kbd>N</kbd> 새 파일 · <kbd>Ctrl</kbd>+<kbd>O</kbd> 열기 · <kbd>Ctrl</kbd>+
                  <kbd>S</kbd> 저장 · <kbd>Ctrl</kbd>+<kbd>1</kbd>/<kbd>2</kbd>/<kbd>3</kbd> 모드 · <kbd>Ctrl</kbd>+
                  <kbd>B</kbd> 탐색기
                </p>
              </div>
            )}
          </div>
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
        <span className="status-mode">{MODES.find((m) => m.id === mode)!.label}</span>
      </footer>
    </div>
  );
}

type MenuItem = [label: string, shortcut: string, run: () => unknown, disabled?: boolean] | null;

/** Small dropdown for file commands; closes on choice, Esc or a click outside. */
function FileMenu({ items, onClose }: { items: MenuItem[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.parentElement?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);
  return (
    <div className="menu" role="menu" ref={ref}>
      {items.map((item, i) =>
        item ? (
          <button
            key={item[0]}
            role="menuitem"
            disabled={item[3]}
            onClick={() => {
              onClose();
              void item[2]();
            }}
          >
            <span>{item[0]}</span>
            {item[1] && <kbd>{item[1]}</kbd>}
          </button>
        ) : (
          <hr key={`sep-${i}`} />
        ),
      )}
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
