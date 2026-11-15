import { useCallback, useEffect, useRef, useState } from 'react';
import { joinPath, parentPath } from '../../core/fs/paths';
import { baseName, fileSystem, type FsEntry } from '../../core/fs';
import { isMarkdownFile, normalizeNewFileName, sortEntries } from '../../core/explorer/entries';
import { Icon } from '../Icon';

type Listing = { status: 'ok'; entries: FsEntry[] } | { status: 'error'; message: string };

async function readListing(path: string): Promise<Listing> {
  try {
    return { status: 'ok', entries: sortEntries(await fileSystem.readDir(path)) };
  } catch (err) {
    return { status: 'error', message: String(err) };
  }
}

interface ExplorerProps {
  hidden: boolean;
  rootPath: string | null;
  selectedPath: string | null;
  onOpenFolder: () => void;
  /** Make the folder above the open one the explorer's top (PRD C-13). */
  onGoUp: () => void;
  /** Folders shown expanded when this root opens (the folder we came up from). */
  initialExpanded?: readonly string[];
  onSelectFile: (path: string) => void;
  /** Bump to re-read the open folders (e.g. after a file was saved into the tree). */
  version: number;
}

/**
 * VS Code-like file tree. Folder contents are read lazily, only when a folder
 * is expanded, so opening a huge folder stays fast.
 */
