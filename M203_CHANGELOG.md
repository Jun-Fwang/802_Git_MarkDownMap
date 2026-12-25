# CHANGELOG

변경 이력입니다. 2026-11-14 이전 항목은 Git 커밋 기록(날짜별, 최신순)을 옮긴 것입니다.

---

## [2026-12-25] 레포 이름을 023_Git_MarkDownMap 으로 변경

### Changed
- 프로젝트 번호를 802에서 023으로 바꿈(GitHub 레포, 로컬 폴더, 문서, 받기 스크립트 `scripts/install.ps1`). 옛 주소는 GitHub이 새 주소로 넘겨 주므로 설치된 앱의 자동 업데이트는 그대로 된다. 앱의 업데이트 주소(`tauri.conf.json` 의 `endpoints`)도 새 주소로 바꿨고, 다음 릴리스부터 적용된다. v0.1.24 이하는 옛 주소를 쓰므로 옛 이름 `802_Git_MarkDownMap` 으로 새 레포를 만들면 이 연결이 끊기므로 만들지 않는다.

## [2026-12-23] v0.1.24 릴리스

### Fixed
- 새 탭(`+`, `Ctrl+N`·`Ctrl+T`)이 Plain text 모드로 열리던 것: 이제 항상 Preview로 연다. 처음 설치했을 때도 Preview로 시작.
- 괄호·`%` 옆에서 시작하거나 끝나는 굵게가 저장 뒤 굵게가 아니게 되고, 그 표 셀이 원문으로 열리던 것.
- `__굵게__`·`&amp;`·`\*`가 있는 표 셀도 서식 그대로 편집.

## [2026-12-23] 새 탭은 Preview로 열기 (M206 45번, PRD C-2, C-15)

### Fixed
- 새 탭(`+`, `Ctrl+N`·`Ctrl+T`, 파일 > 새 탭)이 Plain text 모드로 열리던 것: Editor가 주 모드이던 때의 동작이 남아 있었다. 이제 그쪽이 Plain text·MindMap이었어도 새 탭은 Preview로 연다. 전에는 새 탭을 한 번 만들면 Plain text가 기억되어 다음에 켤 때도 Plain text로 시작했다.
- 처음 설치했을 때와, 분할한 오른쪽의 모드를 몰라 복원할 때 Plain text 대신 Preview로 시작한다.
- 마지막 탭을 닫아 저절로 생기는 빈 탭은 전처럼 그쪽 모드를 그대로 둔다.

## [2026-12-23] 굵게 넣은 표 셀이 원문으로 열리던 것 (M206 44번, PRD P-21)

### Fixed
- 괄호·`%` 같은 기호에서 시작하거나 끝나는 굵게(`배(국산)`의 `(국산)`, `50%를`의 `50%`)가 저장되면 굵게가 아니게 되던 것: 마크다운에서는 글자와 기호 사이의 `**`가 굵게로 읽히지 않는다. 이제 그 옆 글자를 문자 코드로 써서(`&#xBC30;**(국산)**`) GitHub 등 어디서나 굵게로 읽힌다. 문서 편집기와 표 셀의 `Ctrl+B` 둘 다. 전에는 문서 편집기가 다시 저장할 때 이 `**`를 `\*\*`로 바꿔, 그 셀을 누르면 원문으로 열렸다.
- 굵게가 `__굵게__`·`&amp;` 같은 특수문자 코드·`\*`로 쓰인 셀도, 다시 썼을 때 모양이 같으면 서식 그대로 편집한다. 고치지 않고 나오면 원문은 그대로.

## [2026-12-23] v0.1.23 릴리스

### Fixed
- 표에서 여러 칸을 선택하고 우클릭 → 행·열 삭제하면 선택한 행·열을 모두 한 번에 지운다.
- 번호 목록이 편집할 때 달라 보이던 것: 항목 사이에 빈 줄을 둔 목록의 간격, 번호 위치를 Preview와 같게.

## [2026-12-23] 여러 칸을 선택하고 행·열 삭제 (M206 43번, PRD P-17)

