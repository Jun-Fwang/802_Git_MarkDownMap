import { useEffect, useRef, useState } from 'react';
import { baseName, fileSystem, type FsEntry } from '../../core/fs';
import { isMarkdownFile, sortEntries } from '../../core/explorer/entries';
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
  onSelectFile: (path: string) => void;
  /** Bump to re-read the open folders (e.g. after a file was saved into the tree). */
  version: number;
}

/**
 * VS Code-like file tree. Folder contents are read lazily, only when a folder
 * is expanded, so opening a huge folder stays fast.
 */
export function Explorer({ hidden, rootPath, selectedPath, onOpenFolder, onSelectFile, version }: ExplorerProps) {
  const [listings, setListings] = useState<Map<string, Listing>>(new Map());
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  // A folder with no entry in `listings` renders as "loading" until its read resolves.
  const load = (path: string) => {
    void readListing(path).then((listing) => setListings((prev) => new Map(prev).set(path, listing)));
  };

  // The parent remounts this component (key={rootPath}) for a new root, so the
  // tree state always starts empty; just read the top level.
  useEffect(() => {
    if (!rootPath) return;
    let alive = true;
    void readListing(rootPath).then((listing) => {
      if (alive) setListings((prev) => new Map(prev).set(rootPath, listing));
    });
    return () => {
      alive = false;
    };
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

  const renderLevel = (path: string, depth: number) => {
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
        />
      ),
    );
  };

  return (
    <aside className="explorer" aria-label="탐색기" hidden={hidden}>
      <div className="explorer-header">
        <span>탐색기</span>
        <div className="explorer-actions">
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
          <div className="explorer-tree" role="tree">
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
    </aside>
  );
}

function FileRow({
  entry,
  depth,
  selected,
  onSelect,
}: {
  entry: FsEntry;
  depth: number;
  selected: boolean;
  onSelect: (path: string) => void;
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
