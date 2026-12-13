# CHANGELOG

변경 이력입니다. 2026-11-14 이전 항목은 Git 커밋 기록(날짜별, 최신순)을 옮긴 것입니다.

---

## [2026-12-13] 세션 규칙

### Added
- `CLAUDE.md`: 세션 규칙. `main` 에 바로 push (push 전 `pnpm lint`·`test`·`build`), 릴리스 태그는 먼저 묻기, 서명 키·`pubkey` 보호, 코드에는 C번호를 붙이지 않음, `S302` 대신 `package.json`·`Cargo.toml`.

## [2026-12-13] v0.1.8 릴리스

### Changed
- 버전 0.1.7 → 0.1.8 (자동 업데이트 포함). 이 버전부터 설치한 앱은 새 버전이 나오면 알려 줍니다(0.1.7 이하는 한 번 직접 설치해야 함).

## [2026-12-13] 자동 업데이트, 릴리스 자동화, 레포 공개

### Added
- 자동 업데이트(PRD C-14): 앱이 켜지고 3초 뒤 GitHub Releases의 `latest.json`으로 새 버전을 확인하고, 있으면 "지금 업데이트할까요?"를 묻습니다. 내려받은 뒤 저장 안 한 파일이 있으면 한 번 더 묻고 설치(앱 재시작). 오프라인이면 조용히 넘어감. `tauri-plugin-updater`, `src/app/updater.ts`.
- `.github/workflows/release.yml`: `v*` 태그 푸시 → Windows에서 빌드해 설치 파일·서명·`latest.json`·포터블 exe를 릴리스에 올림.

### Changed
- 레포를 공개로 전환. 받기 스크립트(`scripts/install.ps1`)가 GitHub 로그인 없이 받고, 바뀐 레포 이름(`802_Git_MarkDownMap`)을 씀.
- 커밋 기록의 작성자 이메일을 GitHub noreply 주소로 바꿈(기록 재작성, 태그 포함).

## [2026-11-15] v0.1.7 릴리스

### Changed
- 버전 0.1.6 → 0.1.7 (사진 표시, 탐색기 상위 폴더 버튼 포함), GitHub Releases에 설치 파일·포터블 실행 파일 게시.

## [2026-11-15] 사진 표시, 탐색기 상위 폴더 (M206 2·3번)

### Fixed
- md 파일에 넣은 사진이 보이지 않던 문제(PRD P-16): 상대 경로를 앱 기준이 아니라 **md 파일이 있는 폴더 기준**으로 찾아 디스크에서 읽어 보여 줌. Preview 읽기·편집 중, 마인드맵 패널 모두. `%20`·`file:///`·절대 경로도 처리. 못 찾은 사진은 점선 상자로 표시.

### Added
- 옵시디언식 사진 넣기 `![[a.png]]`, `![[a.png|300]]`(너비): md 옆 → 연 폴더 안에서 이름으로 찾기.
- 탐색기 ↑ "상위 폴더로" 버튼(PRD C-13): 한 단계 위 폴더를 열고 원래 폴더는 펼쳐 둠.
- Rust 명령 `read_image`, `allow_parent_folder`. 단위 테스트 +7(`images.test.ts`, `parentPath`), E2E `images-explorer-up` 2개.

## [2026-11-15] v0.1.6 릴리스

### Changed
- 버전 0.1.5 → 0.1.6 (Preview 편집 중 `Ctrl+B` 굵게 수정 포함), GitHub Releases에 설치 파일·포터블 실행 파일 게시.

## [2026-11-15] Preview 편집 중 Ctrl+B 굵게

### Fixed
- Preview 편집기 안에서 `Ctrl+B`가 탐색기 사이드바 토글에 먼저 잡혀 글자를 굵게 할 수 없던 문제. 편집기 안에서는 굵게, 그 밖에서는 지금처럼 사이드바 표시/숨기기.

## [2026-11-15] v0.1.5 릴리스

### Changed
- 버전 0.1.4 → 0.1.5 (Preview 제목 구역 편집 포함), GitHub Releases에 설치 파일·포터블 실행 파일 게시.

## [2026-11-15] Preview 제목 구역 편집 (M206 1번)

### Changed
- Preview를 블록 단위가 아니라 **제목 구역** 단위로 보여 주고 편집(PRD P-15). 구역은 가장 높은 단계 제목(보통 `##`)마다, 하위 제목 포함. 테두리도 구역마다 하나(P-11).
- 구역을 클릭하면 구역 전체가 하나의 편집기로 열려 제목·목록·문단을 이어서 선택·복사·지우기·덮어쓰기, 구조가 섞인 마크다운 붙여넣기 가능.
- 편집기 안 `/ ` → "콜아웃"은 커서가 있는 블록만 콜아웃으로 바꿈.

### Fixed
- 목록이 있는 블록을 클릭해 편집할 때 커서가 클릭한 곳이 아니라 맨 앞으로 가던 문제(Crepe 목록 항목의 선택 복원).
- 편집기가 열리는 순간 첫 제목 위에 여백이 생겨 커서가 한 줄 위에 놓이던 문제.
- 편집을 시작할 때 아래쪽 "+ 끝에 블록 추가" 버튼이 사라져 화면이 위로 튀던 문제(버튼 자리를 유지). 클릭 위치는 구역 기준 상대 위치로 기억해 화면이 움직여도 커서가 맞는 곳에 놓임.

### Added
- `src/core/markdown/sections.ts`(구역 나누기, 블록 단위 비교로 바뀐 블록만 반영) + 단위 테스트 10개, E2E `preview-sections` 6개.

