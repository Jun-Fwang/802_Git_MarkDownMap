import { useRef, useState } from 'react';
import { baseName, fileSystem, isDesktop } from '../core/fs';
import { Explorer } from './explorer/Explorer';

type OpenFile =
  | { status: 'loading'; path: string }
  | { status: 'ok'; path: string; content: string }
  | { status: 'error'; path: string; message: string };

/**
 * Explorer + the current document. Until Phase 1 brings the real Editor mode,
 * the document is shown as read-only source text.
 */
export function Workspace({ explorerVisible }: { explorerVisible: boolean }) {
  const [rootPath, setRootPath] = useState<string | null>(null);
  const [file, setFile] = useState<OpenFile | null>(null);
  const latestRequest = useRef<string | null>(null);

  const openFolder = async () => {
    const picked = await fileSystem.pickFolder();
    if (picked) setRootPath(picked);
  };

  const openFile = async (path: string) => {
    latestRequest.current = path;
    setFile({ status: 'loading', path });
    try {
      const content = await fileSystem.readTextFile(path);
      // Ignore a slow read that finished after the user already clicked another file.
      if (latestRequest.current === path) setFile({ status: 'ok', path, content });
    } catch (err) {
      if (latestRequest.current === path) setFile({ status: 'error', path, message: String(err) });
    }
  };

  return (
    <div className={`workspace${explorerVisible ? '' : ' explorer-hidden'}`}>
      {/* Hidden, not unmounted: expanded folders survive Ctrl+B. */}
      <Explorer
        key={rootPath ?? ''}
        hidden={!explorerVisible}
        rootPath={rootPath}
        selectedPath={file?.path ?? null}
        onOpenFolder={openFolder}
        onSelectFile={openFile}
      />
      <section className="document">
        {file ? (
          <>
            <div className="document-header" title={file.path}>
              {baseName(file.path)}
              <span className="document-path">{file.path}</span>
            </div>
            {file.status === 'loading' && <div className="document-note">불러오는 중…</div>}
            {file.status === 'error' && (
              <div className="document-note error">파일을 읽을 수 없습니다: {file.message}</div>
            )}
            {file.status === 'ok' && <pre className="document-source">{file.content}</pre>}
          </>
        ) : (
          <div className="document-empty">
            <h1>MarkDownMap</h1>
            <p>왼쪽 탐색기에서 폴더를 열고 .md 파일을 선택하세요.</p>
            {!isDesktop && <p className="hint">브라우저에서 실행 중이라 실제 디스크 대신 데모 폴더를 보여줍니다.</p>}
            <p className="hint">
              <kbd>Ctrl</kbd>+<kbd>B</kbd> 탐색기 표시/숨기기
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
