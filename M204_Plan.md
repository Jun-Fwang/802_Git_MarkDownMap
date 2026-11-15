# 구현 계획 — MarkDownMap

> [M205_PRD.md](M205_PRD.md)의 요구사항을 어떻게 구현할지 정리한 문서
> 문서 버전: v0.5 (2026-11-09) — Step 7: UPDATE_NEEDS 반영 (탐색기 새 파일, `Shift+Enter`, 노드 스타일·테마, 자유 배치 검토) · 2차: 프리뷰 패널 크기 조절 수정, 창 전체 보기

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
| 노드 스타일 (`setNodeStyle`) | 노드 줄 끝의 `<!-- mm:{...} -->` 주석만 추가·교체·삭제 (PRD D-9). "하위 노드에도 적용"이면 하위 노드 주석까지 한 번에(실행 취소 1번). 이동·형식 변환 때 주석은 이름과 함께 따라감 |

#### 노드 스타일 주석 (PRD M-10, D-9)

- 형식: `<!-- mm:{"bg":"#rrggbb","bold":true,"shape":"rect|round|pill"} -->`, 제목/목록 첫 문단의 **마지막 인라인 요소**일 때만 스타일로 읽는다 (`core/outline/nodeStyle.ts`).
- `OutlineNode`에 `style`, `styleRange`가 생기고 `labelRange`·`title`에서는 주석과 그 앞 공백을 뺀다. 그래서 이름 바꾸기는 주석을 건드리지 않는다.
- MindMap은 스타일을 라이브러리 노드 데이터(`fillColor`, `shape`, `borderRadius`)로 바꾸고, 굵게·글자색은 노드 HTML에 적용한다 (`app/modes/mindMapThemes.ts`).
- 테마(기본/컬러풀/미니멀)는 라이브러리 `themeConfig` + 컬러풀의 가지 색(노드 데이터 `lineColor`)이며 앱 설정(localStorage)에만 저장한다.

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

## 3. 폴더 구조

```
102_Git_MarkDownMap/
├── M205_PRD.md, M204_Plan.md, docs/
├── src-tauri/                  # Tauri(Rust) — 창, 파일 입출력 플러그인, 권한(capabilities)
└── src/
    ├── main.tsx, App.tsx        # 상단 바(모드 전환), 단축키
    ├── app/
    │   ├── Workspace.tsx        # 탐색기 + 현재 문서 + 상태 표시줄
    │   ├── explorer/            # 탐색기 사이드바
    │   └── modes/               # EditorView / PreviewView / MindMapView
    ├── core/                    # UI 없는 순수 로직 (테스트 집중)
    │   ├── fs/                  # FileSystem (Tauri / 메모리 데모)
    │   ├── explorer/            # 정렬·필터
    │   ├── markdown/            # 렌더링
    │   ├── outline/             # 마크다운 → OutlineTree, 노드 스타일 주석(nodeStyle)
    │   └── treeOps/             # 트리 조작 → 원문 변경 (Step 3)
    └── types/
```

## 4. 단계별 로드맵

> **2026-11-08 순서 변경:** 처음 계획은 모드를 하나씩 끝까지 완성하는 순서(Phase 1 → 4)였다. 바꾼 순서는 **"문서 하나, 모드 셋" 구조를 먼저 만들고**, 세 모드를 실제 문서에서 얕게 동작시킨 뒤 편집 기능을 깊게 만드는 것이다. 사용자가 실제 문서로 세 모드를 일찍 보고 의견을 줄 수 있다. 전체 기간은 거의 같다.
>
> 따로 떨어져 있던 스파이크 페이지(시험용 탭)는 Step 1에서 없앤다. 시험 결과는 [docs/phase0-spike-report.md](docs/phase0-spike-report.md)에 남아 있다.

### ✅ Phase 0 — 프로젝트 준비 (완료)
- Tauri 2 + React + TS + Vite, ESLint/Prettier, Vitest, GitHub Actions CI
- 라이브러리 검증: simple-mind-map과 Milkdown 채택 ([보고서](docs/phase0-spike-report.md))
- Rust + MSVC 설치, 데스크톱 창 확인

### ✅ Phase 0.5 — 탐색기 사이드바 (완료, PRD C-9)
- `core/fs`: FileSystem 인터페이스. 데스크톱은 Tauri fs/dialog 플러그인(사용자가 고른 폴더만 접근), 브라우저 개발 모드는 메모리 데모 폴더
- 폴더를 펼칠 때만 읽는 트리, 폴더 먼저 + 자연 정렬, `.git`/`node_modules` 숨김, `.md`만 열기
- `Ctrl+B`/상단 버튼으로 표시·숨기기, 새로 고침, 모두 접기