### Fixed
- 표에서 여러 칸을 선택하고 우클릭 → 행 삭제·열 삭제를 하면 우클릭한 칸의 행·열 하나만 지워지던 것: 선택한 행·열을 모두 한 번에 지운다(`행 3개 삭제`·`열 2개 삭제`). 행·열 추가는 선택 범위 위·아래·왼쪽·오른쪽에. 선택 밖을 우클릭하면 그 셀만.

## [2026-12-23] 번호 목록이 편집할 때 달라 보이던 것 (M206 42번, PRD P-3)

### Fixed
- 항목 사이에 빈 줄을 둔 목록이 편집기에서는 항목이 붙어 보여, 클릭하면 아래 내용이 위로 당겨지던 것: 편집기도 Preview처럼 항목 사이를 띄운다.
- 편집 중 `1.` 같은 번호가 Preview보다 왼쪽(약 4px)에 그려지던 것: Preview처럼 글자 바로 앞에 붙인다.

## [2026-12-21] v0.1.22 릴리스

### Added
- Preview에서 `Ctrl+F`로 찾기·바꾸기.

### Changed
- 상단 모드 버튼을 `Preview`와 `고급 모드 ▾`(Plain text · MindMap)로 정리하고, Editor 모드 이름을 `Plain text`로 바꿈. 모드 단축키(`Ctrl+1/2/3`, `Ctrl+Shift+V`)는 없앰.

## [2026-12-21] 모드 버튼 정리, Preview 찾기·바꾸기 (M206 41번, PRD C-2·P-24)

### Added
- Preview에서 `Ctrl+F`로 찾기·바꾸기(P-24): 보이는 글자에서 찾아 칠하고 `Enter`/`Shift+Enter`로 이동, `바꾸기`·`모두 바꾸기`는 마크다운 원문에서 바꿈(링크 주소·HTML 태그는 그대로). `편집 > 찾기 / 바꾸기`도 Preview에서 열림.

### Changed
- 상단 모드 버튼: `Preview` 버튼과 `고급 모드 ▾`만 남기고, `고급 모드 ▾` 목록에서 `Plain text`·`MindMap`을 고름. 고급 모드일 때 `Preview` 버튼을 강조색으로 표시.
- Editor 모드 이름을 `Plain text`로 바꿈.
- 모드 단축키 `Ctrl+1`·`Ctrl+2`·`Ctrl+3`·`Ctrl+Shift+V`와 `보기 > 다음 모드` 메뉴를 없앰.

## [2026-12-21] v0.1.21 릴리스

### Added
- 엑셀에서 복사한 여러 칸을 기존 표 셀에서 `Ctrl+V` 하면 그 셀부터 덮어쓴다(모자라면 행·열 추가). 여러 칸을 선택해 둔 경우와 구역 편집기 안의 표에서도 같다.

## [2026-12-21] 엑셀 범위를 기존 표에 붙여넣기 (M206 40번, PRD P-23)

### Added
- 엑셀에서 복사한 여러 칸을 표 셀에서 `Ctrl+V` 하면 그 셀부터 오른쪽·아래로 덮어쓴다(엑셀과 같음). 표가 모자라면 행·열을 더하고, 붙여넣은 칸은 선택된 상태. 여러 칸을 선택해 두고 붙여넣으면 맨 왼쪽 위 칸부터, 한 칸짜리 글이면 선택한 칸 모두에.

### Fixed
- 표 셀에 엑셀 범위를 붙여넣으면 모든 칸이 탭과 함께 한 셀에 들어가던 것, 여러 칸을 선택해 두고 붙여넣으면 아무 일도 없던 것.
- 구역 편집기 안의 표에 엑셀 범위를 붙여넣으면 표가 세 개로 나뉘던 것.

## [2026-12-21] v0.1.20 릴리스

### Fixed
- 표 셀을 고치다 제목 등 다른 곳을 클릭하면 화면이 깜빡이고 표 배치가 순간 달라지던 것: 편집기가 준비될 때까지 Preview 모습을 유지하고, 열 너비를 정하지 않은 넓은 표도 편집기에서 Preview와 같게 배치.

## [2026-12-21] 표 셀 편집 중 제목을 클릭하면 화면이 깜빡이고 표가 달라지던 것 (M206 39번, PRD P-15·P-17)

