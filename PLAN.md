# 구현 계획 — MarkDownMap

> [PRD.md](PRD.md)의 요구사항을 어떻게 구현할지 정리한 문서
> 문서 버전: v0.2 (2026-11-08) — PRD 결정 사항(D-1 ~ D-8) 반영

---

## 1. 기술 스택

| 영역 | 선택 | 이유 |
|---|---|---|
| 데스크톱 셸 | **Tauri 2** (Rust) | Electron보다 설치 파일이 훨씬 작고(약 10MB) 메모리를 적게 씀 → "메모장처럼 가벼운" 목표에 맞음. 파일 열기/저장 같은 OS 기능 제공 |
| UI | **React 18 + TypeScript + Vite** | 생태계가 크고, 아래 라이브러리들과 잘 맞음 |
| 상태 관리 | **Zustand** | 가볍고 단순함 |
| Editor 모드 | **CodeMirror 6** + `@codemirror/lang-markdown` | 대용량 파일에서도 빠르고, 구문 강조·찾기/바꾸기·실행 취소가 기본 제공 |
| 마크다운 파싱 | **unified / remark** (`remark-parse`, `remark-gfm`) | 원문 위치(offset) 정보가 들어 있는 AST(mdast)를 만들어 줌 → 트리 ↔ 원문 매핑의 핵심 |
| Preview 렌더링 | `remark-rehype` + `rehype-highlight` + `rehype-katex` + Mermaid | VS Code Preview와 비슷한 GFM 렌더링 |
| Preview 편집 (WYSIWYG) | **Milkdown** (ProseMirror 기반, remark 사용) | 슬래시 메뉴·떠다니는 툴바·마크다운 단축 입력 플러그인이 이미 있음. 파서가 remark라 위와 호환 |
| MindMap | **simple-mind-map** (MIT) — 어댑터로 감싸서 사용 | XMind와 비슷한 레이아웃(논리 구조, 마인드맵, 조직도, 목록, 타임라인, 피시본), 노드 드래그, 키보드 편집, 접기, PNG/SVG 내보내기를 이미 지원. 문제가 생기면 어댑터 뒤를 **React Flow + d3-hierarchy** 자체 구현으로 교체 |
| 스타일 | CSS 변수 + CSS Modules | 라이트/다크 테마 전환이 쉬움 |
| 테스트 | **Vitest**(단위), **Playwright**(E2E) | |
| 패키지 관리 | pnpm | |

> 위 라이브러리 버전과 라이선스는 Phase 0에서 최종 확인한다.

## 2. 핵심 설계

### 2.1 단일 진실의 원천 = CodeMirror 문서

```
                ┌──────────────────────────────┐
                │  DocumentStore               │
                │  (CodeMirror EditorState)    │  ← 마크다운 텍스트 + 실행취소 히스토리
                └──────────┬───────────────────┘
                           │ 텍스트 변경 시 (디바운스 ~100ms)
                           ▼
                ┌──────────────────────────────┐
                │  Parser: remark → mdast      │
                │  → OutlineTree (노드+원문범위) │
                └───┬──────────┬───────────┬───┘
                    ▼          ▼           ▼
               Editor 뷰   Preview 뷰   MindMap 뷰
                    │          │           │
                    └──────────┴───────────┘
                     모든 편집 = "원문 텍스트 변경(TextEdit)"
                     으로 바꿔서 DocumentStore에 전달
```

- 마크다운 텍스트는 **CodeMirror의 EditorState 하나**에만 존재한다. Editor 화면이 숨겨져 있어도 이 상태는 계속 살아 있다.
- Preview와 MindMap에서 일어나는 모든 편집은 **"원문의 어느 범위를 어떤 텍스트로 바꿀지"(TextEdit)** 로 변환되어 CodeMirror 트랜잭션으로 적용된다.
- 결과적으로:
  - **실행 취소/다시 실행이 모드와 상관없이 하나로 통일** (C-5) — CodeMirror 히스토리를 그대로 사용
  - **편집하지 않은 부분은 원문 그대로 유지** (P-9) — 문서 전체를 다시 직렬화하지 않고 바뀐 범위만 교체

### 2.2 OutlineTree (문서 → 트리)

```ts
interface OutlineNode {
  id: string;            // 안정적인 ID (제목 텍스트 + 순서 기반 해시, 재파싱 후에도 최대한 유지)
  kind: 'root' | 'heading' | 'listItem';
  depth: number;         // 제목 레벨 또는 목록 들여쓰기 깊이
  title: string;         // 노드에 표시할 한 줄 텍스트 (인라인 서식 제거)
  titleRange: [number, number];    // 제목 텍스트의 원문 위치
  sectionRange: [number, number];  // 이 노드 + 본문 + 모든 하위 노드의 원문 위치
  bodyRange: [number, number] | null; // 하위 노드를 제외한 본문 위치
  children: OutlineNode[];
}
```

