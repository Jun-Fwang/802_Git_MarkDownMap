# CHANGELOG

변경 이력입니다. 2026-11-14 이전 항목은 Git 커밋 기록(날짜별, 최신순)을 옮긴 것입니다.

---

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

