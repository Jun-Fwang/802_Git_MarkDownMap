# MarkDownMap

하나의 마크다운 파일을 **Editor / Preview / MindMap** 세 가지 모드로 보고 편집하는 Windows 데스크톱 프로그램.

- 요구사항: [PRD.md](PRD.md) · 구현 계획: [PLAN.md](PLAN.md)
- 기술 검증: [docs/phase0-spike-report.md](docs/phase0-spike-report.md) · 성능 측정: [docs/performance.md](docs/performance.md)

## 설치

`MarkDownMap_<버전>_x64-setup.exe`를 실행하면 현재 사용자 계정에 설치됩니다(관리자 권한 필요 없음). 설치 파일은 코드 서명이 없어서 Windows가 "알 수 없는 게시자" 경고를 띄울 수 있습니다. "추가 정보 → 실행"을 누르면 설치됩니다.

## 사용법 요약

| 동작 | 방법 |
|---|---|
| 모드 전환 | `Ctrl+1` Editor · `Ctrl+2` Preview · `Ctrl+3` MindMap |
| 파일 | `Ctrl+N` 새 파일 · `Ctrl+O` 열기 · `Ctrl+S` 저장 · `Ctrl+Shift+S` 다른 이름으로 저장 · Windows 탐색기에서 폴더나 .md 파일을 창에 끌어다 놓기 |
| 탐색기 | `Ctrl+B` 표시/숨기기 · 오른쪽 경계를 끌어 너비 조절 |
| Preview | 블록 더블클릭 → 바로 편집 · `/` 블록 종류 메뉴 · `Esc` 편집 끝내기 |
| MindMap | 끌기: 노드 옮기기 · 우클릭 드래그: 화면 이동 · 휠: 확대/축소 · `Tab` 하위 · `Enter` 다음 · `F2` 이름 · `Delete` 삭제 · 📄 미리보기 카드 · ▣ 노드를 미리보기 패널로 |
| 공통 | `Ctrl+Z` / `Ctrl+Y` 모든 모드에서 하나의 실행 취소 기록 |

## 개발 환경

| 도구 | 용도 |
|---|---|
| Node.js 20+ / pnpm 10 | 프론트엔드 |
| Rust (stable) + MSVC C++ Build Tools + WebView2 | Tauri 데스크톱 빌드 ([설치 안내](https://tauri.app/start/prerequisites/)) |

```bash
pnpm install
pnpm dev          # 브라우저에서 실행 (http://localhost:1420, 메모리 데모 폴더 사용)
pnpm tauri dev    # 데스크톱 앱으로 실행
pnpm test         # 단위 테스트 (Vitest)
pnpm e2e          # E2E 테스트 (Playwright, 설치된 Microsoft Edge 사용)
pnpm lint         # ESLint + 타입 검사
pnpm tauri build  # 설치 파일 → src-tauri/target/release/bundle/nsis/
```

`pnpm tauri build`는 처음 실행할 때 설치 파일 제작 도구(NSIS)를 GitHub에서 `%LOCALAPPDATA%\tauri`로 내려받습니다.

앱 아이콘을 바꾸려면 `src-tauri/icons/source/app-icon.svg`를 고친 뒤 `pnpm tauri icon src-tauri/icons/source/app-icon.svg`를 실행합니다.
