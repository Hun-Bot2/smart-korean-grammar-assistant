# 바른AI 한국어 맞춤법 검사기 (BKGA)

<img src="media/icon.png" width="96" alt="바른AI 한국어 맞춤법 검사기 아이콘">

[![Marketplace](https://img.shields.io/visual-studio-marketplace/v/Hun-Bot.bareun-korean-grammar-assistant?label=Marketplace)](https://marketplace.visualstudio.com/items?itemName=Hun-Bot.bareun-korean-grammar-assistant)
[![Installs](https://img.shields.io/visual-studio-marketplace/i/Hun-Bot.bareun-korean-grammar-assistant)](https://marketplace.visualstudio.com/items?itemName=Hun-Bot.bareun-korean-grammar-assistant)
[![CI](https://github.com/Hun-Bot2/smart-korean-grammar-assistant/actions/workflows/ci.yml/badge.svg)](https://github.com/Hun-Bot2/smart-korean-grammar-assistant/actions/workflows/ci.yml)
[![MIT License](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

BKGA(Bareun Korean Grammar Assistant)는 [바른AI(Bareun AI)](https://bareun.ai/)의 교정 API를 사용하는 VS Code 확장 프로그램입니다. Markdown 문서의 맞춤법, 띄어쓰기, 표준어 등을 검사하고 수정합니다.

코드, 수식, 링크 주소는 검사 대상에서 제외합니다. 문서 전체를 한 번에 교정하거나 수정안을 검토한 후 개별적으로 반영할 수 있으며, 이미 검사한 문단은 캐시에서 결과를 가져옵니다.

![Cmd+K A로 문서 전체를 교정하는 모습](docs/images/hero.gif)
<sub>시연 영상은 3배속으로 재생됩니다.</sub>

## 설치 및 사용 방법

요구 사항: VS Code 1.85 이상, 바른AI API 키

1. [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=Hun-Bot.bareun-korean-grammar-assistant)에서 BKGA를 설치합니다.
2. [바른AI](https://bareun.ai/)에서 API 키를 발급받은 후, 명령 팔레트(`Cmd/Ctrl+Shift+P`)에서 **BKGA: API 키 설정**을 실행합니다.
3. Markdown 파일을 열고 아래 단축키로 교정하거나 검사합니다.

| 기능 | macOS | Windows / Linux |
|---|---|---|
| 문서 전체 교정 | `Cmd+K` → `A` | `Ctrl+K` → `A` |
| 검사 및 수정 제안 | `Cmd+K` → `G` | `Ctrl+K` → `G` |
| 교정 취소 | `Cmd+Z` | `Ctrl+Z` |

`Cmd/Ctrl+K`를 먼저 누른 뒤 `A` 또는 `G`를 누르는 방식입니다. 전체 교정은 상태 표시줄의 **BKGA** 또는 에디터의 우클릭 메뉴에서도 실행할 수 있습니다.

설치 시 표시되는 시작 안내는 명령 팔레트의 **BKGA: 시작 안내 열기**에서 다시 확인할 수 있습니다.

## 주요 기능

### 문서 전체 교정

교정 결과는 문서에 일괄 반영됩니다. 수정된 부분은 초록색으로 잠시 강조된 후 점선과 스크롤바에 표시되며, 마우스를 올리면 수정 전 표현과 교정 이유를 확인할 수 있습니다. 교정을 취소하거나 다시 검사하면 표시가 사라집니다.

교정이 끝나면 유형별 수정 건수와 처리 시간을 알림에 표시합니다. 알림에서 VS Code의 Diff Editor를 열어 교정 전후를 비교하거나 전체 변경 사항을 취소할 수 있습니다.

### 검사 및 개별 교정

검사 모드에서는 원문을 변경하지 않습니다. 오류 유형에 따라 밑줄과 배경색을 표시하고, 커서가 위치한 줄에 수정안을 인라인으로 제시합니다. 검사 후 문서를 편집해도 진단 위치가 변경된 텍스트를 따라 이동합니다.

<img src="docs/images/inline.png" width="600" alt="검사 모드: 오류 유형별 밑줄과 배경색">

상태 표시줄의 **BKGA n**에 마우스를 올리면 유형별 오류 건수를 확인할 수 있습니다. 여러 수정안을 한꺼번에 검토하려면 명령 팔레트에서 **BKGA: 목록으로 검토 후 고치기**를 실행합니다.

<img src="docs/images/hover.png" width="600" alt="밑줄에 마우스를 올리면 오류 유형, 수정안, 관련 규정이 표시된다">

### 한/영 전환 오류

한글을 입력하려다 영문 자판으로 입력한 문자열을 두벌식 자판 배열에 따라 복원합니다. 예를 들어 `안녕gktpdy`는 `안녕하세요`로 교정합니다. 이 검사 자체는 로컬에서 수행하며 영어 단어, 코드 식별자, 파일 경로, URL은 대상에서 제외합니다.

<img src="docs/images/keyboard-slip.png" width="520" alt="한/영 전환 오류 진단">

### 사용자 사전

제품명이나 기술 용어처럼 일반적인 맞춤법 규칙을 적용하기 어려운 표현은 빠른 수정(`Cmd/Ctrl+.`) 또는 우클릭 메뉴에서 관리할 수 있습니다.

| 기능 | 동작 |
|---|---|
| 무시하기 | `bkga.ignoreWords`에 등록하여 해당 단어를 교정 대상에서 제외 |
| 사용자 사전에 추가 | [바른AI 사용자 사전](https://bareun.ai/custom-dict)과 동기화하여 검사에 반영. 추천 사전을 우선 표시 |

동기화 시 같은 이름의 사전은 전체 교체됩니다. 팀 단위로 관리하는 경우 단어 목록을 워크스페이스 설정(`.vscode/settings.json`)에 두면 됩니다.

### 진단 유형

| 유형 | 검사 항목 | 기본 심각도 | 표시 색상 |
|---|---|---|---|
| 맞춤법 | 어법(`GRAMMER`), 단어(`WORD`), 오탈자(`TYPO`), 한/영 전환 오류 | Warning | 주황 |
| 띄어쓰기 | `SPACING` | Information | 하늘색 |
| 어휘 | 표준어, 외래어 표기, 혼동 단어 | Information | 분홍 |
| 기타 | 문장, 확인 필요 항목 | Information | 회색 |

색각 다양성을 고려한 Okabe–Ito 팔레트를 사용하며, 진단 메시지와 Hover에 오류 유형을 함께 표시합니다.

## 동작 방식

v1.0에서는 입력이 멈출 때마다 문서 전체를 API로 전송했습니다. v1.1부터는 사용자가 명령을 실행한 시점에만 검사하며, 문단 단위로 결과를 캐싱해 동일한 내용에 대한 API 요청을 줄였습니다.

| | v1.0 | v1.1 |
|---|---|---|
| 검사 시점 | 입력 중(입력 중단 시) | 명령 실행 시 |
| API 전송 범위 | 문서 전체 | 캐시에 결과가 없는 문단 |
| BKGA로 교정한 문단의 재검사 | API 요청 발생 | 캐시 재사용 |

<img src="docs/images/diagram-flow.png" width="720" alt="명령을 실행하면 문서를 문단으로 나누고 캐시와 비교해, 결과가 없는 문단만 바른AI API로 보낸 뒤 교정하거나 밑줄을 표시하고 결과를 저장한다">

### Markdown 파싱과 캐시

Markdown에서 교정 가능한 텍스트를 문단 단위로 추출합니다. 코드 블록, 인라인 코드, 링크 주소, front matter, 수식, HTML 주석은 검사와 API 전송 대상에서 제외합니다.

각 문단의 SHA-256 해시를 캐시 키로 사용합니다. 이전에 검사했거나 BKGA로 교정한 문단은 저장된 결과를 재사용합니다. 새로 작성하거나 수정한 문단 중 캐시에 결과가 없는 문단만 API로 전송합니다. `bkga.rememberResults`를 활성화하면 VS Code를 재시작한 이후에도 캐시를 사용할 수 있습니다.

### API 요청과 진단 처리

긴 문단은 문장 경계를 기준으로 약 120자 단위로 분할합니다. 최대 8개의 요청을 동시에 처리하며 현재 에디터에 표시된 영역을 우선 검사합니다. 전송할 텍스트가 2,000자 이상이면 진행률을 표시하고 검사 중 취소할 수 있습니다.

| 바른AI API | BKGA (로컬) |
|---|---|
| 맞춤법·띄어쓰기·표준어·외래어 표기 검사 | Markdown 파싱, 캐시 조회 및 요청 관리 |
| 교정 후보, 교정 이유 및 관련 규정 | 일괄 교정, 진단 표시, 교정 취소 |
| 기본형과 품사 정보 | 이모지가 포함된 문서의 진단 위치 보정 |
| 사용자 사전 | 한/영 전환 오류 검사 |

## 데이터 처리 및 보안

| 항목 | 처리 방식 |
|---|---|
| API 전송 | 명령 실행 시 캐시에 결과가 없는 검사 대상 문단의 텍스트를 바른AI API(`api.bareun.ai`)로 전송 |
| 전송 제외 | Markdown의 비검사 영역, `bkga.includePaths`에 포함되지 않는 파일, Git diff 등의 가상 문서 |
| API 키 | VS Code SecretStorage에 저장(macOS 키체인, Windows 자격 증명 관리자, Linux libsecret). `settings.json` 및 Settings Sync에 기록하지 않음 |
| API 엔드포인트 | 사용자 설정에서만 변경 가능. HTTPS만 허용하되 로컬 서버(`http://localhost`)는 예외 |
| 검사 결과 | `bkga.rememberResults`가 활성화된 경우 VS Code의 로컬 확장 저장소에 보관. 문단 해시를 키로 사용 |
| 로그 | 문서 내용, API 키, 응답 본문을 기록하지 않음 |

v1.0.x에서 설정 파일에 저장한 API 키는 SecretStorage로 자동 이전하고 기존 설정에서 제거합니다. API 엔드포인트는 워크스페이스 설정으로 변경할 수 없으므로, 외부 저장소의 설정만으로 API 키를 다른 서버에 전송하도록 지정할 수 없습니다.

저장된 검사 결과에는 오류 위치, 수정 후보, 설명이 포함됩니다. 캐시를 삭제하려면 **BKGA: 저장된 검사 결과 지우기**를 실행하고, 이후 로컬 저장을 원하지 않으면 `bkga.rememberResults`를 비활성화합니다.

## 설정

VS Code 설정에서 `bkga`를 검색하면 다음 항목을 변경할 수 있습니다.

| 설정 | 기본값 | 설명 |
|---|---|---|
| `bkga.enabled` | `true` | 확장 활성화 여부 |
| `bkga.includePaths` | `["**/*.md"]` | 검사 대상 파일 glob. 빈 배열은 모든 Markdown 파일 |
| `bkga.ignoreWords` | `[]` | 교정 대상에서 제외할 단어 |
| `bkga.ignoreEnglishInMarkdown` | `true` | 영어로만 구성된 부분 제외 |
| `bkga.highlightCategories` | `true` | 오류 유형별 배경색 표시 |
| `bkga.inlineSuggestions` | `true` | 커서가 위치한 줄에 인라인 수정안 표시 |
| `bkga.severity` | `auto` | 진단 심각도 (`error`, `warning`, `information`, `hint` 지정 가능) |
| `bkga.maxDocumentLength` | `200000` | 검사할 문서의 최대 길이 |
| `bkga.rememberResults` | `true` | 검사 결과의 로컬 저장 여부 |
| `bkga.bareun.endpoint` | 바른AI 클라우드 | API 엔드포인트 (사용자 설정 전용) |
| `bkga.customDictionary.*` | — | 사용자 사전 설정 (enabled, domainName, 단어 목록) |

단축키는 VS Code의 Keyboard Shortcuts(`Cmd/Ctrl+K` → `Cmd/Ctrl+S`)에서 `bkga`를 검색해 변경할 수 있습니다. 나머지 명령은 명령 팔레트에서 `BKGA:`를 검색하면 확인할 수 있습니다.

## 문제 해결

| 증상 | 해결 방법 |
|---|---|
| 상태 표시줄에 `API 키 설정` 표시 | 상태 표시줄을 클릭해 API 키 등록 |
| `API 키가 거부되었습니다` | 키 만료 여부와 입력값을 확인한 후 **BKGA: API 키 설정** 실행 |
| 단축키를 실행해도 반응이 없음 | Markdown 파일 여부, `bkga.includePaths`, 확장 활성화 상태(`⊘ BKGA`) 확인 |
| 기타 오류 | **BKGA: 로그 보기** 실행 후 로그와 재현 방법을 [GitHub Issues](https://github.com/Hun-Bot2/smart-korean-grammar-assistant/issues)에 등록 |

## 개발 및 기여

```bash
npm ci
npm test
npm run test:integration
```

`npm test`는 단위 테스트를, `npm run test:integration`은 모의 바른AI 서버와 실제 VS Code 환경을 이용한 통합 테스트를 실행합니다.

버그 및 기능 제안은 [GitHub Issues](https://github.com/Hun-Bot2/smart-korean-grammar-assistant/issues)에 남겨 주세요. Pull Request도 환영합니다. [변경 이력](CHANGELOG.md)에서 버전별 변경 사항을 확인할 수 있습니다.

## 개발자 및 라이선스

<img src="docs/brand/hun-bot-robot.png" width="64" alt="Hun-Bot 로봇 아이콘" align="left">

**Hun-Bot** · [GitHub @Hun-Bot2](https://github.com/Hun-Bot2)  
[MIT License](LICENSE) © Hun-Bot2
<br clear="left">

바른AI(Bareun AI)는 Baikal AI의 한국어 처리 엔진으로, 부산대학교 맞춤법 검사기(바른한글)와는 별개의 서비스입니다. BKGA는 바른AI API가 제공하는 검사 결과를 사용하며, API 이용에는 [바른AI 서비스 약관](https://bareun.ai/)이 적용됩니다.
