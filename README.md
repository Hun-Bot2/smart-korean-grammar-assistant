# 바른AI 한국어 맞춤법 검사기 (BKGA)

<img src="media/icon.png" width="96" alt="바른AI 한국어 맞춤법 검사기 아이콘">

[![Marketplace](https://vsmarketplacebadges.dev/version-short/Hun-Bot.bareun-korean-grammar-assistant.svg)](https://marketplace.visualstudio.com/items?itemName=Hun-Bot.bareun-korean-grammar-assistant)
[![Installs](https://vsmarketplacebadges.dev/installs-short/Hun-Bot.bareun-korean-grammar-assistant.svg)](https://marketplace.visualstudio.com/items?itemName=Hun-Bot.bareun-korean-grammar-assistant)
[![CI](https://github.com/Hun-Bot2/smart-korean-grammar-assistant/actions/workflows/ci.yml/badge.svg)](https://github.com/Hun-Bot2/smart-korean-grammar-assistant/actions/workflows/ci.yml)
[![MIT License](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

BKGA(Bareun Korean Grammar Assistant)는 [바른AI(Bareun AI)](https://bareun.ai/)의 교정 API를 사용하는 VS Code 확장 프로그램입니다. Markdown, MDX, 텍스트 문서의 맞춤법, 띄어쓰기, 표준어 등을 검사하고 수정합니다. 코드, 수식, 링크 주소는 검사하지 않으며, 이미 검사한 문장은 다시 전송하지 않습니다.

<img src="docs/images/hero.gif" width="720" alt="Cmd+K A로 문서 전체를 교정하는 모습">

## 시작하기

1. [바른AI](https://bareun.ai/)에서 API 키를 발급받습니다.
2. 명령 팔레트(`Cmd/Ctrl+Shift+P`)에서 **BKGA: API 키 설정**을 실행합니다.
3. 문서를 열고 단축키를 누릅니다. `Cmd/Ctrl+K`를 누른 뒤 `A` 또는 `G`를 누르는 방식입니다.

| 단축키 | 동작 |
|---|---|
| `Cmd/Ctrl+K` → `A` | 문서 전체 교정 |
| `Cmd/Ctrl+K` → `G` | 검사만 (밑줄과 수정안 표시) |
| `Cmd/Ctrl+Z` | 교정 취소 |

| 지원 문서 | 검사하지 않는 부분 |
|---|---|
| Markdown (`.md`, `SKILL.md`, `*.prompt.md`, `*.instructions.md`, `*.agent.md`) | 코드, 수식, HTML 주석, front matter |
| MDX (`.mdx`) | 위 항목, `import`/`export`, JSX 태그와 속성, `{ }` 안의 식 |
| 텍스트 (`.txt`, 저장하지 않은 새 문서) | 코드, 수식, HTML 주석 |

요구 사항: VS Code 1.85 이상, 바른AI API 키

## 주요 기능

- **문서 전체 교정:** 수정된 부분은 점선으로 남고, 마우스를 올리면 수정 전 표현과 이유가 보입니다. 알림에서 교정 전후를 비교하거나 한 번에 취소할 수 있습니다.
- **검사 모드:** 원문은 그대로 두고 오류 유형별로 밑줄과 배경색을 표시합니다. 여러 수정안을 골라 반영하려면 **BKGA: 목록으로 검토 후 고치기**를 실행합니다.
- **영어가 섞인 문장:** 영어 뒤의 조사를 고칩니다(`API 를` → `API를`, `JSON로` → `JSON으로`). `recursive한`, `template하게`는 그대로 둡니다.
- **한/영 전환 오류:** 영문 자판으로 입력한 한글을 복원합니다(`안녕gktpdy` → `안녕하세요`). 로컬에서 검사합니다.
- **사용량 표시:** 검사할 때마다 사용한 어절과 남은 어절을 보여 줍니다. 남은 사용량의 1/4을 넘게 보낼 때는 먼저 묻습니다.
- **사용자 사전:** 빠른 수정(`Cmd/Ctrl+.`)에서 단어를 무시하거나 사용자 사전에 추가하면 밑줄이 바로 사라집니다. 단어는 이 컴퓨터에 저장하고, **BKGA: 사용자 사전 동기화**를 실행할 때만 [바른AI 사용자 사전](https://bareun.ai/custom-dict)으로 보냅니다. **BKGA: 무시한 단어·사용자 사전에서 단어 삭제**로 여러 단어를 한 번에 지울 수 있습니다.
- **문장 무시:** 인용문처럼 그대로 둘 문장은 빠른 수정이나 우클릭 메뉴에서 무시합니다. 무시한 문장은 고치지 않고 바른AI로도 보내지 않습니다. 문장을 고치면 다시 검사하며, **BKGA: 무시한 문장 보기·해제**로 되돌릴 수 있습니다.

<img src="docs/images/hover.png" width="600" alt="밑줄에 마우스를 올리면 오류 유형, 수정안, 관련 규정이 표시된다">

| 유형 | 검사 항목 | 색상 |
|---|---|---|
| 맞춤법 | 어법, 단어, 오탈자, 한/영 전환 오류 | 주황 |
| 띄어쓰기 | 띄어쓰기 | 하늘색 |
| 어휘 | 표준어, 외래어 표기, 혼동 단어 | 분홍 |
| 기타 | 문장, 확인 필요 항목 | 회색 |

## 동작 방식

명령을 실행했을 때만 검사합니다. 문장마다 결과를 저장해 두고, 저장된 결과가 없는 문장만 바른AI API로 보냅니다. 화면에 보이는 문장부터 최대 8개 요청을 동시에 보내며, 요청 크기와 간격은 요금제와 응답 속도에 맞춰 조절합니다.

<img src="docs/images/diagram-flow.png" width="720" alt="명령을 실행하면 문서를 문장으로 나누고 저장된 결과와 비교해, 결과가 없는 문장만 바른AI API로 보낸 뒤 교정하거나 밑줄을 표시하고 결과를 저장한다">

## 데이터 처리 및 보안

- **명령 실행 시에만 전송:** 문서를 열거나 입력·저장하는 동안에는 아무것도 보내지 않습니다. 단축키나 명령으로 검사를 실행했을 때만, 저장된 결과가 없는 문장을 바른AI(`api.bareun.ai`)로 보냅니다.
- **보내지 않는 부분:** 코드 블록, front matter, 수식, HTML 주석(`<!-- ... -->`), MDX의 코드(`import`/`export`, JSX 태그, `{ }` 식), 한글이 없는 문장, 무시한 문장, `bkga.includePaths` 밖의 파일은 보내지 않습니다.
- **가리는 정보:** 인라인 코드, 링크 주소, 이메일, 전화번호, 주민등록번호, 여권·운전면허·카드·계좌번호, IP 주소, 파일 경로, `비밀번호:` 뒤의 값, 토큰은 `x`와 `0`으로 바꿔 보냅니다.
- **가리지 못하는 본문과 주의 사항:** 맞춤법을 검사하려면 한국어 문장 자체는 바른AI 서버로 전송되어야 합니다. **일기, 비공개 업무·데이터베이스 기록, 문장 속 이름·집 주소·회사 정보처럼 일반 문장으로 적힌 민감한 내용은 자동으로 가리지 못합니다.** 전송된 글의 처리는 [바른AI 서비스 약관](https://bareun.ai/service)을 따르므로, 외부로 보내면 안 되는 문서에서는 검사를 실행하지 마세요.
- **비공개 폴더·문서 보호:** 비공개 노트 폴더의 `.vscode/settings.json`에 `"bkga.enabled": false`를 넣으면 그 폴더에서는 실수로 단축키를 눌러도 전송되지 않습니다. 공개 글과 비공개 메모가 섞인 작업 공간에서는 `bkga.includePaths`(예: `["content/blog/**/*.md"]`)로 검사할 폴더만 지정할 수 있습니다.
- **API 키와 엔드포인트:** API 키는 VS Code SecretStorage(OS 키체인)에만 저장하며 `settings.json`에 남기지 않습니다. 엔드포인트는 사용자 설정에서만 바꿀 수 있고 HTTPS만 허용합니다(로컬 서버는 `http://localhost` 허용).
- **검사 결과와 로그:** 검사 결과는 로컬 확장 저장소에 암호화해 보관하며 **BKGA: 저장된 검사 결과 지우기**로 지우거나 `bkga.rememberResults`를 끌 수 있습니다. 로그에는 문서 내용, API 키, 응답 본문을 기록하지 않습니다.

자세한 내용은 [개인 정보와 보안](docs/security.md)에 있습니다. 취약점은 [보안 정책](SECURITY.md)에 따라 비공개로 알려 주세요.

## 설정

| 설정 | 기본값 | 설명 |
|---|---|---|
| `bkga.enabled` | `true` | 맞춤법 검사 사용 (폴더별 `.vscode/settings.json`에서 끌 수 있음) |
| `bkga.includePaths` | `[]` | 검사 대상 파일. 비워 두면 지원 문서 모두 |
| `bkga.ignoreWords` | `[]` | 교정하지 않을 단어 (사용자 설정에서만) |
| `bkga.allowJoinedTerms` | `false` | 붙여 쓴 전문 용어를 그대로 둠 (예: 인공지능) |
| `bkga.allowJoinedAuxiliaryVerbs` | `false` | 붙여 써도 되는 보조 용언을 그대로 둠 (예: 꺼져간다) |
| `bkga.highlightCategories` | `true` | 오류 유형별 배경색 |
| `bkga.inlineSuggestions` | `true` | 커서 줄에 수정안 표시 |
| `bkga.severity` | `auto` | 진단 심각도 |
| `bkga.rememberResults` | `true` | 검사 결과 로컬 저장 |

나머지 설정과 명령은 VS Code 설정과 명령 팔레트에서 `bkga`로 검색할 수 있습니다.

## 문제 해결

| 증상 | 해결 방법 |
|---|---|
| 상태 표시줄에 `API 키 설정` 표시 | 클릭해서 API 키 등록 |
| `바른AI가 API 키를 받아들이지 않았습니다` | 알림의 **API 키 다시 입력하고 검사하기** 클릭 |
| `바른AI 사용량이 모자랍니다` | [bareun.ai](https://bareun.ai/)에서 사용량 확인. 다시 검사하면 남은 문장만 전송 |
| `회사 네트워크가 바른AI와의 연결을 막고 있습니다` | 네트워크 관리자에게 `api.bareun.ai`와 `bareun.ai` 허용 요청 |
| 검사 후 남은 어절이 표시되지 않음 | 바른AI 사용량 조회가 실패한 상태. 검사와 교정은 정상 동작 |
| 단축키에 반응이 없음 | 지원 문서인지, `bkga.includePaths`, 상태 표시줄의 `⊘ BKGA`(꺼짐) 확인 |
| 기타 오류 | **BKGA: 상태 진단**의 내용을 [GitHub Issues](https://github.com/Hun-Bot2/smart-korean-grammar-assistant/issues/new/choose)에 등록 |

## 기여

버그 신고, 제안, 코드 모두 환영합니다. [기여 안내](CONTRIBUTING.md)와 [행동 강령](CODE_OF_CONDUCT.md)을 확인해 주세요.

## 개발자 및 라이선스

<img src="docs/brand/hun-bot-robot.png" width="48" alt="Hun-Bot 로봇 아이콘" align="left">

**Hun-Bot** · [GitHub @Hun-Bot2](https://github.com/Hun-Bot2) · [MIT License](LICENSE) · [변경 이력](CHANGELOG.md)
<br clear="left">

바른AI(Bareun AI)는 Baikal AI의 한국어 처리 엔진으로, 부산대학교 맞춤법 검사기(바른한글)와는 별개의 서비스입니다. API 이용에는 [바른AI 서비스 약관](https://bareun.ai/service)이 적용됩니다.