### ✅ Step 1 — 화면 구조: 문서 하나, 모드 셋 (완료)
- 상단 메뉴의 "문서 / 스파이크" 탭을 없애고 `[Editor | Preview | MindMap]` 모드 전환 버튼과 `Ctrl+1/2/3`을 넣는다 (C-2)
- 세 모드 모두 탐색기에서 연 **같은 문서**를 보여준다
- `src/spikes/`는 필요한 코드만 진짜 모드로 옮기고 삭제
- **완료 기준:** 탭 없이 문서 화면 하나에서 모드를 바꿀 수 있음

### ✅ Step 2 — 세 모드를 실제 문서로 동작 (완료)
- **Editor:** CodeMirror 6 — 구문 강조, 자동 줄바꿈, 찾기/바꾸기, 목록 자동 이어쓰기, `Ctrl+S` 저장, 저장 안 됨 `*` 표시, 다른 파일로 바꾸거나 창을 닫을 때 저장 확인 (C-4, E-1~E-5)
- **Preview:** 연 문서를 GFM으로 렌더링 (읽기 전용, P-1)
- **MindMap:** OutlineTree(PRD D-1~D-4 규칙)로 문서 구조를 마인드맵으로 표시, 레이아웃 4종, 접기/펼치기, 전체 보기, 📄 버튼 → 섹션 원문을 렌더링한 미리보기 카드 (읽기 전용, M-1, M-2, M-6~M-8, M-12)
- 문서 텍스트는 한 곳에서만 관리한다. Editor는 숨겨도 마운트를 유지해서 실행 취소 기록이 모드 전환 후에도 남는다
- `core/outline`은 이 단계에서 만들고 단위 테스트를 단다 (원래 Phase 2의 앞부분)
- **완료 기준:** 아무 `.md` 파일이나 열어 세 모드로 보고, Editor에서 고쳐 저장할 수 있음

### ✅ Step 3 — 핵심 엔진: treeOps (완료)
- 이름 바꾸기, 자식/형제 추가, 삭제, 이동(레벨 재계산, PRD D-5)을 원문 변경(TextEdit)으로 변환
- 왕복 테스트 + 속성 기반 테스트
- 노드 다시 찾기: 각 조작이 돌려주는 `focus` 오프셋 + `findNodeAtOffset`으로 편집 후 같은 노드를 선택. 펼침/접힘 상태를 제목 경로로 유지하는 것은 Step 5에서 UI와 함께
- **완료 기준:** UI 없이 테스트만으로 모든 트리 조작이 검증됨

### ✅ Step 4 — Preview 편집 (완료)
- 블록별 `data-range`, 더블클릭 → 그 블록만 Milkdown 편집 → 그 범위만 반영, 변경 없으면 반영 안 함 (P-9)
- `/` 슬래시 메뉴(한국어), 마크다운 단축 입력, 떠다니는 서식 툴바
- 모드 전환 시 위치 유지 (C-3)
- **완료 기준:** PRD P-1~P-6, P-9

### ✅ Step 5 — MindMap 편집 (완료)
- 드래그 이동 → treeOps → 재렌더링 (M-4)
- 키보드 편집(Tab, Enter, F2, Delete, 방향키) (M-5)
- 미리보기 카드 안 편집 (Step 4 재사용, M-9), 카드가 화면 밖으로 나가지 않게 (D-8)
- **완료 기준:** PRD M-1~M-9, M-12

### Step 6 — 다듬기 & 배포 (4~5일)
- 라이트/다크 테마(마인드맵 포함), 새 파일/다른 이름으로 저장, 최근 폴더 다시 열기, 사이드바 너비 조절, 자동 저장 옵션
- 성능 측정 (대용량 문서, 노드 1,000개 마인드맵)
- E2E 테스트로 PRD 8장 성공 기준 자동 검증
- 앱 아이콘, Windows 설치 파일(.msi / .exe), GitHub Releases
- **완료 기준:** v1.0 릴리스

