# S301_Environment_Setup — 개발 환경 설치

> 의존 패키지는 `package.json` / `pnpm-lock.yaml`(프론트엔드)과 `src-tauri/Cargo.toml`(Rust)로 관리합니다. 배포본 실행·설치는 [README.md](README.md)의 「실행 / 설치」를 참고하세요.

## 1. 개발 환경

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

릴리스를 만들 때는 두 파일을 함께 올립니다(두 bat가 각각 찾는 이름).

```bash
cp src-tauri/target/release/markdownmap.exe MarkDownMap_<버전>_x64_portable.exe
gh release create v<버전> src-tauri/target/release/bundle/nsis/MarkDownMap_<버전>_x64-setup.exe MarkDownMap_<버전>_x64_portable.exe
```

`pnpm tauri build`는 처음 실행할 때 설치 파일 제작 도구(NSIS)를 GitHub에서 `%LOCALAPPDATA%\tauri`로 내려받습니다.
