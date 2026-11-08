import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { baseName, fileSystem, isDesktop } from '../core/fs';
import { classifyDropped } from '../core/fs/drop';
import { Explorer } from './explorer/Explorer';
import { isTextInput } from './dom';
import { THEME_LABEL, type ThemePref } from './theme';
import { Icon } from './Icon';
import { EditorView, type EditorHandle } from './modes/EditorView';
import { MindMapView } from './modes/MindMapView';
import type { EditFlushHandle } from './modes/BlockList';
import { PreviewView } from './modes/PreviewView';
import { MODES, type Mode } from './modes/modes';
import type { TextEdit } from '../core/treeOps/treeOps';
import { confirmDiscard, guardWindowClose, listenFileDrop, setWindowTitle } from './platform';

/** The open document. `text` is the single source of truth that every mode shows. */
type Doc =
  | { status: 'loading'; path: string }
  | { status: 'error'; path: string; message: string }
  | { status: 'ok'; path: string; text: string; savedText: string; saveError?: string };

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

  const dirty = doc?.status === 'ok' && doc.text !== doc.savedText;
  const fileName = doc ? baseName(doc.path) : null;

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
        return current ? baseName(current.path) : '';
      }),
    [flushAndCheckDirty],
  );

  // Keep the reading position when switching modes.
  const prevMode = useRef(mode);
  useLayoutEffect(() => {
    const prev = prevMode.current;
    prevMode.current = mode;
    if (prev === mode) return;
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
    setDoc({ status: 'loading', path });
    try {
      const text = await fileSystem.readTextFile(path);
      // Ignore a slow read that finished after the user already picked another file.
      if (latestRequest.current === path) setDoc({ status: 'ok', path, text, savedText: text });
    } catch (err) {
      if (latestRequest.current === path) setDoc({ status: 'error', path, message: String(err) });
    }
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

  const save = useCallback(async () => {
    modeHandle.current?.flush();
    if (doc?.status !== 'ok') return;
    const { path } = doc;
    const text = editorHandle.current?.getText() ?? doc.text;
    if (text === doc.savedText) return;
    try {
      await fileSystem.writeTextFile(path, text);
      setDoc((prev) => (prev?.status === 'ok' && prev.path === path ? { ...prev, savedText: text } : prev));
    } catch (err) {
      setDoc((prev) => (prev?.status === 'ok' && prev.path === path ? { ...prev, saveError: String(err) } : prev));
    }
  }, [doc]);

  // Ctrl+S saves from any mode. Outside the Editor, Ctrl+Z / Ctrl+Y (Ctrl+Shift+Z) use the
  // editor's history too, so there is one undo history for every mode (PRD C-5).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === 's' && !e.shiftKey) {
        e.preventDefault();
        void save();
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
  }, [save, mode]);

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

      <div className={`workspace${explorerVisible ? '' : ' explorer-hidden'}`}>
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
        />
        <section className="document">
          {doc?.status === 'ok' ? (
            <>
              {/* Keyed by path: a new file gets a fresh editor (and undo history). */}
              <EditorView
                key={`editor:${doc.path}`}
                initialText={doc.text}
                onChange={onTextChange}
                hidden={mode !== 'editor'}
                handle={editorHandle}
              />
              {mode === 'preview' && (
                <PreviewView
                  key={`preview:${doc.path}`}
                  text={doc.text}
                  onEdit={applyEdit}
                  getInitialAnchor={getInitialAnchor}
                  onAnchorChange={onAnchorChange}
                  handle={modeHandle}
                />
              )}
              {mode === 'mindmap' && (
                <MindMapView
                  key={`mindmap:${doc.path}`}
                  text={doc.text}
                  fileName={stripExt(fileName!)}
                  onEdit={applyEdit}
                  getInitialAnchor={getInitialAnchor}
                  onAnchorChange={onAnchorChange}
                  handle={modeHandle}
                  dark={dark}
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
              {isDesktop && <p className="hint">Windows 탐색기에서 폴더나 .md 파일을 이 창으로 끌어와도 됩니다.</p>}
              {!isDesktop && <p className="hint">브라우저에서 실행 중이라 실제 디스크 대신 데모 폴더를 보여줍니다.</p>}
              <p className="hint">
                <kbd>Ctrl</kbd>+<kbd>1</kbd>/<kbd>2</kbd>/<kbd>3</kbd> 모드 전환 · <kbd>Ctrl</kbd>+<kbd>S</kbd> 저장 ·{' '}
                <kbd>Ctrl</kbd>+<kbd>B</kbd> 탐색기
              </p>
            </div>
          )}
        </section>
      </div>

      <footer className="statusbar">
        {doc?.status === 'ok' ? (
          <>
            <span title={doc.path}>{fileName}</span>
            {doc.saveError ? (
              <span className="status-error" title={doc.saveError}>
                저장 실패
              </span>
            ) : (
              <span>{dirty ? '저장 안 됨' : '저장됨'}</span>
            )}
            <span>{countWords(doc.text).toLocaleString()} 단어</span>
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

const stripExt = (name: string) => name.replace(/\.(md|markdown)$/i, '');
const countWords = (text: string) => (text.trim() ? text.trim().split(/\s+/).length : 0);
