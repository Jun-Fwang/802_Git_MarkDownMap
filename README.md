# MarkDownMap

하나의 마크다운 파일을 **Editor / Preview / MindMap** 세 가지 모드로 보고 편집하는 데스크톱 프로그램.

- 요구사항: [PRD.md](PRD.md)
- 구현 계획: [PLAN.md](PLAN.md)
- Phase 0 기술 검증 결과: [docs/phase0-spike-report.md](docs/phase0-spike-report.md)

## 개발 환경

| 도구 | 용도 |
|---|---|
| Node.js 20+ / pnpm 10 | 프론트엔드 |
| Rust (stable) + MSVC C++ Build Tools + WebView2 | Tauri 데스크톱 빌드 ([설치 안내](https://tauri.app/start/prerequisites/)) |

```bash
pnpm install
pnpm dev          # 브라우저에서 실행 (http://localhost:1420)
pnpm tauri dev    # 데스크톱 앱으로 실행 (Rust 필요)
pnpm test         # 단위 테스트
pnpm lint         # ESLint + 타입 검사
```