### ✅ Step 7 — UPDATE_NEEDS 반영 (2026-11-09)
- 탐색기 우클릭 → 새 파일 (PRD C-10): `FileSystem.exists()` 추가 (데스크톱 권한 `fs:allow-exists`), 이름 검사 `normalizeNewFileName`
- 마인드맵 `Shift+Enter` = 하위 노드 추가 (M-5). 클릭 직후 키가 무시되던 문제 수정: 라이브러리가 선택 이벤트를 타이머로 늦게 보내므로 키 처리에서 라이브러리의 현재 선택 목록(`activeNodeList`)을 바로 읽음
- 노드 색/스타일 + 테마 3종 (M-10, D-9): 위 "노드 스타일 주석"
- 노드 자유 배치 (M-15): [검토 문서](docs/review-node-free-drag.md)만 작성, 결정 대기
- **완료 기준:** 단위 테스트 + E2E(`explorer-new-file`, `mindmap-keys`, `mindmap-style`)
- **2차 (UPDATE_NEEDS 다시 작성):**
  - 프리뷰 패널을 옆으로 늘리면 노드 상자만 커지고 내용은 그대로이던 문제 (M-14): 원인은 simple-mind-map이 기본으로 켜 두는 노드 폭 조절 손잡이(노드 양옆의 보이지 않는 4px 띠). 이 손잡이는 `customTextWidth`만 바꾸고 직접 만든 노드 HTML은 다시 그리지 않음 → `enableDragModifyNodeWidth: false`. 대신 패널에 오른쪽·아래 가장자리 손잡이 추가(모서리와 같은 로직, 방향만 다름), 끄는 동안 선택 테두리도 같이 늘림, 다시 그린 뒤 패널의 화면 위치를 그대로 두도록 뷰를 이동(왼쪽 가지에서 튀던 문제)
  - 패널 창 전체 보기 (M-16): ⛶ → `FullscreenPanel`(앱 창을 덮는 `position: fixed` 화면) 안에 `BlockList`(`range = sectionRange`). 열린 노드는 안정 키로 기억(인덱스 id는 편집 후 다른 노드를 가리킬 수 있음). 열려 있는 동안 마인드맵 단축키는 꺼짐
  - E2E: `mindmap-canvas`에 가장자리 드래그(안쪽 내용 폭, 화면 위치), 창 전체 보기 편집·닫기 2개
  - 패널의 펼치기 버튼(하위 노드 수)을 누르면 노드가 전부 두 벌로 겹쳐 그려지던 문제: 라이브러리가 펼친 노드를 그리는 도중에 새 데이터를 넣어서 이전 그림이 남음 → 그리는 중(`renderer.isRendering`)이면 끝난 뒤(`node_tree_render_end`)에 다시 그림. E2E 1개

### 이후 (v1.x)
- 타임라인·피시본 레이아웃, 마인드맵 이미지 내보내기
- 노드 자유 배치(M-15) — 검토 문서의 결정 사항이 정해지면
- 블록 드래그 이동(P-7), KaTeX/Mermaid(P-8)
- 파일 변경 감지, `.xmind` 가져오기 → 이후 내보내기 (PRD D-7)

> 남은 기간: 약 5~6주 (1인 기준)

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

## 7. 진행 상황

