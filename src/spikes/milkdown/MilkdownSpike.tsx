import { useEffect, useRef, useState } from 'react';
import { Crepe } from '@milkdown/crepe';
import '@milkdown/crepe/theme/common/style.css';
import '@milkdown/crepe/theme/frame.css';

const SAMPLE = `# Preview 편집 스파이크

여기서 \`/\` 를 입력하면 슬래시 메뉴가 뜹니다.

* 별표 목록
* 두 번째 항목

1. 번호 목록
2. 두 번째

> 인용문

| 열 A | 열 B |
| --- | --- |
| 1 | 2 |

- [ ] 할 일
- [x] 끝난 일

\`\`\`ts
const answer = 42;
\`\`\`
`;

/**
 * Spike goals (PLAN Phase 0):
 *  1. Slash menu, floating toolbar and markdown shortcuts work out of the box.
 *  2. Measure how much Milkdown's serializer changes untouched markdown
 *     (PRD P-9) — this decides how strict the block-level editing must be.
 */
export function MilkdownSpike() {
  const rootRef = useRef<HTMLDivElement>(null);
  const [output, setOutput] = useState('');

  useEffect(() => {
    const crepe = new Crepe({ root: rootRef.current, defaultValue: SAMPLE });
    crepe.on((api) => api.markdownUpdated((_ctx, markdown) => setOutput(markdown)));
    let alive = true;
    crepe.create().then(() => {
      if (alive) setOutput(crepe.getMarkdown());
    });
    return () => {
      alive = false;
      crepe.destroy();
    };
  }, []);

  const changed = diffLines(SAMPLE, output);

  return (
    <div className="spike">
      <div className="spike-toolbar">
        <span className="spike-hint">
          빈 줄에서 <kbd>/</kbd> 입력, 텍스트 선택 시 서식 툴바, <kbd>#</kbd>+스페이스 등 단축 입력을 시험해 보세요.
        </span>
      </div>
      <div className="spike-body">
        <div className="spike-editor" ref={rootRef} />
        <aside className="spike-side">
          <h3>
            직렬화 결과{' '}
            <span className={changed.length ? 'badge warn' : 'badge ok'}>
              {changed.length ? `원문과 다른 줄 ${changed.length}개` : '원문과 동일'}
            </span>
          </h3>
          {changed.length > 0 && (
            <ul className="diff">
              {changed.map((d, i) => (
                <li key={i}>
                  <code className="del">- {d.before}</code>
                  <code className="add">+ {d.after}</code>
                </li>
              ))}
            </ul>
          )}
          <pre>{output}</pre>
        </aside>
      </div>
    </div>
  );
}

function diffLines(a: string, b: string): { before: string; after: string }[] {
  if (!b) return [];
  const left = a.trimEnd().split('\n');
  const right = b.trimEnd().split('\n');
  const out: { before: string; after: string }[] = [];
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    if (left[i] !== right[i]) out.push({ before: left[i] ?? '', after: right[i] ?? '' });
  }
  return out;
}
