# MarkDownMap

하나의 마크다운 파일을 **Editor / Preview / MindMap** 세 가지 모드로 보고 편집하는 Windows 데스크톱 프로그램.

- 요구사항: [M205_PRD.md](M205_PRD.md) · 구현 계획: [M204_Plan.md](M204_Plan.md)
- 기술 검증: [docs/phase0-spike-report.md](docs/phase0-spike-report.md) · 성능 측정: [docs/performance.md](docs/performance.md) · 검토: [노드 자유 배치](docs/review-node-free-drag.md)
- 업데이트 요청 목록: [M206_Update_Plan.md](M206_Update_Plan.md)
- 구조: [M201_Architecture.md](M201_Architecture.md) · 요약: [M202_Architecture_Summary.md](M202_Architecture_Summary.md) · 변경 이력: [M203_CHANGELOG.md](M203_CHANGELOG.md) · 개발 환경: [S301_Environment_Setup.md](S301_Environment_Setup.md)

## 실행 / 설치

레포를 받은 폴더(최상위)에서 둘 중 하나를 더블클릭하세요. 둘 다 [Releases](https://github.com/Jun-Fwang/023_Git_MarkDownMap/releases)에서 최신 버전을 받아 SHA-256을 확인합니다.

| 파일 | 하는 일 |
|---|---|
| **`MarkDownMap_Run.bat`** | **설치 없이 실행.** 최신 실행 파일을 레포의 `portable\` 폴더(Git에는 안 올라감)에 받아 바로 실행합니다. 이미 최신 버전이 있으면 받지 않고 바로 실행하고, 인터넷이 안 되면 받아 둔 버전으로 실행합니다. 지울 때는 `portable\` 폴더만 지우면 됩니다. |
| `MarkDownMap_Install.bat` | 최신 설치 파일을 받아 설치 프로그램을 실행합니다(시작 메뉴에 등록, 제거는 Windows 설정의 앱 목록에서). |

- 레포가 공개라 GitHub 로그인 없이 받습니다. 받지 못하면 릴리스 페이지를 브라우저로 엽니다. 자세한 동작은 [scripts/install.ps1](scripts/install.ps1)에 있습니다.
- 설치하든 안 하든 앱 설정(테마, 마지막으로 연 폴더 등)은 `%LOCALAPPDATA%\com.junfwang.markdownmap`에 저장됩니다. 실행하려면 WebView2가 필요합니다(Windows 10/11에는 기본 포함).
- **자동 업데이트**: 설치한 앱은 켤 때마다 새 버전이 있는지 확인하고, 있으면 "지금 업데이트할까요?"라고 묻습니다. 저장 안 한 파일이 있으면 설치 전에 한 번 더 묻습니다. 포터블 실행 파일은 묻지 않습니다. `MarkDownMap_Run.bat`으로 켜면 최신 버전을 받아 실행합니다.
- 이 PC에서 직접 빌드했다면 `src-tauri\target\release\markdownmap.exe`를 바로 실행해도 됩니다(설치 없음).

직접 받으려면 Releases의 Assets에서 `MarkDownMap_<버전>_x64_portable.exe`(설치 없이 실행) 또는 `MarkDownMap_<버전>_x64-setup.exe`(설치)를 받습니다. 설치 파일을 실행하면 현재 사용자 계정에 설치됩니다(관리자 권한 필요 없음). 설치 파일은 코드 서명이 없어서 Windows가 "알 수 없는 게시자" 경고를 띄울 수 있습니다. "추가 정보 → 실행"을 누르면 설치됩니다.

## 사용법 요약

| 동작 | 방법 |
|---|---|
| 메뉴 | 메모장처럼 위쪽 `파일 · 편집 · 보기` 글자 메뉴. 오른쪽 끝 `Preview` 버튼과 `고급 모드 ▾`(Plain text · MindMap)로 모드 전환 · `보기`에서 탐색기·화면 분할·테마·문서 너비(좁게·보통·넓게·전체) |
| 모드 전환 | 기본은 `Preview` · 원문 편집(`Plain text`)과 `MindMap`은 `고급 모드 ▾`에서 고르기 · 고급 모드일 때 `Preview` 버튼(강조색)을 누르면 돌아옴 |
| 파일 | `Ctrl+N`·`Ctrl+T` 새 탭 · `Ctrl+O` 열기 · `Ctrl+S` 저장 · `Ctrl+Shift+S` 다른 이름으로 저장 · Windows 탐색기에서 폴더나 .md 파일을 창에 끌어다 놓기 |
| 탭 | 파일마다 탭 · 켜면 빈 "제목 없음" 탭 하나(마지막 탭을 닫아도 남음) · 탭 줄 `+`: 새 탭 · 빈 탭에서 파일을 열면 그 자리에 열림 · `Ctrl+Tab` / `Ctrl+Shift+Tab` 전환 · `Ctrl+W`, ✕, 가운데 클릭으로 닫기 · 끌어서 순서 바꾸기 · 다시 켜면 열려 있던 탭 복원 |
| 화면 분할 | 탭 줄 오른쪽 분할 버튼 · 탭 우클릭 · `Ctrl+\` · 탭을 오른쪽 끝으로 끌기 → 좌우 두 화면, 화면마다 탭과 모드가 따로 · 같은 파일을 양쪽에 열면 함께 바뀜 · 경계를 끌어 폭 조절 |
| 탐색기 | 기본은 숨김 · `보기 > 탐색기` 또는 `Ctrl+E` 표시/숨기기 (`Ctrl+B`는 굵게), `파일 > 폴더 열기`·폴더 끌어다 놓기도 탐색기를 보여 줌 · 오른쪽 경계를 끌어 너비 조절 · 우클릭 → 새 파일 · ↑ 버튼: 상위 폴더로 |
| Preview | 제목 구역(`##`마다 한 상자, 하위 제목 포함) 클릭 → 구역 전체를 그 자리에서 바로 편집(제목·목록을 이어서 선택·복사·붙여넣기) · 빈 줄 `/`: 블록 종류 메뉴 · 쓴 줄 맨 앞 `/ `: 그 줄 형식 바꾸기 · `Esc` 편집 끝내기 · `Shift+Enter`(또는 `Ctrl+Enter`) 줄바꿈 · `Ctrl+K` → `R`/`G`/`B` 글자 색(`X` 지우기, Plain text 모드에서도) · 복사하면 마크다운 · 제목 왼쪽 ▾/▸: 접기(마인드맵 접힘과 같음), 위쪽 "모두 접기 / 모두 펼치기 / ##까지" · 우클릭: 콜아웃으로 만들기·여러 블록 묶기·해제, 콜아웃의 🎨: 배경색 · md 옆 사진(`![](images/a.png)`, 옵시디언 `![[a.png]]`) 표시 · 표: 셀 클릭 → 그 셀만 바로 고치기(굵게·색은 서식 그대로, 링크 등이 있으면 마크다운으로, `Tab` 다음 셀, `Enter`/`Ctrl+Enter` 아래·위 셀, 방향키로 이웃 셀(↑↓는 셀 안 줄 먼저, ←→는 글 처음·끝에서), `Shift+Enter` 셀 안 줄바꿈(`<br>`로 저장), `Ctrl+B` 굵게, `Esc` 취소, `Ctrl+K` → `R`/`G`/`B` 글자 색(`X` 지우기), 표 옆 `표 복사`: 표 전체를 엑셀·워드에 표로 붙여넣기), 셀을 끌거나 `Shift+클릭`으로 여러 칸 선택 → `Ctrl+C`로 엑셀에 붙여넣기, 셀 우클릭 → 행·열 추가/삭제(여러 칸을 선택해 두면 그 행·열 모두), 열 경계를 끌어 너비 조절(파일에는 안 씀) |
| MindMap | 끌기: 노드 옮기기 · 우클릭 드래그 또는 터치패드 두 손가락 밀기: 화면 이동 · 휠 또는 터치패드 핀치: 확대/축소 · `Tab`/`Shift+Enter` 하위 · `Enter` 다음 · `F2` 이름 · `Delete` 삭제 · 📄 미리보기 카드 · ▣ 노드를 미리보기 패널로 (가장자리·모서리를 끌어 크기 조절, ⛶ 창 전체로 보며 편집) · 노드 우클릭 또는 🎨: 색·모양·굵게 (파일에 `<!-- mm:... -->` 주석으로 저장) · 툴바: 테마(기본/컬러풀/미니멀) |
| 공통 | `Ctrl+Z` / `Ctrl+Y` 모든 모드에서 하나의 실행 취소 기록(`편집` 메뉴에도) · `Ctrl+F` 찾기/바꾸기(Preview·Plain text) · `Ctrl++` / `Ctrl+-` / `Ctrl+휠` 화면 확대·축소, `Ctrl+0` 원래 크기 · `F1` 또는 `도움말 > 단축키 보기`: 단축키 목록 |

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

릴리스는 버전 태그를 푸시하면 GitHub Actions(`.github/workflows/release.yml`)가 만듭니다. 버전은 `package.json`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json` 세 곳을 같이 올립니다.

```bash
git tag v<버전>
git push origin v<버전>
```

릴리스에는 설치 파일(`MarkDownMap_<버전>_x64-setup.exe`), 업데이트 서명(`.sig`), 자동 업데이트가 읽는 `latest.json`, 포터블 실행 파일(`MarkDownMap_<버전>_x64_portable.exe`)이 올라갑니다.

**자동 업데이트 서명 키**: 업데이트 파일은 서명이 맞아야 설치됩니다. 개인 키는 이 PC의 `%USERPROFILE%\.tauri\markdownmap.key`(비밀번호 없음)에 있고, 같은 내용이 레포 Secrets `TAURI_SIGNING_PRIVATE_KEY`에 등록되어 있습니다. 공개 키는 `tauri.conf.json`의 `plugins.updater.pubkey`입니다. **개인 키를 잃어버리면 이미 설치된 앱에 업데이트를 보낼 수 없으니** 따로 백업해 두세요.

`pnpm tauri build`는 처음 실행할 때 설치 파일 제작 도구(NSIS)를 GitHub에서 `%LOCALAPPDATA%\tauri`로 내려받습니다.

앱 아이콘을 바꾸려면 `src-tauri/icons/source/app-icon.svg`를 고친 뒤 `pnpm tauri icon src-tauri/icons/source/app-icon.svg`를 실행합니다.