1. ✅ PRD 미결정 사항 확정 (D-1 ~ D-8)
2. ✅ Phase 0: 프로젝트 준비 + 라이브러리 검증
3. ✅ Phase 0.5: 탐색기 사이드바
4. ✅ Step 1 + Step 2: 문서 하나, 모드 셋 — 상단 `[Editor | Preview | MindMap]` 전환, Editor 편집·저장, Preview 렌더링, MindMap 읽기 전용 + 📄 카드
5. ✅ Step 3: 핵심 엔진 treeOps — `src/core/treeOps`: 이름 바꾸기 / 자식·형제 추가 / 삭제 / 이동, 결과는 최소 TextEdit 1개(실행 취소 1번). 예제 테스트 30개 + 무작위 문서 속성 테스트 5종(평소 400회, 5,000회로 검증)
6. ✅ Step 4: Preview 편집 — 블록 더블클릭 → 그 블록만 Milkdown 편집, 손대지 않으면 원문 그대로(P-9), 한국어 `/` 메뉴, 모든 모드에서 하나의 실행 취소(C-5), Editor ↔ Preview 위치 유지(C-3). MindMap 쪽 위치 유지는 Step 5에서
7. ✅ Step 5: MindMap 편집 — 드래그 이동, Tab/Enter/F2/Delete/방향키, 노드 위 이름 바꾸기 상자, 📄 카드 안 편집, 접힘 상태 유지, Editor/Preview ↔ MindMap 위치 유지. 모든 변경은 treeOps → 원문 수정 → 실행 취소 1번
8. ✅ Step 6: 다듬기 — 테마 전환, 새 파일/열기/다른 이름으로 저장, 탐색기 끌어다 놓기, 마지막 폴더·파일 다시 열기, 사이드바 너비 조절, 성능 개선(docs/performance.md), E2E 테스트, 앱 아이콘, Windows 설치 파일(NSIS, 3.4MB)
9. ✅ 추가: MindMap 우클릭 드래그 이동, 휠 확대/축소, 터치패드 두 손가락 이동·핀치 확대/축소(숨김 진단 표시 Ctrl+Alt+W), 노드를 미리보기 패널로 바꾸기, 패널 크기 드래그 조절 (PRD M-13, M-14)
10. ✅ Step 7 (UPDATE_NEEDS): 탐색기 우클릭 새 파일(C-10), 마인드맵 `Shift+Enter`·클릭 직후 키 입력 수정(M-5), 노드 색/스타일 팔레트와 테마 3종(M-10, D-9), 노드 자유 배치 검토 문서(M-15)
11. ✅ E2E `success-criteria`의 Preview 편집 테스트 3개 실패 수정: 개발 모드의 React StrictMode가 컴포넌트를 두 번 마운트하고 Milkdown `destroy()`는 비동기라, 블록 하나에 편집기가 잠깐(약 25ms) 2개 있었음. 편집기를 다음 틱에 만들고 첫 마운트의 타이머는 취소(`BlockEditor.tsx`, MindMap과 같은 방식). 설치판에는 영향 없던 개발 모드 전용 문제
12. ✅ UPDATE_NEEDS 2차: 프리뷰 패널 크기 조절 시 내용이 넓어지지 않던 문제 수정(M-14), 패널 창 전체 보기·편집(M-16)
13. ✅ UPDATE_NEEDS 3차 PR A (Preview): 클릭 한 번으로 편집 + 클릭 위치에 커서(`posAtCoords`; 누른 블록 기준이라 열린 편집기가 닫히며 글이 바뀌어도 맞는 블록), 편집기에 미리보기 스타일 적용(Crepe 크기·여백 덮어쓰기, 목록 표시 칸 2em), 줄 맨 앞 `/ ` 형식 메뉴(`formatMenu.ts`, ProseMirror 플러그인), 블록 테두리, `Ctrl+Shift+V` 모드 순환(캡처 단계에서 받아 붙여넣기보다 먼저), 복사 시 마크다운(`copyMarkdown.ts`, 일부 선택은 `htmlToMarkdown.ts`: hast → mdast → markdown). E2E `preview-editing` 8개
14. ✅ UPDATE_NEEDS 3차 PR B (파일 탭, PRD C-11): `Workspace`가 문서 하나 대신 탭 목록(`docs`) + 활성 탭을 가짐. 탭마다 CodeMirror를 계속 띄워 두어(안 보이는 탭은 숨김) 실행 취소 기록 유지, 위치·마인드맵 상태는 탭 id별 Map. Preview/MindMap은 활성 탭만 그리고, 편집은 그 뷰가 속한 탭의 편집기로 보냄(탭을 바꾸는 순간 끝난 블록 편집도 원래 파일로). `TabBar`: 끌어서 순서 바꾸기는 포인터 이벤트(데스크톱 앱은 파일 끌어다 놓기 때문에 HTML5 드래그가 꺼짐). 세션은 `markdownmap.openFiles`에 저장. E2E `tabs` 5개, 기존 테스트는 활성 탭 편집기를 보도록(`data-active`) 수정
15. ✅ UPDATE_NEEDS 3차 PR C (화면 분할, PRD C-12): 상태를 화면(pane, 최대 2) 단위로 — 화면마다 탭 목록·활성 탭·모드, 문서는 공유. 모드와 `Ctrl+1/2/3`·`Ctrl+Shift+V`는 App → Workspace(선택된 화면). 문서마다 원본 CodeMirror 하나를 화면들 위 공용 층(`.editor-layer`)에 두고 그 문서를 Editor 모드로 보는 첫 화면 위치에 배치(화면을 오가도 다시 만들지 않아 실행 취소 기록 유지). 같은 문서를 다른 화면도 Editor로 보면 `MirrorEditor`: 입력은 원본으로(`applyChanges`, 원본 기록에 쌓임), 원본 변경은 거울로(`attachMirror`, `synced` 표시로 되돌려 보내지 않음), 실행 취소는 원본 기록. 편집기 손잡이 객체가 바뀌면 거울이 다시 만들어지므로 ref 콜백을 문서별로 고정. 세션 형식 `{panes, focus, ratio}`(이전 형식도 읽음). E2E `split-view` 5개
16. ✅ v0.1.3 릴리스: 3차 변경(Preview 클릭 편집, 파일 탭, 화면 분할 등)을 GitHub Releases에 올림
17. ✅ 4차 PR D (Preview 제목 접기, PRD P-13): `core/outline/fold.ts`(접을 수 있는 제목 = 루트가 아닌 heading 노드, 숨길 블록 = 그 노드의 sectionRange 안 블록, `unfoldAt`, `foldToLevel`). 접힘은 문서별 `MindMapViewState.collapsed`(마인드맵과 같은 안정 키)를 그대로 쓰고, `listeners`로 같은 문서를 보는 다른 화면(마인드맵·Preview)에 알림. 접기 버튼은 제목 html 안에 넣어 블록 구조(`.preview-block > :first-child` 등)를 유지. E2E `preview-fold` 4개
18. ✅ 4차 PR E (콜아웃, PRD P-14): `core/markdown/callout.ts` — 원문 읽기·다시 쓰기(`parseCalloutSource`, `buildCallout`, `wrapInCallout`, `unwrapCallout`, `setCalloutColor`)와 remark-rehype `blockquote` 처리기(첫 줄이 `[!종류|색]`이면 아이콘·제목·본문 박스, 아니면 기본 인용). Preview와 마인드맵 패널 렌더링 모두 사용. 편집은 안쪽 내용만 Crepe에 넣고 저장할 때 `> `·표시를 다시 붙임. 우클릭 메뉴 `BlockMenu`(선택 블록 묶기·만들기·색·해제), 🎨 버튼, `/ ` 메뉴 항목(`formatMenuPlugin(extra)`, 편집기는 `cancel()` 후 블록 전체를 바꿈). 색 9개는 CSS 변수 `--callout` + `--callout-tint`(라이트 16%, 다크 26%). E2E `callout` 4개
19. ✅ v0.1.4 릴리스: 4차 변경(제목 접기, 콜아웃)을 GitHub Releases에 올림
20. ✅ 5차 (Preview 제목 구역 편집, PRD P-15): `core/markdown/sections.ts` — `headingLevels`(루트 제외 제목 단계), `splitSections`(가장 높은 단계 제목마다 구역, 숨은 블록에서 끊음), `sectionEdit`(편집 전후 최상위 블록을 LCS로 맞춰 같은 블록은 원문 그대로, 바뀐 블록만 교체 + 바뀐 부분만 TextEdit), `unescapeCalloutMarkers`, `wrapBlockInCallout`. `BlockList`는 구역(`.preview-block[data-section]`) 안에 블록(`.preview-sub[data-block]`)을 그려 접기·콜아웃·복사·우클릭은 블록 단위 그대로. 구역 안 블록은 마크다운 기본 간격을 써서 편집기와 위치가 같음. 커서 위치: Crepe 목록 항목이 다음 프레임에 처음 선택을 되돌려 놓아(목록이 있으면 커서가 맨 앞으로 가던 원인) 두 프레임 뒤에 커서를 놓고, 편집기 시작 시 맨 앞 위젯 때문에 생기던 첫 제목 여백도 없앰. 속도(개발 모드): 300블록 구역 열기 0.32초. E2E `preview-sections` 6개
21. ✅ v0.1.5 릴리스: 5차 변경(Preview 제목 구역 편집)을 GitHub Releases에 올림
22. ✅ v0.1.6 릴리스: Preview 편집 중 `Ctrl+B` 굵게 수정을 GitHub Releases에 올림
23. ✅ 6차 (M206 2·3번): 사진 표시(PRD P-16) — `core/markdown/images.ts`(`resolveImagePath`: md 파일 기준 상대·절대·`file:`·`%20` 경로, `findWikiImages`·`wikiImageText`: `![[a.png|300]]`을 `<img data-wiki>`로), `app/localImages.ts`(`ImageBaseContext`로 문서 경로·연 폴더를 받아 디스크에서 읽어 blob URL로 바꿈, `![[…]]`은 연 폴더에서 이름으로 찾기, 못 찾으면 `image-missing`). Preview 블록·마인드맵 패널은 렌더 뒤 `<img>`의 src만 바꾸고, 편집기(Milkdown)는 이미지 노드뷰로 보여 줌(문서의 경로는 그대로). Rust `read_image`(이미지 확장자만 읽음). 탐색기 상위 폴더(PRD C-13) — ↑ 버튼, Rust `allow_parent_folder`(이미 열 수 있는 폴더의 위 폴더를 권한에 추가), 원래 폴더 펼침, `paths.parentPath`. 단위 테스트 +7, E2E `images-explorer-up` 2개
24. ✅ v0.1.7 릴리스: 6차 변경(사진 표시, 탐색기 상위 폴더)을 GitHub Releases에 올림
25. ⏳ 남은 것: 자유 배치(M-15) 결정, 직접 사용해 보며 피드백 반영, 버전 정하기(v1.0)