- mdast의 `heading`과 `list > listItem`을 순회하며 계층을 만든다.
- 제목은 "다음 같은 레벨 이하 제목이 나오기 전까지"를 섹션으로 본다.
- 목록 항목은 들여쓰기 구조 그대로 하위 노드가 된다. 목록 항목 안의 문단은 그 항목의 본문이다 (PRD D-1).
- 문단·코드·표 등은 가장 가까운 상위 노드의 `bodyRange`에 포함된다. 제목이 없는 문서는 루트 본문이 된다 (PRD D-2).
- 루트: 맨 앞의 유일한 `#`이면 그 제목, 아니면 파일명으로 된 가상 루트 (PRD D-3).
- 레벨 건너뛰기(`#` → `###`)는 가상 노드 없이 바로 아래 자식으로 처리 (PRD D-4).
- 이 모듈(`src/core/outline`)은 UI와 분리된 **순수 함수**로 만들고, 테스트를 가장 촘촘히 작성한다.

### 2.3 트리 편집 → 원문 편집 (MindMap 조작의 핵심)

마인드맵에서의 각 조작을 TextEdit로 변환하는 함수 모음 (`src/core/treeOps`):

| 조작 | 원문 처리 |
|---|---|
| 노드 이름 바꾸기 | `titleRange`만 교체 |
| 자식 추가 (`Tab`) | 부모가 제목이면 `#`을 하나 더 붙인 제목(최대 6단계 넘으면 목록 항목)을, 목록이면 들여쓴 목록 항목을 부모 `sectionRange` 끝에 삽입 |
| 형제 추가 (`Enter`) | 같은 레벨의 제목/목록을 현재 노드 `sectionRange` 바로 뒤에 삽입 |
| 삭제 | `sectionRange` 통째로 삭제 |
| **드래그 이동** | ① `sectionRange` 텍스트를 잘라냄 → ② 새 부모의 깊이에 맞게 **레벨 재계산**(제목 `#` 개수 조정, 목록 들여쓰기 조정, 하위 노드들도 같은 차이만큼 조정) → ③ 목표 위치에 삽입. 하나의 트랜잭션으로 적용해서 실행 취소 1번에 되돌아감 |
| 제목 ↔ 목록 경계 이동 | PRD D-5 규칙: 새 부모가 제목이면 `부모 레벨 + 1` 제목(6단계 넘으면 목록), 새 부모가 목록이면 하위 노드 전체를 목록 항목으로 바꾸고 본문 들여쓰기를 맞춤 |

### 2.4 Preview 모드: "블록 단위 부분 편집"

문서 전체를 WYSIWYG 에디터에 넣으면 저장할 때 원문 서식이 바뀌기 쉽다 (예: `*` → `-`, 줄바꿈 변경). 그래서:

1. 평소에는 remark → HTML로 **읽기 전용 렌더링** (각 블록 요소에 원문 범위 `data-range` 속성 부여).
2. 블록을 **더블클릭**하면 그 블록(또는 섹션)의 원문만 잘라 **Milkdown 인스턴스**를 그 자리에 띄움.
3. 편집 중 `/` 슬래시 메뉴, 마크다운 단축 입력, 떠다니는 툴바 사용 가능.
4. 포커스를 벗어나거나 `Esc`를 누르면 Milkdown 내용을 마크다운으로 직렬화해 **그 범위만** TextEdit로 반영.
5. 직렬화 결과가 원문과 의미상 같으면 아무것도 바꾸지 않음 (불필요한 서식 변경 방지).

> 같은 Preview 컴포넌트를 MindMap의 **노드 미리보기 카드**(M-8, M-9)에서도 재사용한다. 카드는 `sectionRange`만 잘라 렌더링하는 Preview일 뿐이다.

### 2.5 MindMap 모드

- `MindMapAdapter` 인터페이스로 라이브러리를 감싼다:
  ```ts
  interface MindMapAdapter {
    render(tree: OutlineNode, layout: LayoutKind): void;
    update(tree: OutlineNode): void;           // 변경분만 반영, 접힘·선택 상태 유지
    on(event: 'move' | 'rename' | 'add' | 'delete' | 'preview', cb): void;
    setLayout(layout: LayoutKind): void;
    fitView(): void;
    exportImage(type: 'png' | 'svg'): Promise<Blob>;
  }
  ```
