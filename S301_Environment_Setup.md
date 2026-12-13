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

릴리스는 버전 태그를 푸시하면 GitHub Actions(`.github/workflows/release.yml`)가 만듭니다. 버전은 `package.json`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json` 세 곳을 같이 올립니다.

```bash
git tag v<버전>
git push origin v<버전>
```

릴리스에는 설치 파일(`MarkDownMap_<버전>_x64-setup.exe`), 업데이트 서명(`.sig`), 자동 업데이트가 읽는 `latest.json`, 포터블 실행 파일(`MarkDownMap_<버전>_x64_portable.exe`)이 올라갑니다.

**자동 업데이트 서명 키**: 업데이트 파일은 서명이 맞아야 설치됩니다. 개인 키는 이 PC의 `%USERPROFILE%\.tauri\markdownmap.key`(비밀번호 없음)에 있고, 같은 내용이 레포 Secrets `TAURI_SIGNING_PRIVATE_KEY`에 등록되어 있습니다. 공개 키는 `tauri.conf.json`의 `plugins.updater.pubkey`입니다. **개인 키를 잃어버리면 이미 설치된 앱에 업데이트를 보낼 수 없으니** 따로 백업해 두세요.

`pnpm tauri build`는 처음 실행할 때 설치 파일 제작 도구(NSIS)를 GitHub에서 `%LOCALAPPDATA%\tauri`로 내려받습니다.
