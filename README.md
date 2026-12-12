# 바른AI 한국어 맞춤법 검사기 (BKGA)

<img src="media/icon.png" width="96" alt="바른AI 한국어 맞춤법 검사기 아이콘">

> [바른AI](https://bareun.ai/)의 한국어 교정 API를 쓰는 VS Code 확장입니다. 부산대 맞춤법 검사기의 새 이름인 '바른한글'(nara-speller.co.kr)과는 다른 서비스입니다.

[![Marketplace](https://img.shields.io/visual-studio-marketplace/v/Hun-Bot.bareun-korean-grammar-assistant?label=Marketplace)](https://marketplace.visualstudio.com/items?itemName=Hun-Bot.bareun-korean-grammar-assistant)
[![Installs](https://img.shields.io/visual-studio-marketplace/i/Hun-Bot.bareun-korean-grammar-assistant)](https://marketplace.visualstudio.com/items?itemName=Hun-Bot.bareun-korean-grammar-assistant)
[![CI](https://github.com/Hun-Bot2/smart-korean-grammar-assistant/actions/workflows/ci.yml/badge.svg)](https://github.com/Hun-Bot2/smart-korean-grammar-assistant/actions/workflows/ci.yml)
[![MIT License](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

**Markdown으로 쓴 한국어 글의 맞춤법·띄어쓰기·표준어를 [바른AI(Bareun AI)](https://bareun.ai/)로 검사해, 단축키 한 번에 문서 전체를 고칩니다.**

![Cmd+K A 한 번으로 문서 전체가 고쳐지는 모습](docs/images/hero.gif)
<sub>화면 녹화를 3배속으로 줄였습니다.</sub>

- **한 번에 싹 고칩니다.** `Cmd+K` → `A` 한 번이면 문서 전체를 검사하고 바로 고칩니다. 결과가 마음에 안 들면 알림의 **되돌리기**나 `Cmd/Ctrl+Z` 한 번으로 원래대로 돌아갑니다.
- **한 번 보낸 문단은 다시 보내지 않습니다.** 입력하는 동안에는 아무것도 보내지 않고, 명령을 실행할 때 새로 쓰거나 고친 문단만 보냅니다. ([자세히](#토큰-걱정-없이))
- **코드는 건드리지 않습니다.** 코드 블록, 인라인 코드, 링크 주소, front matter는 검사하지도, 전송하지도 않습니다.
- **한/영 전환 실수도 고칩니다.** `안녕gktpdy`처럼 영문 자판으로 친 한국어를 `안녕하세요`로 고칩니다. 이 검사는 전송 없이 내 컴퓨터에서 합니다.
- **키는 안전하게 보관합니다.** API 키는 OS 보안 저장소(키체인)에만 저장됩니다.

---

## 바른AI API가 하는 일, BKGA가 더한 일

BKGA는 [바른AI(Bareun AI)](https://bareun.ai/) 한국어 처리 엔진의 교정 결과를 VS Code에서 편하게 쓰도록 만든 확장입니다.

![왼쪽 상자는 BKGA가 내 컴퓨터에서 하는 일, 오른쪽 상자는 바른AI API가 서버에서 하는 일. 둘 사이로 바뀐 문단과 교정 결과만 오간다](docs/images/diagram-split.png)

<details>
<summary>표로 보기</summary>

### 바른AI API가 제공하는 것

| 기능 | 내용 |
|---|---|
| 교정 엔진 | 맞춤법(어법·단어), 오탈자, 띄어쓰기, 표준어, 외래어 표기, 혼동 단어, 문장 검사 |
| 수정 후보 | 틀린 부분마다 바꿀 말 (여러 개일 수 있음) |
| 이유와 근거 | 왜 틀렸는지 설명과 근거 규정 (예: 한글 맞춤법 제35항) |
| 단어 정보 | 기본형과 품사. BKGA는 이것으로 사용자 사전 종류를 추천합니다 |
| 사용자 사전 | 고유명사·전문 용어를 등록해 두면 검사에 반영하는 서버 기능 |

### BKGA가 더한 것

| 기능 | 내용 |
|---|---|
| **전체 고치기** | `Cmd+K` → `A` 한 번에 검사와 수정을 끝내고, 되돌리기 한 번으로 원래대로 |
| **전송 최소화** | 명령을 실행할 때만, 바뀐 문단만 전송 ([아래](#토큰-걱정-없이)) |
| **Markdown 이해** | 코드 블록, 인라인 코드, 링크 주소, front matter, 수식, HTML을 빼고 글만 검사 |
| **한/영 전환 검사** | `gktpdy` → `하세요`. 바른AI가 아니라 BKGA가 내 컴퓨터에서 검사 |
| **정확한 위치** | 이모지가 섞여도 밑줄과 수정 위치가 어긋나지 않도록 글자 위치를 변환 (바른AI는 UTF-32, VS Code는 UTF-16) |
| **결과 시각화** | 분류별 색, 고친 자리 강조, 분류별 개수와 걸린 시간, 고치기 전과 후 비교 |
| **편의 기능** | 무시 목록, 사전 추가와 동기화 화면, 커서 줄 수정안 표시 |
| **보안** | API 키를 OS 보안 저장소에 보관, https만 허용, 로그에 글 내용을 남기지 않음 |

</details>

---

## 토큰 걱정 없이

> **혹시 내 글이 매번 통째로 다시 전송돼서 API 사용량이 불필요하게 늘어날까 봐 걱정되시나요?**
> BKGA는 한 번 검사한 문단을 다시 보내지 않도록 이렇게 만들었습니다.

![입력하는 동안에는 전송이 없고, 명령을 실행하면 문서를 문단으로 나눠 기억한 문단과 코드는 빼고 새로 쓰거나 고친 문단만 바른AI API로 보낸다](docs/images/diagram-sending.png)

<details>
<summary>글로 보기</summary>

1. **명령을 실행할 때만 보냅니다.** 파일을 열거나 입력하거나 저장할 때는 아무것도 보내지 않습니다. `Cmd+K` → `A`(전체 고치기)나 `Cmd+K` → `G`(검사만)를 누른 그때만 보냅니다.
2. **문단 단위로 기억합니다.** 글을 빈 줄 기준 문단으로 나누고, 바른AI의 답을 문단마다 저장합니다. 다음 실행 때는 내용이 바뀐 문단만 보냅니다.
3. **BKGA가 고친 문단은 다시 보내지 않습니다.** 전체 고치기가 바른AI의 제안대로 고친 문단은 "이미 검사한 문단"으로 저장합니다. 고친 직후 다시 검사해도 보내는 것이 없습니다.
4. **VS Code를 다시 켜도 기억합니다.** 검사 결과를 이 컴퓨터의 VS Code 확장 저장소에 보관합니다(`bkga.rememberResults`). 저장할 때 문단 원문 대신 해시값(SHA-256)을 열쇠로 씁니다.
5. **작게 나눠 동시에 보냅니다.** 바른AI는 글자 수보다 틀린 곳이 많을수록 오래 걸립니다(오류가 많은 784자 요청 하나에 17초). 그래서 긴 문단은 문장 사이에서 120자 안팎으로 자르고, 보낼 양을 최대 8개 요청에 고르게 나눠 한꺼번에 보냅니다. 검사 시간은 가장 느린 작은 요청 하나 정도가 되고, 답이 오는 대로 밑줄이 생깁니다. **화면에 보이는 부분과 그 가까운 곳부터** 보내므로 긴 글이어도 보고 있는 곳의 결과가 먼저 나옵니다. 긴 글(2,000자 이상)은 오른쪽 아래 알림에 진행률과 찾은 곳 수가 나오고, **취소**해도 받은 결과는 남습니다. 문장 단위로 기억하므로 긴 문단에서 한 문장만 고치면 그 문장만 다시 보냅니다. 한 요청이 늦으면 반으로 나눠 다시 보내고, 그래도 안 되는 문단만 빼고 나머지 결과를 보여 줍니다. 다시 실행하면 그 문단만 보냅니다.
6. **글이 아닌 것은 보내지 않습니다.** 코드, 링크 주소, front matter, 수식, HTML 주석은 처음부터 빼고 보냅니다. 한/영 전환 검사는 전송 없이 내 컴퓨터에서 합니다.

</details>

예를 들어 검사 → 전체 고치기 → 새 문단 세 줄 작성 → 다시 검사를 하면, 마지막 검사에서는 **새로 쓴 문단 하나만** 전송됩니다. 이 동작은 자동 테스트로 매번 확인합니다.

| | v1.0 | 지금 |
|---|---|---|
| 언제 보내나 | 입력할 때마다 (0.5초 간격) | 명령을 실행할 때만 |
| 무엇을 보내나 | 문서 전체 | 새로 쓰거나 바꾼 문단만 |
| 고친 직후 다시 검사 | 문서 전체 | 보내지 않음 |
| VS Code 재시작 후 | 문서 전체 | 바뀐 문단만 |

문단은 통째로 보냅니다. 바른AI가 앞뒤 문맥을 봐야 띄어쓰기와 어법을 정확히 판단하기 때문입니다.

---

## 1분 만에 시작하기

1. **API 키 발급:** [bareun.ai](https://bareun.ai/)에 가입하고 API 키를 복사합니다.
2. **키 저장:** `Cmd/Ctrl+Shift+P` → **BKGA: API 키 설정** → 붙여넣기.
3. **고치기:** Markdown 파일에서 `Cmd+K` → `A` (Windows/Linux는 `Ctrl+K` → `A`). 상태 표시줄의 **BKGA**를 클릭해도 됩니다.

> 단축키는 `Cmd+K`를 누르고 손을 뗀 뒤 `A`를 누릅니다(A는 All, 전부). 검사만 하려면 `Cmd+K` → `G`. 두 단축키 모두 VS Code 기본 단축키와 겹치지 않습니다.

설치하면 시작 안내가 열립니다. 다시 보려면 `Cmd/Ctrl+Shift+P` → **BKGA: 시작 안내 열기**.

---

## 사용법

| 하고 싶은 것 | 방법 |
|---|---|
| **문서 전체 고치기** | `Cmd+K` → `A`, 상태 표시줄 **BKGA** 클릭, 또는 우클릭 → *전체 고치기* |
| 고치기 전에 무엇이 바뀔지 보기 | `Cmd+K` → `G` (검사만 하기: 밑줄로 표시하고 고치지 않음) |
| 목록에서 골라서 고치기 | 명령 팔레트 → **BKGA: 목록으로 검토 후 고치기** |
| 되돌리기 | 고친 뒤 뜨는 알림의 **되돌리기**, 또는 `Cmd/Ctrl+Z` 한 번 |

### 고친 직후

- **어디가 바뀌었는지:** 고친 자리가 초록색으로 잠깐 빛나고, 그 뒤에도 초록 점선 밑줄과 스크롤바 표시가 남습니다. 점선에 마우스를 올리면 원래 글과 고친 이유가 보입니다. 되돌리거나 다시 검사하면 사라집니다.
- **무엇을, 얼마나 빨리:** `✓ 12곳을 고쳤습니다 (맞춤법 5 · 띄어쓰기 6 · 어휘 1) — 0.8초`처럼 분류별 개수와 걸린 시간을 한 줄로 알려 줍니다.
- **바뀐 곳 보기:** 알림의 버튼을 누르면 고치기 전과 후를 나란히 비교하는 화면이 열립니다(VS Code 기본 비교 화면).

### 검사만 했을 때

![검사만 했을 때: 틀린 곳마다 분류별 배경색과 밑줄이 생긴다](docs/images/inline.png)

밑줄 친 부분 뒤에 분류별 배경색이 칠해지고, 커서가 있는 줄에는 바뀔 글자가 초록색 기울임 글씨로 보입니다(`설치하면 되요.` *→ 돼요.*). 상태 표시줄 **BKGA n**에 마우스를 올리면 분류별 개수가 색 막대로 보입니다. 밑줄에 마우스를 올리면 바뀌는 글자(빨강 → 초록)와 바른AI가 알려 주는 근거 규정이 나옵니다.

![밑줄에 마우스를 올리면 분류와 한 줄 설명, 바뀌는 글자, 근거 규정이 보인다](docs/images/hover.png)

검사한 뒤에 글을 고쳐도 다시 보내지 않고, 밑줄만 글을 따라 움직입니다. 다시 검사하거나 전체 고치기를 실행할 때 바뀐 문단만 보냅니다.

### 고치지 않을 단어 빼기

전체 고치기에서 빼고 싶은 단어는 미리 빼 두세요. 단어에 커서를 두고 `Cmd/Ctrl + .`(빠른 수정) 또는 우클릭 메뉴에서 고릅니다.

| 상황 | 방법 |
|---|---|
| 이 단어는 그대로 두기 | **무시하기** (`bkga.ignoreWords`에 저장) |
| 제품명·사람 이름·전문 용어 | **사용자 사전에 추가** ([바른AI 사용자 사전](https://bareun.ai/custom-dict)에 동기화, 바른AI가 추천하는 사전이 맨 위) |

> 같은 이름의 사전은 동기화할 때 통째로 교체됩니다. 팀이 함께 쓰려면 단어 목록을 워크스페이스 설정(`.vscode/settings.json`)에 두세요.

### 한/영 전환 실수

영문 자판 상태로 친 한국어(`안녕gktpdy`)를 두벌식 배열로 풀어 `안녕하세요`로 고칩니다. BKGA에 들어 있는 검사라서 바른AI로 보내지 않습니다. 영어 단어, 코드 식별자, 경로, URL은 건드리지 않습니다.

![한/영 전환 실수 감지](docs/images/keyboard-slip.png)

---

## 분류와 색

| 분류 | 바른AI 카테고리 | 기본 심각도 | 색 |
|---|---|---|---|
| 맞춤법 | 어법(`GRAMMER`), 단어(`WORD`), 오탈자(`TYPO`), 한/영 전환(BKGA 자체 검사) | 경고 | 주황 |
| 띄어쓰기 | `SPACING` | 정보 | 하늘 |
| 어휘 | 표준어, 외래어 표기, 혼동 단어 | 정보 | 분홍 |
| 기타 | 문장, 확인 필요 | 정보 | 회색 |

색은 색각 이상이 있어도 구분되는 Okabe–Ito 팔레트를 씁니다. 분류 이름은 메시지와 호버에 항상 글자로도 표시됩니다.

---

## 개인정보와 보안

- **언제 보내나:** 전체 고치기, 검사만 하기, 목록으로 검토를 **실행했을 때만** 보냅니다. 파일을 열거나 입력하는 동안에는 보내지 않습니다. ([토큰 걱정 없이](#토큰-걱정-없이))
- **무엇을 보내나:** Markdown **문단 텍스트**만 바른AI API(`api.bareun.ai`)로 보냅니다. 이미 검사했고 바뀌지 않은 문단은 다시 보내지 않습니다.
- **보내지 않는 것:** 코드 블록, YAML/TOML front matter, `$$` 수식, HTML 주석, `bkga.includePaths` 밖의 파일, git diff 같은 가상 문서. 한/영 전환 검사는 내 컴퓨터에서만 합니다.
- **API 키:** VS Code SecretStorage(macOS 키체인, Windows 자격 증명 관리자, Linux libsecret)에만 저장되며 `settings.json`이나 Settings Sync에 남지 않습니다. v1.0.x에서 설정에 넣었던 키는 자동으로 옮긴 뒤 지웁니다.
- **엔드포인트:** 사용자 설정에서만 바꿀 수 있고 https만 허용합니다(로컬 바른AI 서버는 `http://localhost` 허용). 내려받은 저장소의 설정이 키를 다른 서버로 보내게 만들 수 없습니다.
- **저장되는 것:** `bkga.rememberResults`가 켜져 있으면 바른AI의 검사 결과(틀린 부분, 수정 후보, 설명)가 이 컴퓨터의 VS Code 확장 저장소에 남습니다. 열쇠는 문단의 해시값입니다. **BKGA: 저장된 검사 결과 지우기**로 지우거나 설정을 끄세요.
- **로그:** *출력 → BKGA*에는 문서 내용, 키, 응답 본문을 남기지 않습니다.

---

## 단축키

`Cmd+K`(Windows/Linux는 `Ctrl+K`)를 누르고 손을 뗀 뒤 다음 키를 누릅니다.

| 단축키 | 명령 |
|---|---|
| `Cmd+K` → `A` | **전체 고치기** |
| `Cmd+K` → `G` | 검사만 하기 (밑줄로 표시) |

사용자 사전 보기, 켜기/끄기 같은 나머지 명령은 명령 팔레트에서 `BKGA:`로 찾을 수 있습니다. 단축키를 바꾸려면 `Cmd/Ctrl+K Cmd/Ctrl+S`(키보드 단축키 설정)에서 `bkga`를 검색하세요.

## 설정

| 설정 | 기본값 | 설명 |
|---|---|---|
| `bkga.enabled` | `true` | 켜기 |
| `bkga.includePaths` | `["**/*.md"]` | 검사할 파일 glob. 빈 배열이면 모든 Markdown |
| `bkga.ignoreWords` | `[]` | 고치지 않을 단어 |
| `bkga.ignoreEnglishInMarkdown` | `true` | 영어로만 된 부분은 무시 |
| `bkga.highlightCategories` | `true` | 검사 후 문제 부분에 분류별 배경색 |
| `bkga.inlineSuggestions` | `true` | 검사 후 커서가 있는 줄에 수정안을 흐린 글씨로 표시 |
| `bkga.severity` | `auto` | 밑줄 심각도: `auto`(맞춤법은 경고, 나머지는 정보) / `error` / `warning` / `information` / `hint` |
| `bkga.maxDocumentLength` | `200000` | 이보다 긴 문서는 검사하지 않음 |
| `bkga.rememberResults` | `true` | 검사 결과를 이 컴퓨터에 보관해 다시 켜도 안 바뀐 문단은 보내지 않음 |
| `bkga.bareun.endpoint` | 바른AI 클라우드 | 사용자 설정 전용, https만 허용 |
| `bkga.customDictionary.*` | | 사용자 사전 (enabled, domainName, 단어 목록) |

## 문제 해결

| 증상 | 확인할 것 |
|---|---|
| 상태 표시줄에 `API 키 설정`이 보인다 | 클릭해서 키를 입력하세요. |
| `API 키가 거부되었습니다` | 키가 만료되었거나 잘못 복사되었습니다. `BKGA: API 키 설정`으로 다시 넣으세요. |
| 단축키를 눌러도 아무 일이 없다 | Markdown 파일인지, 파일이 `bkga.includePaths`에 포함되는지, 상태 표시줄이 `⊘ BKGA`(꺼짐)인지 확인하세요. |
| 그 밖의 오류 | `BKGA: 로그 보기`의 내용을 [이슈](https://github.com/Hun-Bot2/smart-korean-grammar-assistant/issues)에 붙여 주세요. 로그에는 문서 내용과 키가 들어 있지 않습니다. |

요구 사항: VS Code 1.85 이상, 바른AI API 키.

---

## English

**BKGA** fixes Korean spelling, spacing and standard usage in Markdown files with the [Bareun](https://bareun.ai/) Korean NLP API, in one keystroke: `Cmd/Ctrl+K` → `A` checks the whole document and applies every fix; one undo reverts it. Nothing is sent while you type or when a file is opened: text goes to Bareun only when you run a command, and only paragraphs that are new or changed are sent. Paragraphs BKGA just fixed are remembered as checked, and results survive restarts (keyed by SHA-256 of the paragraph). The Bareun API provides the corrections, explanations, rule references and the custom dictionary; BKGA adds one-key fixing, minimal sending, Markdown awareness, 한/영 keyboard-slip detection (local), offset mapping, and the visual feedback. Code blocks, inline code, links and front matter are never checked or sent. Korean typed with the keyboard left in English mode (`gktpdy` → 하세요) is fixed locally. `Cmd/Ctrl+K` → `G` only underlines what would change. Your API key is kept in the OS keychain via VS Code SecretStorage.

Get started: get an API key at bareun.ai → run **BKGA: API 키 설정** (Set API Key) → press `Cmd/Ctrl+K` → `A` in a Markdown file.

---

## 기여

버그 리포트, 기능 제안, 풀 리퀘스트를 환영합니다.

- [GitHub Issues](https://github.com/Hun-Bot2/smart-korean-grammar-assistant/issues)
- [변경 사항](CHANGELOG.md)
- 개발: `npm ci` → `npm test`(단위) → `npm run test:integration`(실제 VS Code, 모의 바른AI 서버)

## 만든 사람

<img src="docs/brand/hun-bot-robot.png" width="64" alt="Hun-Bot 로봇 아이콘" align="left">

**Hun-Bot** · [GitHub @Hun-Bot2](https://github.com/Hun-Bot2)  
바른AI와 함께 만든 BKGA를 개발하고 관리합니다.
<br clear="left">

## 라이선스

[MIT](LICENSE) © Hun-Bot2

바른AI(Bareun AI)는 Baikal AI의 한국어 처리 엔진입니다. 검사 결과는 바른AI API가 제공하며, 이용에는 [바른AI 서비스 약관](https://bareun.ai/)이 적용됩니다.