- 라이브러리 이벤트(드래그 완료, 이름 변경 등)를 받으면 **라이브러리 내부 데이터를 직접 믿지 않고** 2.3의 treeOps로 원문을 바꾼 뒤, 재파싱된 트리로 다시 그린다. → 원문과 마인드맵이 어긋날 일이 없음.
- 노드에 커스텀 버튼(📄)을 렌더링하고, 클릭 시 노드 화면 좌표에 React 포털로 **미리보기 카드**를 띄운다. 카드는 캔버스 확대/이동에 따라 위치를 따라간다.
- 접힘 상태·선택 노드·확대 비율은 앱 세션 상태로만 보관 (파일에는 저장하지 않음, M-12).

### 2.6 모드 전환과 위치 유지 (C-3)

- 각 모드는 "현재 보고 있는 원문 offset"을 보고한다 (Editor: 커서, Preview: 화면 맨 위 블록, MindMap: 선택 노드).
- 전환 시 그 offset이 포함된 블록/노드로 스크롤·선택한다.

## 3. 폴더 구조 (예정)

```
102_Git_MarkDownMap/
├── PRD.md
├── PLAN.md
├── src-tauri/                 # Tauri(Rust) — 창, 메뉴, 파일 입출력
├── src/
│   ├── main.tsx
│   ├── app/                   # 레이아웃, 상단 바, 상태 표시줄, 단축키
│   ├── core/                  # UI 없는 순수 로직 (테스트 집중)
│   │   ├── document/          # DocumentStore, TextEdit 적용
│   │   ├── outline/           # mdast → OutlineTree
│   │   └── treeOps/           # 트리 조작 → TextEdit 변환
│   ├── modes/
│   │   ├── editor/            # CodeMirror 뷰
│   │   ├── preview/           # 렌더러 + 블록 편집(Milkdown)
│   │   └── mindmap/           # MindMapAdapter, 노드 버튼, 미리보기 카드
│   ├── theme/                 # CSS 변수, 라이트/다크
│   └── shared/
└── tests/
    ├── unit/                  # outline, treeOps 테스트 (마크다운 픽스처 기반)
    └── e2e/                   # Playwright 시나리오
```

## 4. 단계별 로드맵

각 단계가 끝날 때마다 실행 가능한 앱 상태를 유지한다.

### Phase 0 — 프로젝트 준비 (1~2일)
- Tauri 2 + React + TS + Vite 프로젝트 생성, pnpm, ESLint/Prettier, Vitest
- 라이브러리 기술 검증(스파이크): simple-mind-map에 커스텀 버튼 노드 + 드래그 이벤트 받기, Milkdown 슬래시 메뉴 띄우기
- GitHub Actions: 린트 + 단위 테스트
- **완료 기준:** 빈 창이 뜨고, 스파이크 결과로 라이브러리 확정

### Phase 0.5 — 탐색기 사이드바 ✅ 완료 (2026-11-08)
- `core/fs`: FileSystem 인터페이스. 데스크톱은 Tauri fs/dialog 플러그인(사용자가 고른 폴더만 읽기 허용), 브라우저 개발 모드는 메모리 데모 폴더
- `app/explorer`: 폴더를 펼칠 때만 내용을 읽는 트리, 폴더 먼저 + 자연 정렬, `.git`/`node_modules` 숨김, `.md`만 열기 가능
- `Ctrl+B`/상단 버튼으로 표시·숨기기 (숨겨도 펼친 상태 유지), 새로 고침, 모두 접기
- 지금은 문서를 읽기 전용 원문으로 표시. Phase 1에서 Editor 모드로 교체
- 남은 것: 앱을 다시 켜면 마지막 폴더를 다시 열기 (tauri-plugin-persisted-scope 필요), 사이드바 너비 조절, 파일 변경 감지(자동 새로 고침)

### Phase 1 — 메모장 + Editor 모드 (3~4일)
- 상단 바, 상태 표시줄, 새로 만들기/열기/저장/다른 이름으로 저장, 저장 안 됨 표시
- CodeMirror 6 Editor: 구문 강조, 찾기/바꾸기, 자동 줄바꿈, 목록 자동 이어쓰기
- 파일 끌어다 놓기, 종료 시 저장 확인
- **완료 기준:** 메모장처럼 `.md` 파일을 편집·저장할 수 있음 (C-1, C-4, E-1~E-5)

### Phase 2 — 핵심 엔진: OutlineTree + treeOps (4~5일) ⭐ 가장 중요
- mdast → OutlineTree 변환, 안정적인 노드 ID
- treeOps: 이름 바꾸기, 추가, 삭제, 이동(레벨 재계산 포함)
- 다양한 마크다운 픽스처로 **왕복 테스트**: "트리 조작 → 원문 → 재파싱 → 기대한 트리"
- **완료 기준:** UI 없이 테스트만으로 모든 트리 조작이 검증됨

