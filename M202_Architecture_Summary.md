# M202_Architecture_Summary — MarkDownMap

> 상세 내용은 [M201_Architecture.md](M201_Architecture.md)를 참고하세요.

- **무엇**: 마크다운 파일 하나를 Editor / Preview / MindMap 세 모드로 편집하는 Windows 데스크톱 앱 (Tauri 2 + React 19 + TypeScript).
- **핵심 원칙**: 텍스트는 CodeMirror 상태 하나에만 있고, 모든 모드의 편집은 원문 범위 교체(TextEdit)로 반영됩니다 → 실행 취소 공통, 편집 안 한 원문은 그대로.
- **화면**: Windows 메모장처럼 글자 메뉴(`파일 · 편집 · 보기 · 도움말`) + 파일 탭(`+`로 새 탭, 항상 1개 이상). 모드 전환은 메뉴 줄 오른쪽 끝, 폴더 탐색기는 기본 숨김(`Ctrl+E`).
- **주요 폴더**: `src/app`(화면: Workspace·메뉴 줄·탭·탐색기·모드 뷰), `src/core`(순수 로직: fs, markdown, outline, treeOps), `src-tauri`(Rust 셸·파일 권한), `e2e`(Playwright).
- **배포·업데이트**: 버전 태그(`v*`)를 푸시하면 GitHub Actions가 릴리스를 만들고, 설치된 앱은 켤 때 새 버전을 확인해 업데이트를 묻습니다(`src/app/updater.ts`).
- **실행**: `pnpm dev`(브라우저 데모), `pnpm tauri dev`(데스크톱), 배포본은 `MarkDownMap_Run.bat`/`MarkDownMap_Install.bat` → 자세한 방법은 [S301_Environment_Setup.md](S301_Environment_Setup.md).
- **문서**: 요구사항 [M205_PRD.md](M205_PRD.md), 구현 계획 [M204_Plan.md](M204_Plan.md), 업데이트 요청 [M206_Update_Plan.md](M206_Update_Plan.md).
