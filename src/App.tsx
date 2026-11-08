import { useEffect, useState } from 'react';
import { Icon } from './app/Icon';
import { Workspace } from './app/Workspace';
import { MindMapSpike } from './spikes/mindmap/MindMapSpike';
import { MilkdownSpike } from './spikes/milkdown/MilkdownSpike';

// The spike routes stay reachable until Phase 3/4 replace them with real modes.
const SPIKES = {
  '#/spike/mindmap': { label: 'MindMap 스파이크', view: MindMapSpike },
  '#/spike/milkdown': { label: 'Milkdown 스파이크', view: MilkdownSpike },
} as const;
type Route = '#/' | keyof typeof SPIKES;

const currentRoute = (): Route => (window.location.hash in SPIKES ? (window.location.hash as Route) : '#/');

const EXPLORER_KEY = 'markdownmap.explorerVisible';
const readExplorerVisible = () => {
  try {
    return localStorage.getItem(EXPLORER_KEY) !== 'false';
  } catch {
    return true;
  }
};

export default function App() {
  const [route, setRoute] = useState<Route>(currentRoute);
  const [explorerVisible, setExplorerVisible] = useState(readExplorerVisible);

  useEffect(() => {
    const onHash = () => setRoute(currentRoute());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(EXPLORER_KEY, String(explorerVisible));
    } catch {
      // Storage unavailable: the toggle still works for this session.
    }
  }, [explorerVisible]);

  // Ctrl+B toggles the explorer, as in VS Code.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setExplorerVisible((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const Spike = route === '#/' ? null : SPIKES[route].view;
  return (
    <div className="app">
      <header className="topbar">
        {route === '#/' && (
          <button
            className={`icon-btn${explorerVisible ? ' active' : ''}`}
            onClick={() => setExplorerVisible((v) => !v)}
            title={`탐색기 ${explorerVisible ? '숨기기' : '표시'} (Ctrl+B)`}
            aria-pressed={explorerVisible}
          >
            <Icon name="sidebar" />
          </button>
        )}
        <strong>MarkDownMap</strong>
        <nav>
          <a href="#/" className={route === '#/' ? 'active' : undefined}>
            문서
          </a>
          {(Object.keys(SPIKES) as (keyof typeof SPIKES)[]).map((r) => (
            <a key={r} href={r} className={r === route ? 'active' : undefined}>
              {SPIKES[r].label}
            </a>
          ))}
        </nav>
      </header>
      <main className="content">
        {/* The workspace stays mounted so the open folder survives a visit to a spike page. */}
        <div className="content-pane" hidden={Spike !== null}>
          <Workspace explorerVisible={explorerVisible} />
        </div>
        {Spike && <Spike key={route} />}
      </main>
      <footer className="statusbar">Phase 0.5 · 탐색기</footer>
    </div>
  );
}
