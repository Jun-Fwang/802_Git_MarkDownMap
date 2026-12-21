import { useEffect, useRef } from 'react';

type Group = { title: string; keys: [keys: string, what: string][] };

/** Every shortcut of the app (PRD C-19). Keep in step with the key handlers and README. */
const GROUPS: Group[] = [
  {
    title: '파일·탭',
    keys: [
      ['Ctrl+N · Ctrl+T', '새 탭'],
      ['Ctrl+O', '열기'],
      ['Ctrl+S', '저장'],
      ['Ctrl+Shift+S', '다른 이름으로 저장'],
      ['Ctrl+W', '탭 닫기'],
      ['Ctrl+Tab · Ctrl+Shift+Tab', '다음 · 이전 탭'],
      ['Ctrl+\\', '화면 분할'],
    ],
  },
  {
    title: '보기',
    keys: [
      ['Ctrl+1 · Ctrl+2 · Ctrl+3', 'Preview · MindMap · Editor'],
      ['Ctrl+Shift+V', '다음 모드'],
      ['Ctrl+E', '탐색기 보이기 · 숨기기'],
      ['Ctrl++ · Ctrl+휠 위', '화면 확대'],
      ['Ctrl+- · Ctrl+휠 아래', '화면 축소'],
      ['Ctrl+0', '화면 원래 크기'],
      ['F1', '단축키 보기'],
    ],
  },
  {
    title: '편집 (모든 모드)',
    keys: [
      ['Ctrl+Z', '실행 취소'],
      ['Ctrl+Y · Ctrl+Shift+Z', '다시 실행'],
      ['Ctrl+B', '굵게'],
      ['Ctrl+K → R · G · B · X', '글자 색 빨강 · 초록 · 파랑 · 지우기'],
      ['Ctrl+F', '찾기 · 바꾸기 (Editor)'],
    ],
  },
  {
    title: 'Preview',
    keys: [
      ['클릭', '그 구역을 바로 편집'],
      ['Esc', '편집 끝내기'],
      ['Shift+Enter · Ctrl+Enter', '줄바꿈 (같은 문단 안)'],
      ['빈 줄에서 /', '블록 종류 메뉴'],
      ['줄 맨 앞 / + 띄어쓰기', '그 줄 형식 바꾸기'],
    ],
  },
  {
    title: 'Preview 표 셀',
    keys: [
      ['Tab · Shift+Tab', '다음 · 이전 셀'],
      ['Enter · Ctrl+Enter', '아래 · 위 셀'],
      ['방향키', '이웃 셀 (↑↓는 셀 안 줄 먼저, ←→는 글 처음·끝에서)'],
      ['Shift+Enter', '셀 안 줄바꿈'],
      ['Ctrl+K → R · G · B · X', '글자 색 빨강 · 초록 · 파랑 · 지우기'],
      ['셀 끌기 · Shift+클릭', '여러 칸 선택'],
      ['Ctrl+C (여러 칸 선택 중)', '엑셀에 붙여넣을 수 있게 복사'],
      ['Ctrl+V (셀 편집·여러 칸 선택 중)', '엑셀에서 복사한 칸을 그 셀부터 덮어쓰기 (모자라면 행·열 추가)'],
      ['Esc', '고친 것 취소'],
    ],
  },
  {
    title: 'MindMap',
    keys: [
      ['Tab · Shift+Enter', '하위 노드 추가'],
      ['Enter', '다음 노드 추가'],
      ['F2', '이름 바꾸기'],
      ['Delete', '노드 삭제'],
      ['방향키', '노드 옮겨 다니기'],
      ['휠 · Ctrl+휠 · 핀치', '지도 확대 · 축소'],
      ['우클릭 드래그 · 두 손가락 밀기', '화면 이동'],
    ],
  },
];

/** The shortcut list (도움말 > 단축키 보기, F1). Esc, ✕ or a click outside closes it. */
export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  return (
    <div className="shortcuts-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="shortcuts-dialog" role="dialog" aria-modal="true" aria-label="단축키">
        <header>
          <h2>단축키</h2>
          <button ref={closeRef} className="shortcuts-close" aria-label="닫기" onClick={onClose}>
            ✕
          </button>
        </header>
        <div className="shortcuts-groups">
          {GROUPS.map((g) => (
            <section key={g.title}>
              <h3>{g.title}</h3>
              <dl>
                {g.keys.map(([keys, what]) => (
                  <div key={keys + what}>
                    <dt>
                      <kbd>{keys}</kbd>
                    </dt>
                    <dd>{what}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