### Phase 3 — Preview 모드 (5~7일)
- 읽기 전용 렌더링 (GFM, 코드 하이라이트), 블록별 `data-range`
- 더블클릭 → Milkdown 블록 편집 → 범위 반영
- 슬래시 메뉴, 마크다운 단축 입력, 떠다니는 서식 툴바
- 모드 전환 시 위치 유지
- **완료 기준:** PRD P-1~P-6, P-9

### Phase 4 — MindMap 모드 (7~10일)
- MindMapAdapter 구현, 레이아웃 4종(마인드맵/논리 구조/조직도/트리)
- 드래그 이동 → treeOps → 재렌더링
- 키보드 편집(Tab, Enter, F2, Delete, 방향키), 접기/펼치기, 확대/축소/전체 보기
- 노드 📄 버튼 + 미리보기 카드 (Phase 3 Preview 컴포넌트 재사용, 카드 안 편집)
- **완료 기준:** PRD M-1, M-2, M-4~M-9, M-12

### Phase 5 — 다듬기 & 배포 (4~5일)
- 라이트/다크 테마, 단축키 정리, 최근 파일, 자동 저장 옵션
- 성능 측정 (대용량 문서, 노드 1,000개 마인드맵)
- E2E 테스트로 PRD 8장 성공 기준 자동 검증
- Windows 설치 파일(.msi / .exe) 빌드, GitHub Releases
- **완료 기준:** v1.0 릴리스

### 이후 (v1.x)
- 타임라인·피시본 레이아웃, 마인드맵 이미지 내보내기, 노드 테마
- 블록 드래그 이동(P-7), KaTeX/Mermaid(P-8)
- 여러 파일 탭, `.xmind` 가져오기 → 이후 내보내기 (PRD D-7)

> 예상 전체 기간: 약 5~7주 (1인 기준)

## 5. 테스트 전략

| 수준 | 대상 | 방법 |
|---|---|---|
| 단위 | `core/outline`, `core/treeOps` | 마크다운 픽스처 → 기대 결과 비교. 엣지 케이스: 제목 없는 문서, 레벨 건너뛰기(`#` → `###`), 코드 블록 안의 `#`, 목록 안의 문단, 6단계 초과 깊이 |
| 속성 기반 | treeOps | 무작위 트리 조작을 반복해도 "재파싱한 트리 = 기대 트리" 이고 내용이 사라지지 않는지 (fast-check) |
| 통합 | Preview 블록 편집 | 편집하지 않은 블록의 원문이 바이트 단위로 같은지 |
| E2E | 전체 앱 | PRD 8장의 성공 기준 5개를 시나리오로 자동화 |

## 6. 위험 요소와 대응

| 위험 | 영향 | 대응 |
|---|---|---|
| simple-mind-map의 커스터마이징 한계 (커스텀 버튼, 드래그 이벤트 제어) | MindMap 기능 지연 | Phase 0 스파이크로 먼저 확인, 어댑터 뒤에서 React Flow 자체 구현으로 교체 가능하게 설계 |
| Milkdown 직렬화가 원문 서식을 바꿈 | 파일이 의도치 않게 변경 | 블록 단위 부분 편집 + 변경 없으면 반영 안 함 (2.4) |
| 재파싱 후 노드 ID가 바뀌어 접힘/선택 상태가 풀림 | 사용성 저하 | 제목 텍스트 + 경로 기반 ID, 이전 트리와 매칭하는 보정 로직 |
| 큰 문서에서 매 입력마다 재파싱 | 입력 지연 | 디바운스, Web Worker에서 파싱, 숨겨진 뷰는 갱신 보류 |
| 제목 ↔ 목록 변환 규칙이 직관과 다름 | 혼란 | 규칙을 PRD 미결정 사항과 함께 확정하고, 이동 미리보기(드롭 위치 표시)로 결과를 미리 보여줌 |

## 7. 바로 다음 할 일

1. ~~PRD 9장 미결정 사항 확정~~ — 완료 (PRD D-1 ~ D-8)
2. ~~Phase 0: 프로젝트 생성 + simple-mind-map / Milkdown 스파이크~~ — 완료, 두 라이브러리 모두 채택 ([보고서](docs/phase0-spike-report.md))
3. ~~Rust + MSVC 빌드 도구 설치 후 `pnpm tauri dev`로 데스크톱 창 확인~~ — 완료
4. Phase 1: 메모장 + Editor 모드