### Fixed
- Preview에서 다른 곳을 클릭해 편집기가 열릴 때, 편집기가 준비되는 동안(약 0.1초) 그 자리가 비어 화면이 깜빡이던 것: 준비될 때까지 Preview 모습을 그대로 두고 편집기가 준비되면 한 번에 바꾼다.
- 열 너비를 정하지 않은 넓은 표가 편집기에서 페이지보다 넓게 펼쳐지고 칸 글이 위로 붙어, Preview와 배치가 달라지던 것: 편집기 표도 Preview처럼 긴 단어를 나눠 페이지 너비에 맞추고 칸 글을 가운데에 둔다.

## [2026-12-20] v0.1.19 릴리스

### Fixed
- Windows 줄 끝(`\r\n`) md 파일에서 표 셀을 고치고 저장하면 쓴 글자가 사라지던 것. 파일은 원래 줄 끝 그대로 저장.
- 편집기 안에서 표를 고치면 표 전체의 칸 공백이 다시 정렬돼 저장되던 것(바뀐 행만 다시 씀).

### Changed
- 표 밖을 클릭해 문서가 편집기로 열려도 표는 Preview와 같은 모양·열 너비, 셀 클릭은 그 자리에 커서.

## [2026-12-20] 편집기 안의 표를 Preview 표와 같게 (M206 38번, PRD P-17)

### Changed
- 표 밖을 클릭해 문서 전체가 편집기로 열려도 표가 Preview와 같은 모양: 셀 안 문단의 아래 여백(행이 15px 높아지던 것)·흐린 테두리를 없애고, Preview에서 끌어 맞춘 열 너비도 쓴다.
- 정렬을 정하지 않은 표 머리글 칸은 Preview에서도 왼쪽 정렬(편집기는 왼쪽 정렬과 구분하지 못함).
- 편집기에서 표 셀을 클릭하면 셀 글 전체가 선택되던 것(그대로 치면 글이 바뀜) 대신 클릭한 자리에 커서.

### Fixed
- 편집기에서 표를 고치면 표 전체가 칸 너비에 맞춰 공백이 다시 정렬돼 저장되던 것: 바뀐 행만 다시 쓰고 나머지 행은 원문 그대로(P-9).
- 편집기에서 표 셀을 클릭하고 바로 치거나 Esc를 누르면 나던 `RangeError: Applying a mismatched transaction`.

## [2026-12-20] Windows 줄 끝 파일에서 표 셀 편집이 사라지던 것 (M206 37번, PRD P-9)

### Fixed
- Windows 줄 끝(`\r\n`)으로 저장된 md 파일에서 표 셀을 고치고 `Ctrl+S`를 누르면 쓴 글자가 사라지던 것. Preview는 `\r\n`을 두 글자로, Editor는 한 글자로 세어 고친 위치가 어긋났다(Preview·MindMap의 다른 편집도 같은 문제). 파일을 읽을 때 `\n`으로 바꾸고, 저장할 때 원래 줄 끝으로 되돌려 쓴다(전에는 저장하면 `\n`으로 바뀜).

## [2026-12-20] v0.1.18 릴리스

### Changed
- 모드 순서 Preview · MindMap · Editor, 단축키 `Ctrl+1` Preview · `Ctrl+2` MindMap · `Ctrl+3` Editor.

## [2026-12-20] 모드 순서 Preview · MindMap · Editor (M206 36번, PRD C-2)

### Changed
- 모드 버튼 순서와 단축키: `Ctrl+1` Preview, `Ctrl+2` MindMap, `Ctrl+3` Editor(전에는 Editor·Preview·MindMap). `Ctrl+Shift+V`도 이 순서로 돈다. 단축키 보기·README 고침, E2E 단축키 바꿈.

## [2026-12-20] v0.1.17 릴리스

### Added
- 표 밖 일반 글에서도 `Ctrl+K` → `R`/`G`/`B` 글자 색, 줄바꿈 단축키(Preview 편집·Editor 모드).

### Changed
- 줄바꿈은 어디서나 `Shift+Enter`(표 밖은 `Ctrl+Enter`도). 표 셀의 위 칸 이동은 `Ctrl+Enter`.

### Fixed
- `Ctrl+R`·`F5`, 창 기본 오른쪽 클릭 메뉴의 새로 고침으로 열린 탭이 사라지던 것.

