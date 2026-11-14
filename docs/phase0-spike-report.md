# Phase 0 기술 검증 보고서

> 2026-11-08 · [M204_Plan.md](../M204_Plan.md) Phase 0
> 실행했던 화면: `#/spike/mindmap`, `#/spike/milkdown` — 2026-11-08 Step 1에서 삭제됨 (커밋 `dcdeb09`에서 볼 수 있음). 결과는 `src/app/modes/`에 반영됨

## 결론

| 라이브러리 | 판정 | 요약 |
|---|---|---|
| **simple-mind-map** 0.14.0-fix.3 (MIT) | ✅ 채택 | 커스텀 버튼 노드, 드래그 가로채기, 레이아웃 전환이 모두 동작. 어댑터에서 처리할 주의점 3가지 확인 (아래) |
| **Milkdown Crepe** 7.23.0 (MIT) | ✅ 채택 (조건부) | 슬래시 메뉴·서식 툴바·단축 입력이 기본 제공. 단, **편집하지 않아도 원문 서식을 바꾸므로** PLAN 2.4의 "블록 단위 부분 편집"이 **필수**임이 확인됨 |
| **Tauri 2** | ✅ 확인 | `pnpm tauri dev`로 데스크톱 창(MarkDownMap, 1200×800) 실행 확인. 첫 Rust 빌드 약 4분 |

PLAN의 기술 스택은 변경 없이 그대로 진행한다.

## 1. simple-mind-map

### 확인한 것

| 항목 | 결과 | 방법 |
|---|---|---|
| 노드 안에 📄 버튼 넣기 | ✅ | `isUseCustomNodeContent` + `customCreateNodeContent`로 HTML 노드를 직접 생성. 노드 크기는 라이브러리가 자동 측정 |
| 버튼 클릭이 노드 드래그/선택과 충돌하지 않음 | ✅ | 버튼의 `mousedown`에서 `stopPropagation()` |
| 드래그 결과를 **가로채서 우리 모델에 적용** | ✅ | `beforeDragEnd({overlapNodeUid, prevNodeUid, nextNodeUid, beingDragNodeList})` → 우리 모델 이동 → `return true`로 라이브러리 자체 이동 취소 → `setData()`로 다시 그림. "자식으로 넣기"와 "형제 사이에 넣기" 둘 다 확인 |
| 자기 하위 노드로 드래그 | ✅ 막힘 | 라이브러리가 대상을 주지 않고, 우리 `moveNode`도 거부 (단위 테스트) |
| 레이아웃 전환 | ✅ | 마인드맵, 논리 구조, 조직도, 목록, 타임라인, 피시본 모두 `setLayout()`으로 전환됨 |
| 노드에 붙는 미리보기 카드, 이동/확대 시 따라가기 | ✅ | 노드 SVG 그룹의 화면 좌표 + `view_data_change` / `node_tree_render_end` 이벤트 |

### 어댑터(Phase 4)에서 반드시 처리할 것

1. **`destroy()` 중 비동기 렌더링 충돌.** 첫 렌더링이 끝나기 전에 `destroy()`하면 라이브러리 내부에서 `el`이 `null`이 되어 오류가 난다 (React StrictMode의 이중 마운트에서 재현됨). → 생성은 다음 tick으로 미루고, 정리할 때 대기 중인 생성을 취소한다. 모드를 빠르게 전환하는 경우를 대비해 어댑터는 "렌더링 중이면 끝난 뒤 destroy"까지 처리해야 한다.
2. **`destroy()`가 컨테이너의 `innerHTML`을 비움.** 라이브러리 컨테이너 안에 React 요소(카드 등)를 두면 안 된다. → 컨테이너를 라이브러리 전용으로 두고, 카드 레이어는 형제 요소로 둔다.
3. **노드 HTML의 글자 선택.** 사용자가 노드 글자를 누른 채 끌면 드래그 대신 글자 선택이 일어난다. → 노드 콘텐츠에 `user-select: none`.

### 아직 확인하지 않은 것 (Phase 4에서)

- 커스텀 노드에서 라이브러리 기본 이름 편집(더블클릭, F2)이 동작하는지. 동작하지 않으면 `node_dblclick` 이벤트에서 직접 입력창을 띄운다 (어차피 이름 변경은 우리 treeOps로 처리해야 함).
- 노드 1,000개 성능.
- 패키지에 TypeScript 타입이 없어 `src/types/simple-mind-map.d.ts`에 쓰는 API만 직접 선언했다.

## 2. Milkdown Crepe

### 확인한 것

| 항목 | 결과 |
|---|---|
| GFM 렌더링 (표, 체크리스트, 코드 블록, 인용) | ✅ |
| `/` 슬래시 메뉴 → 블록 유형 변경 | ✅ "Heading 2"를 고르고 입력하면 `## 새 제목`으로 정확히 직렬화 |
| 메뉴 글자 | 영어. 한국어 문구는 Crepe의 `featureConfigs`로 바꾼다 (Phase 3) |

### ⚠️ 원문 서식 변경 (PRD P-9 관련)

예제 문서를 **열기만 하고 아무것도 고치지 않았는데** 직렬화 결과가 원문과 3줄 달랐다.

| 원문 | Milkdown 직렬화 결과 | 원인 |
|---|---|---|
| `\| 1 \| 2 \|` | `\| 1   \| 2   \|` | 표 칸 너비를 맞춤 |
| `- [ ] 할 일` | `* [ ] 할 일` | 문서 전체 목록 기호를 첫 목록의 기호(`*`)로 통일 |
| `- [x] 끝난 일` | `* [x] 끝난 일` | 위와 같음 |

→ 문서 전체를 Milkdown에 넣고 저장하면 사용자가 손대지 않은 부분까지 바뀐다. 그래서 PLAN 2.4대로 진행한다.

- 더블클릭한 **블록 하나만** Milkdown에 넣는다.
- 편집이 끝나면 **그 블록 범위만** 원문에 반영한다.
- 직렬화 결과를 원본 블록을 다시 직렬화한 결과와 비교해 같으면 **아무것도 반영하지 않는다**.

Phase 3에서 이 비교 로직을 단위 테스트로 고정한다.

## 3. 개발 환경

| 도구 | 상태 |
|---|---|
| Node.js 24.14 / pnpm 10.34 | ✅ |
| WebView2 | ✅ 설치되어 있음 |
| Rust (rustup) | ✅ 1.99.1, stable-x86_64-pc-windows-msvc (2026-11-08 설치) |
| MSVC C++ Build Tools | ✅ Visual Studio 2022 Build Tools, C++ 데스크톱 워크로드 (2026-11-08 설치) |

`pnpm tauri dev`로 데스크톱 앱이 실행되는 것을 확인했다. 첫 빌드는 crate 349개를 컴파일하느라 약 4분 걸리고, 이후에는 바뀐 부분만 다시 빌드한다. 브라우저(`pnpm dev`)로도 계속 개발할 수 있지만, 파일 열기/저장(Phase 1)부터는 데스크톱 앱으로 검증한다.

## 4. 만든 것

- Tauri 2 + React 19 + TypeScript + Vite 프로젝트 (`src-tauri/`, 창 제목과 크기 설정)
- ESLint, Prettier, Vitest(단위 테스트 9개 통과), GitHub Actions CI (lint → test → build)
- 스파이크 화면: `src/spikes/mindmap/`, `src/spikes/milkdown/`
- 스파이크 모델 `src/spikes/mindmap/spikeTree.ts`: 드래그 결과를 우리 트리에 적용하는 `moveNode`와 테스트. Phase 2에서는 텍스트 기반 `core/treeOps`로 대체한다.
