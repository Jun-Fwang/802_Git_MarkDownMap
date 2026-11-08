import { useCallback, useEffect, useRef, useState } from 'react';
import { baseName, fileSystem, isDesktop } from '../core/fs';
import { Explorer } from './explorer/Explorer';
import { Icon } from './Icon';
import { EditorView } from './modes/EditorView';
import { MindMapView } from './modes/MindMapView';
import { PreviewView } from './modes/PreviewView';
import { MODES, type Mode } from './modes/modes';
import { confirmDiscard, guardWindowClose, setWindowTitle } from './platform';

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
}

export function Workspace({ mode, onModeChange, explorerVisible, onToggleExplorer }: WorkspaceProps) {
  const [rootPath, setRootPath] = useState<string | null>(null);
  const [doc, setDoc] = useState<Doc | null>(null);
  const latestRequest = useRef<string | null>(null);

  const dirty = doc?.status === 'ok' && doc.text !== doc.savedText;
  const fileName = doc ? baseName(doc.path) : null;

  // Read by the window-close guard, which is registered once.
  const dirtyRef = useRef(false);
  const fileNameRef = useRef('');
  useEffect(() => {
    dirtyRef.current = dirty;
    fileNameRef.current = fileName ?? '';
  }, [dirty, fileName]);
  useEffect(
    () =>
      guardWindowClose(
        () => dirtyRef.current,
        () => fileNameRef.current,
      ),
    [],
  );

  useEffect(() => {
    setWindowTitle(fileName ? `${fileName}${dirty ? ' *' : ''} — MarkDownMap` : 'MarkDownMap');
  }, [fileName, dirty]);

  const openFolder = async () => {
    const picked = await fileSystem.pickFolder();
    if (picked) setRootPath(picked);
  };

  const openFile = async (path: string) => {
    if (path === doc?.path) return;
    if (dirty && !(await confirmDiscard(fileName!))) return;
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

  const onTextChange = useCallback(
    (text: string) => setDoc((prev) => (prev?.status === 'ok' ? { ...prev, text, saveError: undefined } : prev)),
    [],
  );

  const save = useCallback(async () => {
    if (doc?.status !== 'ok' || doc.text === doc.savedText) return;
    const { path, text } = doc;
    try {
      await fileSystem.writeTextFile(path, text);
      setDoc((prev) => (prev?.status === 'ok' && prev.path === path ? { ...prev, savedText: text } : prev));
    } catch (err) {
      setDoc((prev) => (prev?.status === 'ok' && prev.path === path ? { ...prev, saveError: String(err) } : prev));
    }
  }, [doc]);

  // Ctrl+S saves from any mode.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void save();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [save]);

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
              <EditorView key={doc.path} initialText={doc.text} onChange={onTextChange} hidden={mode !== 'editor'} />
              {mode === 'preview' && <PreviewView text={doc.text} />}
              {mode === 'mindmap' && <MindMapView key={doc.path} text={doc.text} fileName={stripExt(fileName!)} />}
            </>
          ) : doc?.status === 'loading' ? (
            <div className="document-note">불러오는 중…</div>
          ) : doc?.status === 'error' ? (
            <div className="document-note error">파일을 읽을 수 없습니다: {doc.message}</div>
          ) : (
            <div className="document-empty">
              <h1>MarkDownMap</h1>
              <p>왼쪽 탐색기에서 폴더를 열고 .md 파일을 선택하세요.</p>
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
        <span className="status-mode">{MODES.find((m) => m.id === mode)!.label}</span>
      </footer>
    </div>
  );
}

const stripExt = (name: string) => name.replace(/\.(md|markdown)$/i, '');
const countWords = (text: string) => (text.trim() ? text.trim().split(/\s+/).length : 0);
