import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { baseName, fileSystem, isDesktop } from '../core/fs';
import { classifyDropped } from '../core/fs/drop';
import { Explorer } from './explorer/Explorer';
import { SidebarResizer } from './explorer/SidebarResizer';
import { useSidebarWidth } from './explorer/sidebarWidth';
import { isTextInput } from './dom';
import { THEME_LABEL, type ThemePref } from './theme';
import { Icon } from './Icon';
import { EditorView, type EditorHandle } from './modes/EditorView';
import { MindMapView } from './modes/MindMapView';
import { newMindMapViewState } from './modes/mindMapViewState';
import type { EditFlushHandle } from './modes/BlockList';
import { PreviewView } from './modes/PreviewView';
import { MODES, type Mode } from './modes/modes';
import type { TextEdit } from '../core/treeOps/treeOps';
import { confirmDiscard, guardWindowClose, listenFileDrop, setWindowTitle } from './platform';

/**
 * The open document. `text` is the single source of truth that every mode shows.
 * `path` is null for a new, never-saved document; `id` changes for every opened
 * document (not on Save As), so views and undo history start fresh only then.
 */
type Doc = { id: number; path: string | null } & (
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ok'; text: string; savedText: string; saveError?: string }
);

const UNTITLED = '제목 없음.md';