## [2026-11-14] 파일 번호 체계 적용

### Changed
- 파일 이름을 번호 체계(`C0xx` 코드, `M2xx` 문서, `S3xx` 환경 설정)로 변경하고, 코드·문서 안의 파일명 참조도 함께 수정.
  - `PLAN.md` → `M204_Plan.md`
  - `PRD.md` → `M205_PRD.md`
  - `UPDATE_NEEDS.md` → `M206_Update_Plan.md`

### Added
- `M201_Architecture.md` 신규 작성
- `M202_Architecture_Summary.md` 신규 작성
- `M203_CHANGELOG.md` 신규 작성
- `S301_Environment_Setup.md` 신규 작성

## [2026-11-10]

- Merge pull request #13 from Jun-Fwang/release/v0.1.4 (`33c1883`)
- 버전 0.1.4 (`11c1592`)
- Merge pull request #12 from Jun-Fwang/feat/callout (`e80750c`)
- Preview: 콜아웃 블록과 배경색 (`2fff0d0`)
- Merge pull request #11 from Jun-Fwang/feat/preview-fold (`d8b2845`)
- Preview: 제목 접기 (마인드맵 접힘과 연동) (`5c47f0e`)
- Merge pull request #10 from Jun-Fwang/release/v0.1.3 (`166e5cb`)
- 버전 0.1.3 (`654c0f3`)
- Merge pull request #9 from Jun-Fwang/feat/split-view (`990624e`)
- 화면 분할: 좌우 두 화면, 화면마다 탭과 모드, 같은 파일은 함께 편집 (`9152c69`)
- Merge pull request #8 from Jun-Fwang/feat/file-tabs (`ab957f6`)
- 파일 탭: 여러 파일을 VS Code처럼 탭으로 열기 (`9e22a6d`)
- Merge pull request #7 from Jun-Fwang/feat/preview-editing (`70cf642`)
- Preview: 클릭 편집, 미리보기 모양 그대로 편집, 줄 형식 메뉴, 블록 테두리, 모드 순환, 마크다운 복사 (`2f2dbc3`)
- update_Needs (`2aa8b2d`)

## [2026-11-09]

- Merge pull request #6 from Jun-Fwang/release/v0.1.2 (`3e5bdc8`)
- 버전 0.1.2 (`c903231`)
- Merge pull request #5 from Jun-Fwang/fix/panel-expand-double-render (`da8a4af`)
- 마인드맵: 패널의 펼치기 버튼을 누르면 노드가 두 벌로 겹쳐 그려지던 문제 수정 (`afb11c8`)
- Merge pull request #4 from Jun-Fwang/chore/remove-tsbuildinfo (`fe7617a`)
- 빌드 부산물(*.tsbuildinfo) 제거 및 무시 (`dbb1166`)
- Merge pull request #3 from Jun-Fwang/fix/panel-resize-fullscreen (`8574989`)
- 마인드맵 프리뷰 패널: 크기 조절 시 내용이 넓어지지 않던 문제 수정, 창 전체 보기 추가 (`8648c14`)
- Update_needs (`9b0286a`)
- Merge pull request #2 from Jun-Fwang/fix/preview-double-editor (`1f6dba7`)
- Preview: create the block editor on the next tick (one editor only) (`7ad8501`)
- Merge pull request #1 from Jun-Fwang/feature/update-needs (`1b5e9e4`)
- Docs: UPDATE_NEEDS results, PRD v0.4, PLAN Step 7, free-drag review (`4e417af`)
- MindMap: node color/style saved in the markdown, three themes (`a677d72`)
- MindMap: Shift+Enter adds a child; keys right after a click work (`5452148`)
- Explorer: right-click menu to create a new markdown file (`23141cd`)
- UpdateNeed Input (`51c958b`)
- ﻿PLAN: note touchpad gestures and wheel diagnostics (`2b5e830`)
- MindMap: hidden wheel diagnostics (Ctrl+Alt+W) (`b5bd5f5`)
- MindMap: touchpad two-finger pan and pinch zoom (`07be306`)

## [2026-11-08]

- Add MarkDownMap_Run.bat: run the latest version without installing (`d676d85`)
- Version 0.1.1 (`11bb3bc`)
- MindMap: resize preview panels by dragging their corner (`9dc8fe6`)
- Add MarkDownMap_Install.bat: download and run the latest installer (`c5a3b4d`)
- README: install, usage and build instructions; PLAN: Step 6 done (`a19310a`)
- MindMap: right-drag panning, wheel zoom, nodes as preview panels (`7130a7b`)
- Performance pass and end-to-end tests (`ff80446`)
- Reopen last folder and file; resizable sidebar (`a7151c4`)
- New file, open file, Save As (PRD C-1) (`6c4a83c`)
- Theme switch: system / light / dark (PRD C-6) (`0110583`)
- Open folders and .md files dragged in from Windows Explorer (`64ed4b1`)
- Step 5: edit the document from the mind map (`6c910c9`)
- Step 4: edit in Preview, one block at a time (`e6982e2`)
- Step 3: treeOps engine (mind-map edits as markdown changes) (`6927c53`)
- One document, three modes: Editor / Preview / MindMap (`0cda8b8`)
- Add VS Code-style explorer sidebar (`dcdeb09`)
- Verify Tauri desktop build; add Cargo.lock (`44b5b2e`)
- Phase 0: scaffold Tauri + React app and validate libraries (`e06773e`)
- Resolve PRD open questions (D-1 to D-8) and align plan (`906f026`)
- Add PRD and implementation plan (`5af218e`)