export function Explorer({
  hidden,
  rootPath,
  selectedPath,
  onOpenFolder,
  onGoUp,
  initialExpanded = [],
  onSelectFile,
  version,
}: ExplorerProps) {
  const [listings, setListings] = useState<Map<string, Listing>>(new Map());
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(initialExpanded));

  // A folder with no entry in `listings` renders as "loading" until its read resolves.
  const load = (path: string) => {
    void readListing(path).then((listing) => setListings((prev) => new Map(prev).set(path, listing)));
  };

  // The parent remounts this component (key={rootPath}) for a new root, so the
  // tree state always starts empty; just read the top level.
  useEffect(() => {
    if (!rootPath) return;
    let alive = true;
    for (const path of [rootPath, ...initialExpanded]) {
      void readListing(path).then((listing) => {
        if (alive) setListings((prev) => new Map(prev).set(path, listing));
      });
    }
    return () => {
      alive = false;
    };
    // initialExpanded: only when this root opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rootPath]);

  const toggleFolder = (path: string) => {
    const willOpen = !expanded.has(path);
    setExpanded((prev) => {
      const next = new Set(prev);
      if (willOpen) next.add(path);
      else next.delete(path);
      return next;
    });
    if (willOpen && !listings.has(path)) void load(path);
  };

  const refresh = () => {
    if (!rootPath) return;
    // Re-read the root and every open folder; closed folders reload when next opened.
    setListings(new Map());
    void load(rootPath);
    expanded.forEach((path) => void load(path));
  };

  const collapseAll = () => setExpanded(new Set());

  // ----- right-click menu → new file (PRD C-10) -----
  const [menu, setMenu] = useState<{ x: number; y: number; folder: string } | null>(null);
  /** Folder that shows the name box for a new file. */
  const [creating, setCreating] = useState<string | null>(null);

  const openMenu = (e: React.MouseEvent, folder: string) => {
    e.preventDefault();
    e.stopPropagation();
    setMenu({ x: e.clientX, y: e.clientY, folder });
  };
  const closeMenu = useCallback(() => setMenu(null), []);

  const startNewFile = (folder: string) => {
    setMenu(null);
    if (folder !== rootPath && !expanded.has(folder)) {
      setExpanded((prev) => new Set(prev).add(folder));
      if (!listings.has(folder)) load(folder);
    }
    setCreating(folder);
  };

  /** Creates the empty file, re-reads its folder and opens it. Returns an error message on failure. */
  const createFile = async (folder: string, input: string): Promise<string | null> => {
    const checked = normalizeNewFileName(input);
    if ('error' in checked) return checked.error;
    const path = joinPath(folder, checked.name);
    try {
      if (await fileSystem.exists(path)) return `'${checked.name}' 파일이 이미 있습니다`;
      await fileSystem.writeTextFile(path, '');
    } catch (err) {
      return `만들 수 없습니다: ${String(err)}`;
    }
    setCreating(null);
    load(folder);
    onSelectFile(path);
    return null;
  };

  // Re-read the root and the open folders when the parent bumps the version.
  const lastVersion = useRef(version);
  useEffect(() => {
    if (version === lastVersion.current || !rootPath) return;
    lastVersion.current = version;
    let alive = true;
    const paths = [rootPath, ...expanded];
    void Promise.all(paths.map(async (p) => [p, await readListing(p)] as const)).then((results) => {
      if (alive) setListings(new Map(results));
    });
    return () => {
      alive = false;
    };
  }, [version, rootPath, expanded]);

  const renderLevel = (path: string, depth: number) => (
    <>
      {creating === path && (
        <NewFileBox depth={depth} onSubmit={(name) => createFile(path, name)} onCancel={() => setCreating(null)} />
      )}
      {renderEntries(path, depth)}
    </>
  );

  const renderEntries = (path: string, depth: number) => {
    const listing = listings.get(path);
    if (!listing) {
      return (
        <div className="explorer-note" style={{ paddingLeft: indent(depth) }}>
          불러오는 중…
        </div>
      );
    }
    if (listing.status === 'error') {
      return (
        <div className="explorer-note error" style={{ paddingLeft: indent(depth) }} title={listing.message}>
          읽을 수 없는 폴더입니다
        </div>
      );
    }
    if (listing.entries.length === 0) {
      return (
        <div className="explorer-note" style={{ paddingLeft: indent(depth) }}>
          (비어 있음)
        </div>
      );
    }
    return listing.entries.map((entry) =>
      entry.isDirectory ? (
        <div key={entry.path} role="treeitem" aria-expanded={expanded.has(entry.path)}>
          <button
            className="explorer-row"
            style={{ paddingLeft: indent(depth) }}
            onClick={() => toggleFolder(entry.path)}
            onContextMenu={(e) => openMenu(e, entry.path)}
            title={entry.path}
            aria-label={entry.name}
          >
            <Icon name={expanded.has(entry.path) ? 'chevron-down' : 'chevron-right'} />
            <Icon name={expanded.has(entry.path) ? 'folder-open' : 'folder'} className="icon-folder" />
            <span className="explorer-name">{entry.name}</span>
          </button>
          {expanded.has(entry.path) && <div role="group">{renderLevel(entry.path, depth + 1)}</div>}
        </div>
      ) : (
        <FileRow
          key={entry.path}
          entry={entry}
          depth={depth}
          selected={entry.path === selectedPath}
          onSelect={onSelectFile}
          onContextMenu={(e) => openMenu(e, parentOf(entry.path))}
        />
      ),
    );
  };

  return (
    <aside className="explorer" aria-label="탐색기" hidden={hidden}>
      <div className="explorer-header">
        <span>탐색기</span>
        <div className="explorer-actions">
          <button
            className="icon-btn"
            onClick={onGoUp}
            title={rootPath && parentPath(rootPath) ? `상위 폴더로 (${parentPath(rootPath)})` : '상위 폴더로'}
            aria-label="상위 폴더로"
            disabled={!rootPath || !parentPath(rootPath)}
          >
            <Icon name="arrow-up" />
          </button>
          <button className="icon-btn" onClick={onOpenFolder} title="폴더 열기">
            <Icon name="folder-plus" />
          </button>
          <button className="icon-btn" onClick={refresh} title="새로 고침" disabled={!rootPath}>
            <Icon name="refresh" />
          </button>
          <button className="icon-btn" onClick={collapseAll} title="모두 접기" disabled={!rootPath}>
            <Icon name="collapse" />
          </button>
        </div>
      </div>
      {rootPath ? (
        <>
          <div className="explorer-root" title={rootPath}>
            {baseName(rootPath)}
          </div>
          <div className="explorer-tree" role="tree" onContextMenu={(e) => openMenu(e, rootPath)}>
            {renderLevel(rootPath, 0)}
          </div>
        </>
      ) : (
        <div className="explorer-empty">
          <p>열린 폴더가 없습니다.</p>
          <button className="primary-btn" onClick={onOpenFolder}>
            폴더 열기
          </button>
        </div>
      )}
      {menu && (
        <ContextMenu x={menu.x} y={menu.y} onClose={closeMenu}>
          <button role="menuitem" onClick={() => startNewFile(menu.folder)}>
            <span>새 파일</span>
          </button>
        </ContextMenu>
      )}
    </aside>
  );
}

function FileRow({
  entry,
  depth,
  selected,
  onSelect,
  onContextMenu,
}: {
  entry: FsEntry;
  depth: number;
  selected: boolean;
  onSelect: (path: string) => void;
  onContextMenu: (e: React.MouseEvent) => void;
}) {
  const markdown = isMarkdownFile(entry.name);
  return (
    <button
      role="treeitem"
      aria-selected={selected}
      className={`explorer-row file${selected ? ' selected' : ''}${markdown ? '' : ' disabled'}`}
      // Chevron column is empty for files, so they line up with folder names.
      style={{ paddingLeft: indent(depth) + 16 }}
      onClick={() => markdown && onSelect(entry.path)}
      onContextMenu={onContextMenu}
      aria-disabled={!markdown}
      aria-label={entry.name}
      title={markdown ? entry.path : `${entry.name} — 마크다운(.md) 파일만 열 수 있습니다`}
    >
      <Icon name={markdown ? 'markdown' : 'file'} className={markdown ? 'icon-md' : undefined} />
      <span className="explorer-name">{entry.name}</span>
    </button>
  );
}

const indent = (depth: number) => 8 + depth * 12;

/** Folder that holds a path (works with both / and \ separators). */
const parentOf = (path: string) => path.replace(/[\\/][^\\/]*$/, '');

/** Small menu at the pointer; closes on Esc, a click elsewhere or when the window loses focus. */
function ContextMenu({
  x,
  y,
  onClose,
  children,
}: {
  x: number;
  y: number;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('blur', onClose);
    ref.current?.querySelector('button')?.focus();
    return () => {
      window.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('blur', onClose);
    };
  }, [onClose]);
  return (
    <div
      className="menu context-menu"
      role="menu"
      ref={ref}
      style={{ left: Math.min(x, window.innerWidth - 180), top: Math.min(y, window.innerHeight - 60) }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </div>
  );
}

/** Inline name box for a new file (like VS Code): Enter creates, Esc cancels. */
function NewFileBox({
  depth,
  onSubmit,
  onCancel,
}: {
  depth: number;
  onSubmit: (name: string) => Promise<string | null>;
  onCancel: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const submit = async (value: string) => {
    if (busy.current) return;
    busy.current = true;
    const message = await onSubmit(value);
    busy.current = false;
    setError(message);
  };
  return (
    <div className="explorer-new" style={{ paddingLeft: indent(depth) + 16 }}>
      <div className="explorer-new-row">
        <Icon name="markdown" className="icon-md" />
        <input
          autoFocus
          className={`explorer-new-input${error ? ' invalid' : ''}`}
          aria-label="새 파일 이름"
          placeholder="파일 이름.md"
          spellCheck={false}
          onChange={() => setError(null)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') {
              e.preventDefault();
              void submit(e.currentTarget.value);
            } else if (e.key === 'Escape') {
              e.preventDefault();
              onCancel();
            }
          }}
          onBlur={(e) => {
            // Clicking away with an empty box cancels; a typed name stays so an error can be fixed.
            if (!e.currentTarget.value.trim()) onCancel();
          }}
        />
      </div>
      {error && (
        <div className="explorer-new-error" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}