## [2026-12-20] 줄바꿈 키 통일, 기본 오른쪽 클릭 메뉴 막기 (M206 34·35번, PRD P-17, P-22, C-20)

### Changed
- 표 셀: 셀 안 줄바꿈 `Ctrl+Enter` → `Shift+Enter`(표 밖과 같은 키), 위 셀로 이동 `Shift+Enter` → `Ctrl+Enter`. 한글 조합 중에 눌러도 조합이 끝난 뒤 적용.
- Preview 구역 편집기: `Shift+Enter`도 표 셀 안에서는 `<br>`로 저장(`Ctrl+Enter`와 같음).
- 단축키 보기·README 고침. E2E 2개 추가, 표 E2E 키 바꿈.

### Fixed
- 앱 화면 빈 곳을 오른쪽 클릭하면 뜨던 창 기본 메뉴(새로 고침·뒤로)를 띄우지 않음. 글 상자·편집기·선택한 글에서는 잘라내기·복사·붙여넣기 메뉴가 그대로 뜬다.

## [2026-12-20] 표 밖에서도 글자 색·줄바꿈, 새로고침 막기 (M206 32·33번, PRD P-22, C-20)

### Added
- Preview 구역 편집기: `Ctrl+K` → `R`/`G`/`B`/`X` 글자 색(미니 버튼 포함), `Ctrl+Enter` 같은 문단 안 줄바꿈(표 안이면 `<br>`, 밖이면 `\`).
- Editor 모드: `Ctrl+K` → `R`/`G`/`B`/`X`로 선택한 글을 색 span으로 감싸거나 바꾸거나 풀기.
- 단축키 보기에 두 항목 추가. E2E 4개, 단위 테스트(색 span·`<br>` 트리 변환) 9개.

### Changed
- 구역 편집기의 `Ctrl+Enter`는 이제 줄바꿈: 편집 끝내기는 `Esc`·바깥 클릭.
- 글자 색 미니 버튼을 공용 컴포넌트(`ColorPick`)로 분리.

### Fixed
- 구역 편집기에서 색 글자가 `<span style=…>` 기호로, 문단 안 `<br>`이 글자로 보이던 것: 색은 색으로, `<br>`은 줄바꿈으로 보이고 저장할 때 원래대로 쓴다.
- `Ctrl+R`·`F5`가 앱 창을 새로 불러와 열린 탭과 저장 안 한 내용이 사라지던 것.

## [2026-12-18] v0.1.16 릴리스

### Fixed
- 표 셀 `Shift+클릭` 범위 선택이 클릭하자마자 풀리던 것.

## [2026-12-18] 표 셀 Shift+클릭 선택 유지 (M206 31번, PRD P-20)

### Fixed
- 표 셀 `Shift+클릭`으로 고른 범위가 마우스를 떼는 순간 풀리고 그 칸이 편집되던 것: 떼고 나서 오는 클릭을 무시하는 표시가 누르는 순간 걸려 곧바로 지워졌다. 이제 뗄 때 건다.
- E2E: `Shift+클릭`을 실제처럼 누르고 0.12초 뒤 떼도록 바꿈.

## [2026-12-16] v0.1.15 릴리스

### Fixed
- 날짜(`2026. 12. 16`)·번호(`1. 사과`)·`- `·`# `로 시작하는 셀과 주소가 든 셀에 처음 굵게·색을 넣을 때 `**`·`<span>`이 보이던 것.
- 표 셀 `Ctrl+Z`: 원문 셀의 `Ctrl+B`·`Ctrl+K`·`Ctrl+Enter` 뒤에도 되돌리고, 다음 셀로 옮긴 뒤에는 앞 셀에서 고친 것을 되돌림.

## [2026-12-16] 표 셀 서식 편집·Ctrl+Z 수정 (M206 29·30번, PRD P-21)

### Fixed
- `2026. 12. 16`·`1. 사과`·`- 항목`·`# 제목`·`1)`처럼 시작하는 셀과 주소(`https://…`, 메일)가 든 셀이 원문 모드로 열려, 처음 굵게·색을 넣을 때 `**`·`<span>`이 보이던 것: 셀 내용을 표 칸 안에서처럼 읽고, 주소는 글자로 고친다.
- 원문 모드 셀에서 `Ctrl+B`·`Ctrl+K`·`Ctrl+Enter` 뒤 `Ctrl+Z`가 안 먹던 것(되돌리기 기록이 지워짐).
- `Enter`·`Tab`으로 다음 셀에 들어간 뒤 `Ctrl+Z`가 앞 셀에서 고친 것을 되돌리지 않던 것: 아직 고친 것이 없는 셀에서는 셀을 닫고 문서 전체 되돌리기·다시 실행(`Ctrl+Y`).
- E2E 2개, 단위 테스트(셀 판단) 추가.

## [2026-12-16] v0.1.14 릴리스

### Added
- 화면 확대·축소(`Ctrl++`·`Ctrl+-`·`Ctrl+0`·`Ctrl+휠`), `도움말 > 단축키 보기`(`F1`).
- 표: 편집 중 `표 복사` 버튼, 셀 여러 칸 끌어 선택 → `Ctrl+C`로 엑셀에 붙여넣기, `Ctrl+K` → `R`/`G`/`B` 글자 색.

### Changed
- 표 셀에 굵게·색·줄바꿈만 있으면 서식 그대로 편집.
- 프로그램을 끌 때 저장 안 한 파일이 있으면 `저장` 버튼도 보임.

### Fixed
- 표 칸 여러 칸 공백·맨 앞뒤 공백이 그대로 보이고 저장됨.
- 긴 글이 여러 줄로 감긴 셀에서 `↑`가 위 셀로 넘어가던 것.

## [2026-12-16] 표 셀 서식 그대로 편집 (M206 28번, PRD P-21)

### Changed
- 표 셀에 굵게·글자 색·줄바꿈만 있으면 편집할 때도 `**`·`<span>` 기호 없이 서식이 보이는 채로 고친다. `Ctrl+B`·`Ctrl+K`·`Ctrl+Enter`도 그 자리에서 적용되고 저장할 때 마크다운으로 바꿔 쓴다(`src/core/markdown/richCell.ts`). 링크·코드 같은 다른 마크다운이 있는 셀은 지금처럼 원문으로 고친다. 열었다 닫은 셀은 원문 그대로.
- E2E 2개 추가·4개 수정, 단위 테스트(richCell) 추가.

## [2026-12-16] 표 셀 여러 칸 복사, 글자 색, 감긴 줄 ↑ 수정 (M206 25~27번, PRD P-20·P-19·P-17)

### Added
- 표 셀 여러 칸 선택 복사(P-20): 셀을 누른 채 다른 셀까지 끌거나 `Shift+클릭`으로 사각형 범위를 선택하고 `Ctrl+C`로 탭으로 나눈 글 + HTML 표를 복사해 엑셀에 칸이 나뉜 채 붙여넣기. `Esc`·바깥 클릭으로 선택 해제(`src/core/markdown/tableClipboard.ts`).
- 표 셀 글자 색(P-19): `Ctrl+K` → `R`/`G`/`B`, `X` 색 지우기. `Ctrl+K`를 누르면 선택한 글자 옆에 미니 버튼. `<span style="color:red">`로 저장하고, Preview는 이 세 색의 span만 보여 줌(`src/core/markdown/textColor.ts`).

### Fixed
- 긴 글이 여러 줄로 감긴 셀에 클릭해 들어온 직후 `↑`를 누르면 셀 안 윗줄이 아니라 위 셀로 넘어가던 것.
- E2E 3개, 단위 테스트(색, 범위 복사) 추가.

## [2026-12-16] 표 편집 중 "표 복사" 버튼 (M206 24번, PRD P-17)

### Added
- 표 셀을 고치는 동안 표 오른쪽(자리가 없으면 위쪽 모서리)에 `표 복사` 버튼: 표 전체를 HTML 표와 마크다운으로 함께 복사해 엑셀·워드에는 표로, 마크다운 편집기에는 마크다운으로 붙여넣어진다. 고치는 중인 셀 내용도 들어가고, 누른 뒤에도 그 셀을 계속 고친다.
- E2E 1개 추가.

## [2026-12-16] 표 칸 공백 그대로, 화면 확대·축소, 단축키 보기 (M206 21~23번, PRD P-17·C-18·C-19)

### Added
- 화면 확대·축소: `Ctrl++` · `Ctrl+-` · `Ctrl+0`(원래 크기), 마인드맵 밖에서 `Ctrl+휠`. 50~200%, 다시 켜도 유지. 100%가 아니면 상태 표시줄에 비율(누르면 원래 크기). `보기` 메뉴에도 있음(`src/core/zoom.ts`, 데스크톱은 webview 확대 권한 `core:webview:allow-set-webview-zoom` 추가). 마인드맵 위 `Ctrl+휠`은 지금처럼 지도 확대.
- `도움말 > 단축키 보기`(`F1`): 앱의 단축키를 한 창에 모아 보여 줌(`src/app/ShortcutsDialog.tsx`).

### Fixed
- 표 칸에 여러 칸 띄어 쓴 공백이 Preview에서 한 칸으로 보이던 것: 표 칸은 공백을 쓴 그대로 보여 줌.
- 표 칸 맨 앞·뒤 공백이 저장할 때 지워지던 것: `&nbsp;`로 저장해 다른 뷰어에서도 보이고, 다시 고칠 때는 보통 공백으로 보임.
- E2E 4개 추가(공백, 확대·축소 2개, 단축키 창), 단위 테스트(zoom, 공백) 추가.

## [2026-12-16] v0.1.13 릴리스

### Added
- 표 셀 `Ctrl+Enter` 줄바꿈(`<br>`로 저장), 셀 안 여러 줄 `↑`/`↓` 이동, 편집 중인 셀 파란 테두리.
- `Ctrl+B` 굵게(Editor·표 셀), 탐색기 단축키는 `Ctrl+E`.

### Changed
- 창·탭을 닫을 때 `저장` · `저장하지 않음` · `취소` 3개 버튼.

## [2026-12-16] 저장 안 된 파일을 닫을 때 "저장" 버튼 (M206 20번, PRD C-4)

### Changed
- 창이나 탭을 닫을 때 묻는 창이 `저장` · `저장하지 않음` · `취소` 3개 버튼으로 바뀜(전에는 `저장하지 않음` · `취소`뿐). `저장`은 저장 안 된 파일을 모두 저장한 뒤 닫고, 새 파일은 저장 위치를 묻는다. 위치 고르기를 취소하거나 저장이 실패하면 닫지 않는다(`src/app/platform.ts` `askUnsaved`, `src/app/Workspace.tsx` `saveDoc`).
- 브라우저 데모는 버튼 2개짜리 확인 창만 있어 전과 같음.

## [2026-12-15] 표 셀 줄바꿈·줄 이동·파란 테두리, Ctrl+E 탐색기·Ctrl+B 굵게 (M206 16~19번, PRD P-17·C-17)

### Added
- 표 셀에서 `Ctrl+Enter` 줄바꿈: 표의 한 행은 한 줄이라 `<br>`로 저장하고, 다시 고칠 때는 줄바꿈으로 보여 줌. Preview는 `<br>`만 줄바꿈으로 보여 줌(다른 HTML은 지금처럼 안 보임, `src/core/markdown/lineBreak.ts`).
- `Ctrl+B` 굵게: Editor(선택한 글을 `**…**`로 감싸거나 풀기)와 표 셀에서도(`src/core/markdown/bold.ts`, 단위 테스트 4개). Preview 편집기는 전과 같음.

### Changed
- 탐색기 표시/숨기기 단축키 `Ctrl+B` → `Ctrl+E` (어디서나, Preview 편집기 안에서도).
- 표 셀 `↑`/`↓`: 셀 안에 여러 줄(줄바꿈·자동 줄바꿈)이 있으면 그 줄을 먼저 오가고, 첫·마지막 줄에서 위·아래 셀로.
- 편집 중인 셀에 파란 테두리(글꼴·크기는 그대로).
- 고친 내용이 없는 셀은 다시 쓰지 않음(`<br/>` 등 쓴 그대로 둠).
- E2E 2개 추가, Ctrl+B/Ctrl+E 테스트를 새 단축키에 맞춤.

## [2026-12-15] v0.1.12 릴리스

### Changed
- 버전 0.1.11 → 0.1.12 (표 셀 방향키·Shift+Enter 이동 PRD P-17 포함). 설치한 앱은 켤 때 업데이트를 묻습니다.

## [2026-12-15] 표 셀 방향키·Shift+Enter 이동 (M206 15번, PRD P-17)

### Added
- 표 셀 편집 중 `Shift+Enter` 위 셀, `↑`/`↓` 위·아래 셀, `←`/`→` 글의 처음·끝에서 왼쪽·오른쪽 셀(→로 가면 커서는 셀 글 처음). 한글 조합 중 방향키도 조합이 끝난 뒤 이동. E2E 1개 추가.

## [2026-12-15] v0.1.11 릴리스

### Changed
- 버전 0.1.10 → 0.1.11 (표 셀 한글 입력 후 Enter 저장·편집 중 같은 모양 PRD P-17, 넓은 표 가로 스크롤 P-18, 포터블판 업데이트 질문 끄기 C-14 포함). 설치한 앱은 켤 때 업데이트를 묻습니다.

## [2026-12-15] 표 셀 한글 입력 후 Enter, 편집 중 같은 모양 (M206 13~14번, PRD P-17)

### Fixed
- 표 셀에 한글을 쓰고 조합 중에 `Enter`/`Tab`을 누르면 마지막 글자가 그 셀에 저장되지 않고 다음 셀로 들어가던 것: 조합이 끝난 뒤 다음 셀로 이동. E2E 1개 추가.
- 셀 이벤트가 그 셀 편집을 시작한 화면의 처리 함수를 계속 쓰던 것: 늘 최신 화면의 함수를 부르도록.

### Changed
- 셀을 고칠 때 글꼴(고정폭)·크기·테두리가 바뀌지 않음: 고치지 않을 때와 같은 모양, 커서만 보임. 셀에 `**굵게**` 같은 서식이 있으면 지금처럼 원문이 보임.

## [2026-12-15] 포터블판 업데이트 질문 끄기, 넓은 표 가로 스크롤 (M206 12번, PRD C-14·P-18)

### Changed
- 포터블 exe는 켤 때 업데이트를 묻지 않음(C-14): 업데이트를 고르면 설치 파일이 실행돼 포터블이 아니라 설치판이 하나 더 생겼음. 앱 폴더에 `uninstall.exe`가 없으면 포터블로 봄(Rust 명령 `is_portable`). 포터블은 `MarkDownMap_Run.bat`이 켤 때 최신 버전을 받음.

### Fixed
- 문서 너비보다 넓은 Preview 표를 옆으로 보기 어렵던 것(P-18): 가로 스크롤바가 표 맨 아래에 있어 긴 표에서는 화면 밖이었음. 이제 표가 넘치면 Preview 화면 맨 아래의 가로 스크롤바로 봄. E2E 1개 추가.

## [2026-12-15] v0.1.10 릴리스

### Changed
- 버전 0.1.9 → 0.1.10 (Preview 표 바로 편집·열 너비 조절 PRD P-17·P-18, 문서 너비 설정 PRD C-16, 화면 오류 보호 포함). 설치한 앱은 켤 때 업데이트를 묻습니다.

## [2026-12-15] Preview 표 바로 편집·열 너비, 문서 너비 설정, 화면 오류 보호 (M206 8~11번, PRD P-17·P-18·C-16)

### Added
- Preview에서 표 셀을 클릭하면 편집기로 바뀌지 않고 그 셀에서 바로 고침(P-17): 편집 중에는 셀의 마크다운(`**굵게**` 등)이 보이고, `Tab`/`Shift+Tab` 다음·이전 셀, `Enter` 아래 셀, `Esc` 취소, 바깥 클릭 저장. 바뀐 줄만 다시 씀(P-9). 셀 우클릭: 위/아래에 행 추가, 왼쪽/오른쪽에 열 추가, 행 삭제, 열 삭제(`src/core/markdown/table.ts`, 단위 테스트 15개).
- 표 열 경계를 끌어 열 너비 조절(P-18): 파일에는 쓰지 않고 앱이 파일·표별로 기억(`markdownmap.tableWidths`, 저장 안 한 새 파일은 이번 실행 동안만)(`src/app/modes/tableEditing.ts`).
- `보기 > 문서 너비`: 좁게(720px)·보통(860px, 기본)·넓게(1200px)·전체(C-16). Editor와 Preview에 같이 적용, 다음 실행에도 기억(`markdownmap.docWidth`).
- Preview·MindMap 화면에서 그리기 오류가 나면 창 전체가 비지 않고 그 자리에 오류 문구와 "다시 그리기" 버튼을 보여 줌(`src/app/ViewErrorBoundary.tsx`). 문서 내용(Editor)은 그대로.
- E2E `e2e/preview-table.spec.ts` 4개.

### Fixed
- 한글 입력 조합 중 `Esc`가 Preview 편집기를 닫던 것: 조합만 취소하도록.

## [2026-12-14] v0.1.9 릴리스

### Changed
- 버전 0.1.8 → 0.1.9 (메모장 스타일 화면·새 탭·탐색기 기본 숨김 PRD C-15, Preview 한 덩어리 편집 PRD P-15 포함). 설치한 앱은 켤 때 업데이트를 묻습니다.

## [2026-12-13] Preview 한 덩어리 편집 (M206 7번, PRD P-15·P-11)

### Changed
- Preview를 제목 구역으로 나누지 않고 문서 전체를 한 편집기로 엶: 제목을 넘어 선택·삭제·붙여넣기 가능. 접은 제목의 숨은 부분과 콜아웃은 그대로 따로. 저장은 지금처럼 바뀐 블록만 반영(P-9).
- 15K자를 넘는 문서는 가장 높은 단계 제목 경계에서 나누고 이웃한 부분을 15K자 안에서 합침(`MAX_SECTION_CHARS`): 편집기(Crepe 목록 표시)가 키마다 들인 시간이 문서 크기에 비례해 100K자에서 92ms였던 것을 약 11ms로.
- 구역 테두리·편집 중 강조 테두리를 없앰.
- 단위 테스트(`sections.test.ts`, +4)와 E2E(`preview-sections`, `preview-editing`)를 새 동작에 맞춤, 제목을 넘는 선택·긴 문서 E2E 추가. 키 몇 번째에 놓칠지에 기대던 줄 선택 E2E 2개를 안정적으로 고침.
- 성능 측정(`e2e/perf.spec.ts`)에 Preview 클릭 → 편집, 편집 중 키 입력, 저장 시간 추가(`docs/performance.md`).

## [2026-12-13] 메모장 스타일 화면, 새 탭, 탐색기 기본 숨김 (M206 4~6번, PRD C-15)

### Changed
- 위쪽 아이콘 버튼 줄을 메모장 같은 글자 메뉴 `파일 · 편집 · 보기` 한 줄로 바꿈(`src/app/MenuBar.tsx`). Editor/Preview/MindMap 전환은 그 줄 오른쪽 끝의 작은 글자 버튼과 `보기` 메뉴, `Ctrl+1/2/3`. 테마·탐색기·화면 분할은 `보기` 메뉴로 옮김. 위쪽 파일 이름 표시는 없애고 탭·창 제목에만 보임.
- 폴더 탐색기는 기본으로 숨김(설정 키 `markdownmap.explorerShown`, 예전 설정과 상관없이 한 번은 숨김으로 시작). `파일 > 폴더 열기`나 폴더 끌어다 놓기를 하면 탐색기가 보임.
- 탭·메뉴·상태 표시줄 모양을 가볍게: 위가 둥근 탭, 테두리 줄이 적은 메뉴 줄.

### Added
- 탭 줄 `+` 버튼과 `Ctrl+T`: 새 빈 탭. 창에는 항상 탭이 하나 이상(켤 때·마지막 탭을 닫을 때 빈 "제목 없음" 탭). 입력하지 않은 빈 탭에서 파일을 열면 그 탭 자리에 열림.
- `편집` 메뉴: 실행 취소·다시 실행(모든 모드), 찾기/바꾸기(Editor).
- E2E `e2e/notepad.spec.ts` 5개. 기존 E2E는 탐색기를 켜고 시작하도록(`showExplorerAtStart`), 위쪽 파일 이름 대신 활성 탭을 확인하도록 고침.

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