const LAST_FOLDER_KEY = 'markdownmap.lastFolder';
const LAST_FILE_KEY = 'markdownmap.lastFile';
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
  const [doc, setDoc] = useState<Doc | null>(null);
  const latestRequest = useRef<string | null>(null);
  const nextDocId = useRef(1);
  const [explorerVersion, setExplorerVersion] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  // Mind-map collapsed nodes / preview panels for the open document (survive mode switches).
  const mindMapViewState = useMemo(newMindMapViewState, [doc?.id]);
  const [sidebarWidth, setSidebarWidth] = useSidebarWidth();

  const dirty = doc?.status === 'ok' && doc.text !== doc.savedText;
  const fileName = doc ? (doc.path ? baseName(doc.path) : UNTITLED) : null;

  // The editor holds the live text; the preview may hold an unfinished block edit.
  const editorHandle = useRef<EditorHandle>(null);
  const modeHandle = useRef<EditFlushHandle>(null);
  /** Source offset the user is looking at, carried across mode switches (PRD C-3). */
  const anchorRef = useRef(0);
  const docRef = useRef(doc);
  useEffect(() => {
    docRef.current = doc;
  }, [doc]);

  /** Finishes any in-progress edit and tells whether the file has unsaved changes. */
  const flushAndCheckDirty = useCallback(() => {
    modeHandle.current?.flush();
    const current = docRef.current;
    if (current?.status !== 'ok') return false;
    return (editorHandle.current?.getText() ?? current.text) !== current.savedText;
  }, []);

  useEffect(
    () =>
      guardWindowClose(flushAndCheckDirty, () => {
        const current = docRef.current;
        return current ? (current.path ? baseName(current.path) : UNTITLED) : '';
      }),
    [flushAndCheckDirty],
  );

  // Keep the reading position when switching modes.
  const prevMode = useRef(mode);
  useLayoutEffect(() => {
    const prev = prevMode.current;
    prevMode.current = mode;
    if (prev === mode) return;
    // A large document's last keystrokes may not be reported yet; the other views need them.
    editorHandle.current?.flushChange();
    if (prev === 'editor') anchorRef.current = editorHandle.current?.getAnchor() ?? anchorRef.current;
    if (mode === 'editor') editorHandle.current?.reveal(anchorRef.current);
  }, [mode]);
  // Read by a newly shown view before this component's layout effect has run,
  // so it asks the editor directly when the editor was the previous mode.
  const getInitialAnchor = useCallback(
    () =>
      prevMode.current === 'editor' ? (editorHandle.current?.getAnchor() ?? anchorRef.current) : anchorRef.current,
    [],
  );
  const onAnchorChange = useCallback((offset: number) => {
    anchorRef.current = offset;
  }, []);
  const applyEdit = useCallback((edit: TextEdit) => editorHandle.current?.applyEdit(edit), []);

  useEffect(() => {
    setWindowTitle(fileName ? `${fileName}${dirty ? ' *' : ''} — MarkDownMap` : 'MarkDownMap');
  }, [fileName, dirty]);

  const openFolder = async () => {
    const picked = await fileSystem.pickFolder();
    if (picked) setRootPath(picked);
  };

  const openFile = async (path: string) => {
    if (path === doc?.path) return;
    if (flushAndCheckDirty() && !(await confirmDiscard(fileName!))) return;
    anchorRef.current = 0;
    latestRequest.current = path;
    const id = nextDocId.current++;
    setDoc({ id, path, status: 'loading' });
    try {
      const text = await fileSystem.readTextFile(path);
      // Ignore a slow read that finished after the user already picked another file.
      if (latestRequest.current === path) setDoc({ id, path, status: 'ok', text, savedText: text });
    } catch (err) {
      if (latestRequest.current === path) setDoc({ id, path, status: 'error', message: String(err) });
    }
  };

  /** Ctrl+N: an empty, untitled document (saved with Save As). */
  const newFile = async () => {
    if (flushAndCheckDirty() && !(await confirmDiscard(fileName!))) return;
    anchorRef.current = 0;
    latestRequest.current = null;
    setDoc({ id: nextDocId.current++, path: null, status: 'ok', text: '', savedText: '' });
    onModeChange('editor');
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
    (text: string) => setDoc((prev) => (prev?.status === 'ok' ? { ...prev, text, saveError: undefined } : prev)),
    [],
  );

  /** Writes the document to `target` (its own path, or a new one for Save As). */
  const writeTo = useCallback(async (id: number, target: string, text: string) => {
    try {
      await fileSystem.writeTextFile(target, text);
      setDoc((prev) => (prev?.status === 'ok' && prev.id === id ? { ...prev, path: target, savedText: text } : prev));
      return true;
    } catch (err) {
      setDoc((prev) => (prev?.status === 'ok' && prev.id === id ? { ...prev, saveError: String(err) } : prev));
      return false;
    }
  }, []);

  /** Ctrl+Shift+S (and Ctrl+S on an untitled document). */
  const saveAs = useCallback(async () => {
    modeHandle.current?.flush();
    if (doc?.status !== 'ok') return;
    const text = editorHandle.current?.getText() ?? doc.text;
    let target = await fileSystem.pickSavePath(
      doc.path ? baseName(doc.path) : UNTITLED,
      doc.path ? parentDir(doc.path) : rootPath,
    );
    if (!target) return;
    if (!/\.(md|markdown)$/i.test(target)) target += '.md';
    if (await writeTo(doc.id, target, text)) setExplorerVersion((v) => v + 1);
  }, [doc, rootPath, writeTo]);

  const save = useCallback(async () => {
    modeHandle.current?.flush();
    if (doc?.status !== 'ok') return;
    if (!doc.path) return saveAs();
    const text = editorHandle.current?.getText() ?? doc.text;
    if (text === doc.savedText) return;
    await writeTo(doc.id, doc.path, text);
  }, [doc, saveAs, writeTo]);

  // ----- reopen the last folder and file on start (PRD C-7) -----
  useEffect(() => {
    if (rootPath) remember(LAST_FOLDER_KEY, rootPath);
  }, [rootPath]);
  const savedPath = doc?.status === 'ok' ? doc.path : null;
  useEffect(() => {
    if (savedPath) remember(LAST_FILE_KEY, savedPath);
  }, [savedPath]);
  useEffect(() => {
    const folder = recall(LAST_FOLDER_KEY);
    const file = recall(LAST_FILE_KEY);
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
      if (file) {
        try {
          if (!(await fileSystem.isDirectory(file)) && !docRef.current) await openFileRef.current(file);
        } catch {
          forget(LAST_FILE_KEY);
        }
      }
    })();
  }, []);

  const newFileRef = useRef(newFile);
  const openFileDialogRef = useRef(openFileDialog);
  useEffect(() => {
    newFileRef.current = newFile;
    openFileDialogRef.current = openFileDialog;
  });

  // Ctrl+S saves from any mode. Outside the Editor, Ctrl+Z / Ctrl+Y (Ctrl+Shift+Z) use the
  // editor's history too, so there is one undo history for every mode (PRD C-5).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      // Ctrl+S save · Ctrl+Shift+S save as · Ctrl+N new · Ctrl+O open (PRD C-1)
      let command: (() => unknown) | null = null;
      if (key === 's') command = e.shiftKey ? saveAs : save;
      else if (key === 'n' && !e.shiftKey) command = newFileRef.current;
      else if (key === 'o' && !e.shiftKey) command = openFileDialogRef.current;
      if (command) {
        e.preventDefault();
        void command();
        return;
      }
      if (mode === 'editor' || isTextInput(e.target)) return;
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        editorHandle.current?.undo();
      } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
        e.preventDefault();
        editorHandle.current?.redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [save, saveAs, mode]);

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
              <span>폴더 → 탐색기에서 열기 · .md 파일 → 편집기에서 열기</span>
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
          {doc?.status === 'ok' ? (
            <>
              {/* Keyed by document id: another file gets a fresh editor and undo history; Save As keeps them. */}
              <EditorView
                key={`editor:${doc.id}`}
                initialText={doc.text}
                onChange={onTextChange}
                hidden={mode !== 'editor'}
                handle={editorHandle}
              />
              {mode === 'preview' && (
                <PreviewView
                  key={`preview:${doc.id}`}
                  text={doc.text}
                  onEdit={applyEdit}
                  getInitialAnchor={getInitialAnchor}
                  onAnchorChange={onAnchorChange}
                  handle={modeHandle}
                />
              )}
              {mode === 'mindmap' && (
                <MindMapView
                  key={`mindmap:${doc.id}`}
                  text={doc.text}
                  fileName={stripExt(fileName!)}
                  onEdit={applyEdit}
                  getInitialAnchor={getInitialAnchor}
                  onAnchorChange={onAnchorChange}
                  handle={modeHandle}
                  dark={dark}
                  viewState={mindMapViewState}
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
              {!isDesktop && <p className="hint">브라우저에서 실행 중이라 실제 디스크 대신 데모 폴더를 보여줍니다.</p>}
              <p className="hint">
                <kbd>Ctrl</kbd>+<kbd>N</kbd> 새 파일 · <kbd>Ctrl</kbd>+<kbd>O</kbd> 열기 · <kbd>Ctrl</kbd>+<kbd>S</kbd>{' '}
                저장 · <kbd>Ctrl</kbd>+<kbd>1</kbd>/<kbd>2</kbd>/<kbd>3</kbd> 모드 · <kbd>Ctrl</kbd>+<kbd>B</kbd> 탐색기
              </p>
            </div>
          )}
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
