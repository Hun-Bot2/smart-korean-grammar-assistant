# 바른 한국어 맞춤법 검사기 (BKGA)

[![Marketplace](https://img.shields.io/visual-studio-marketplace/v/Hun-Bot.bareun-korean-grammar-assistant?label=Marketplace)](https://marketplace.visualstudio.com/items?itemName=Hun-Bot.bareun-korean-grammar-assistant)
[![Installs](https://img.shields.io/visual-studio-marketplace/i/Hun-Bot.bareun-korean-grammar-assistant)](https://marketplace.visualstudio.com/items?itemName=Hun-Bot.bareun-korean-grammar-assistant)
[![CI](https://github.com/Hun-Bot2/smart-korean-grammar-assistant/actions/workflows/ci.yml/badge.svg)](https://github.com/Hun-Bot2/smart-korean-grammar-assistant/actions/workflows/ci.yml)
[![MIT License](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

**Markdown으로 쓰는 한국어 글의 맞춤법·띄어쓰기·표준어를 [바른(Bareun)](https://bareun.ai/) AI로 검사하고, 마우스 없이 키보드로 바로 고칩니다.**

![줄 옆에 보이는 수정안 → Cmd+K G . 로 고치며 다음으로 → 문서 전체 검토](docs/images/hero.gif)

- **키보드만으로 고칩니다.** 커서가 있는 줄에는 수정안이 흐린 글씨로 바로 보이고(`되요 → 돼요`), `Cmd+K` → `G` → `.`을 누를 때마다 고치고 다음 문제로 넘어갑니다. 마우스를 올릴 필요가 없습니다.
- **한/영 전환 실수도 잡습니다.** `안녕gktpdy`처럼 영문 자판으로 친 한국어를 찾아 `하세요`로 바꿔 줍니다. 이 기능은 내 컴퓨터에서만 동작해서 API 키가 없어도 됩니다.
- **이유까지 보여 줍니다.** 무엇이 틀렸는지뿐 아니라 바른이 제공하는 설명과 근거 규정(예: 한글 맞춤법 제35항)을 함께 보여 줍니다.
- **고치기 전에 확인합니다.** 문서 전체를 고칠 때도 바뀔 내용을 목록으로 먼저 보여 주고, 고른 것만 적용합니다.
- **코드는 건드리지 않습니다.** 코드 블록, 인라인 코드, 링크 주소, front matter는 검사하지도, 전송하지도 않습니다.
- **키는 안전하게 보관합니다.** API 키는 OS 보안 저장소(키체인)에만 저장됩니다.

---

## 1분 만에 시작하기

1. **API 키 발급:** [bareun.ai](https://bareun.ai/)에 가입하고 API 키를 복사합니다.
2. **키 저장:** `Cmd/Ctrl+Shift+P` → **BKGA: API 키 설정** → 붙여넣기.
3. **검사:** Markdown 파일을 열면 자동으로 검사합니다.

설치하면 시작 안내가 열립니다. 다시 보려면 `Cmd/Ctrl+Shift+P` → **BKGA: 시작 안내 열기**를 실행하세요.

---

## 고치는 방법

BKGA 단축키는 모두 **`Cmd+K`(Windows/Linux는 `Ctrl+K`)를 누르고 손을 뗀 뒤 `G`, 그다음 기능 키**를 누릅니다. 다른 확장이나 OS 단축키와 겹치지 않게 하려고 이렇게 묶었습니다.

### 키보드로 하나씩 (추천)

![커서가 있는 줄의 흐린 수정안과 분류별 배경색](docs/images/inline.png)

1. 커서가 있는 줄에는 문제 옆에 수정안이 흐린 글씨로 보입니다: `설치하면 되요.` *→ 돼요.*
2. `Cmd+K` → `G` → `.` : 커서 위치의 문제를 고치고 다음 문제로 갑니다. 커서 위치에 문제가 없으면 다음 문제로 먼저 이동합니다.
3. 넘기고 싶으면 `Cmd+K` → `G` → `N`(다음) / `P`(이전)로 이동합니다. 이동하면 설명 창이 자동으로 열립니다.
4. 고유명사라서 계속 걸리면 `Cmd+K` → `G` → `W`로 사용자 사전에 넣고, 이 문서에서만 넘기려면 `Cmd+K` → `G` → `I`로 무시합니다.

### 한꺼번에

| 범위 | 방법 |
|---|---|
| 선택한 부분 | 텍스트 선택 → `Cmd+K` → `G` → `F` |
| 문서 전체 | `Cmd+K` → `G` → `Shift+F` |

### 한/영 전환 실수

영문 자판 상태로 친 한국어(`안녕gktpdy`)를 두벌식 기준으로 풀어 `하세요`를 제안합니다. 바른 서버로 보내지 않고 내 컴퓨터에서만 검사하므로 API 키가 없어도 동작합니다. 영어 단어, 코드 식별자, 경로, URL은 건드리지 않습니다.

![한/영 전환 실수 감지](docs/images/keyboard-slip.png)

### 마우스로

밑줄에 마우스를 올리면 분류, 바뀌는 글자(빨강 → 초록), 근거 규정이 나오고 **수정·무시·사전 추가**를 클릭할 수 있습니다. VS Code 기본 빠른 수정(`Cmd/Ctrl + .`)도 같은 메뉴를 보여 줍니다.

![호버](docs/images/hover.png)

### 문서 전체 검토

모든 제안을 목록으로 보여 줍니다. `Space`로 빼고 싶은 것만 해제한 뒤 `Enter`를 누르세요. `Cmd/Ctrl+Z` 한 번이면 전부 되돌아갑니다.

![문서 전체 검토](docs/images/review.png)

---

## 한눈에 보기

![개요 눈금자와 상태 표시줄](docs/images/overview.png)

- **본문 배경색:** 밑줄 친 부분 뒤에 분류별 옅은 색이 칠해져 무슨 종류의 문제인지 바로 구분됩니다(`bkga.highlightCategories`로 끌 수 있음).
- **스크롤바 옆 색 표시(개요 눈금자):** 문서 어디에 문제가 몰려 있는지 보여 줍니다.
- **상태 표시줄 `BKGA n`:** 현재 문서의 문제 수입니다. 마우스를 올리면 분류별 개수가, 클릭하면 문제 패널이 열립니다.

| 분류 | 바른 카테고리 | 기본 심각도 | 색 |
|---|---|---|---|
| 맞춤법 | 어법(`GRAMMER`), 단어(`WORD`), 오탈자(`TYPO`), 한/영 전환(BKGA 자체 검사) | 경고 | 주황 |
| 띄어쓰기 | `SPACING` | 정보 | 하늘 |
| 어휘 | 표준어, 외래어 표기, 혼동 단어 | 정보 | 분홍 |
| 기타 | 문장, 확인 필요 | 정보 | 회색 |

색은 색각 이상이 있어도 구분되는 Okabe–Ito 팔레트를 씁니다. 분류 이름은 메시지와 호버에 항상 글자로도 표시됩니다. 심각도는 `bkga.severity`로 바꿀 수 있습니다.

---

## 잘못된 지적이 나올 때

| 상황 | 방법 |
|---|---|
| 이 단어만 넘기고 싶다 | 커서를 올리고 `Cmd+K` → `G` → `I` (`bkga.ignoreWords`에 저장) |
| 제품명·사람 이름·전문 용어라서 계속 걸린다 | 커서를 올리거나 선택하고 `Cmd+K` → `G` → `W` (사용자 사전에 추가) |
| 특정 폴더만 검사하고 싶다 | `bkga.includePaths` (예: `["content/**/*.md"]`) |
| 잠깐 끄고 싶다 | `Cmd+K` → `G` → `E` 또는 상태 표시줄 클릭 |

### 사용자 사전

[바른 사용자 사전](https://bareun.ai/custom-dict)과 연동됩니다. 단어 위에 커서를 두거나 단어를 선택하고 `Cmd+K` → `G` → `W`를 누르면 됩니다(우클릭 메뉴에도 있습니다). 처음 추가할 때 사전 이름(영문·숫자·`-`·`_`)을 정하면 바른 서버에 바로 동기화되고, 이후 검사에 자동으로 적용됩니다. 바른이 추천하는 품사의 사전이 목록 맨 위에 나옵니다.

![사용자 사전](docs/images/dictionary.png)

> 같은 이름의 사전은 동기화할 때 통째로 교체됩니다. 팀이 함께 쓰려면 단어 목록을 워크스페이스 설정(`.vscode/settings.json`)에 두세요.

---

## 개인정보와 보안

- **보내는 것:** Markdown **문단 텍스트**만 바른 API(`api.bareun.ai`)로 보냅니다. 바뀐 문단만 다시 보내고, 나머지는 캐시를 씁니다.
- **보내지 않는 것:** 코드 블록, YAML/TOML front matter, `$$` 수식, HTML 주석. 한/영 전환 검사는 전송 없이 내 컴퓨터에서만 합니다. 검사 대상이 아닌 파일과 git diff 같은 가상 문서도 보내지 않습니다.
- **API 키:** VS Code SecretStorage(macOS 키체인, Windows 자격 증명 관리자, Linux libsecret)에만 저장되며 `settings.json`이나 Settings Sync에 남지 않습니다. v1.0.x에서 설정에 넣었던 키는 자동으로 옮긴 뒤 지웁니다.
- **엔드포인트:** 사용자 설정에서만 바꿀 수 있고 https만 허용합니다(로컬 바른 서버는 `http://localhost` 허용). 내려받은 저장소의 설정이 키를 다른 서버로 보내게 만들 수 없습니다.
- **로그:** *출력 → BKGA*에는 문서 내용, 키, 응답 본문을 남기지 않습니다.

---

## 단축키

`Cmd+K`(Windows/Linux는 `Ctrl+K`) → `G` → 아래 키를 차례로 누릅니다. 동시에 누르는 것이 아닙니다.

| 마지막 키 | 명령 |
|---|---|
| `.` | 커서 위치 수정하고 다음으로 |
| `N` / `P` | 다음 / 이전 문제로 이동 (설명 창 자동 표시) |
| `I` | 커서 위치 단어 무시 |
| `W` | 커서 위치 단어(또는 선택)를 사용자 사전에 추가 |
| `F` | 선택 영역 제안 검토 후 적용 |
| `Shift+F` | 문서 전체 제안 검토 후 적용 |
| `A` | 현재 문서 다시 검사 |
| `D` | 사용자 사전 보기 |
| `E` | 켜기/끄기 |

바꾸고 싶으면 `Cmd/Ctrl+K Cmd/Ctrl+S`(키보드 단축키 설정)에서 `bkga`를 검색하세요. 모든 명령은 명령 팔레트에서 `BKGA:`로 찾을 수 있습니다.

## 설정

| 설정 | 기본값 | 설명 |
|---|---|---|
| `bkga.enabled` | `true` | 검사 켜기 |
| `bkga.inlineSuggestions` | `true` | 커서가 있는 줄에 수정안을 흐린 글씨로 표시 |
| `bkga.highlightCategories` | `true` | 문제 부분에 분류별 배경색 |
| `bkga.severity` | `auto` | `auto`(맞춤법은 경고, 나머지는 정보) / `error` / `warning` / `information` / `hint` |
| `bkga.includePaths` | `["**/*.md"]` | 검사할 파일 glob. 빈 배열이면 모든 Markdown |
| `bkga.ignoreWords` | `[]` | 진단을 숨길 단어 |
| `bkga.ignoreEnglishInMarkdown` | `true` | 영어로만 된 부분은 무시 |
| `bkga.maxDocumentLength` | `200000` | 이보다 긴 문서는 자동 검사하지 않음 |
| `bkga.bareun.endpoint` | 바른 클라우드 | 사용자 설정 전용, https만 허용 |
| `bkga.customDictionary.*` | | 사용자 사전 (enabled, domainName, 단어 목록) |

## 문제 해결

| 증상 | 확인할 것 |
|---|---|
| 상태 표시줄에 `API 키 설정`이 보인다 | 클릭해서 키를 입력하세요. |
| `API 키가 거부되었습니다` | 키가 만료되었거나 잘못 복사되었습니다. `BKGA: API 키 설정`으로 다시 넣으세요. |
| 밑줄이 전혀 안 생긴다 | 파일이 `bkga.includePaths`에 포함되는지, 상태 표시줄이 `⊘ BKGA`(검사 안 함)인지 확인하세요. |
| 그 밖의 오류 | `BKGA: 로그 보기`의 내용을 [이슈](https://github.com/Hun-Bot2/smart-korean-grammar-assistant/issues)에 붙여 주세요. 로그에는 문서 내용과 키가 들어 있지 않습니다. |

요구 사항: VS Code 1.85 이상, 바른 API 키.

---

## English

**BKGA** checks Korean spelling, spacing and standard usage in Markdown files with the [Bareun](https://bareun.ai/) Korean NLP API. Each underline explains *why* it is wrong (with the relevant rule), and bulk fixes are always previewed before they are applied. Code blocks, inline code, links and front matter are never checked or sent. Your API key is kept in the OS keychain via VS Code SecretStorage.

Everything works from the keyboard: the suggestion for the current line is shown inline, and the chord `Cmd/Ctrl+K` → `G` → `.` fixes the issue under the cursor and moves to the next (`N`/`P` navigate, `I` ignores, `W` adds to the custom dictionary). Korean typed with the keyboard left in English mode (`gktpdy` → 하세요) is detected locally, with no API call.

Get started: get an API key at bareun.ai → run **BKGA: API 키 설정** (Set API Key) → open a Markdown file.

---

## 기여

버그 리포트, 기능 제안, 풀 리퀘스트를 환영합니다.

- [GitHub Issues](https://github.com/Hun-Bot2/smart-korean-grammar-assistant/issues)
- [변경 사항](CHANGELOG.md)
- 개발: `npm ci` → `npm test`(단위) → `npm run test:integration`(실제 VS Code, 모의 바른 서버)

## 라이선스

[MIT](LICENSE) © Hun-Bot2

바른(Bareun)은 Baikal AI의 한국어 처리 엔진입니다. 검사 결과는 바른 API가 제공하며, 이용에는 [바른 서비스 약관](https://bareun.ai/)이 적용됩니다.
