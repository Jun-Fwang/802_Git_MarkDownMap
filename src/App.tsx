import { useEffect, useState } from 'react';
import { MindMapSpike } from './spikes/mindmap/MindMapSpike';
import { MilkdownSpike } from './spikes/milkdown/MilkdownSpike';

// Phase 0: a placeholder shell with routes to the library spikes.
// The real Editor / Preview / MindMap modes replace this from Phase 1 on.
const ROUTES = {
  '#/': { label: '홈', view: Home },
  '#/spike/mindmap': { label: 'MindMap 스파이크', view: MindMapSpike },
  '#/spike/milkdown': { label: 'Milkdown 스파이크', view: MilkdownSpike },
} as const;
type Route = keyof typeof ROUTES;

const currentRoute = (): Route => (window.location.hash in ROUTES ? (window.location.hash as Route) : '#/');

export default function App() {
  const [route, setRoute] = useState<Route>(currentRoute);

  useEffect(() => {
    const onHash = () => setRoute(currentRoute());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const View = ROUTES[route].view;
  return (
    <div className="app">
      <header className="topbar">
        <strong>MarkDownMap</strong>
        <nav>
          {(Object.keys(ROUTES) as Route[]).map((r) => (
            <a key={r} href={r} className={r === route ? 'active' : undefined}>
              {ROUTES[r].label}
            </a>
          ))}
        </nav>
      </header>
      <main className="content">
        <View key={route} />
      </main>
      <footer className="statusbar">Phase 0 · 라이브러리 기술 검증</footer>
    </div>
  );
}

function Home() {
  return (
    <div className="home">
      <h1>MarkDownMap</h1>
      <p>Phase 0 스캐폴드입니다. 위 메뉴에서 라이브러리 스파이크를 열어보세요.</p>
      <ul>
        <li>
          <a href="#/spike/mindmap">MindMap 스파이크</a> — 커스텀 📄 버튼 노드, 드래그 가로채기, 레이아웃 전환, 미리보기
          카드
        </li>
        <li>
          <a href="#/spike/milkdown">Milkdown 스파이크</a> — 슬래시 메뉴, 서식 툴바, 직렬화 시 원문 변경 정도
        </li>
      </ul>
    </div>
  );
}
