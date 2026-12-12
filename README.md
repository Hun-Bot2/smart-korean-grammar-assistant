# 바른AI 한국어 맞춤법 검사기 (BKGA)

<img src="media/icon.png" width="96" alt="바른AI 한국어 맞춤법 검사기 아이콘">

[![Marketplace](https://img.shields.io/visual-studio-marketplace/v/Hun-Bot.bareun-korean-grammar-assistant?label=Marketplace)](https://marketplace.visualstudio.com/items?itemName=Hun-Bot.bareun-korean-grammar-assistant)
[![Installs](https://img.shields.io/visual-studio-marketplace/i/Hun-Bot.bareun-korean-grammar-assistant)](https://marketplace.visualstudio.com/items?itemName=Hun-Bot.bareun-korean-grammar-assistant)
[![CI](https://github.com/Hun-Bot2/smart-korean-grammar-assistant/actions/workflows/ci.yml/badge.svg)](https://github.com/Hun-Bot2/smart-korean-grammar-assistant/actions/workflows/ci.yml)
[![MIT License](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

BKGA(Bareun Korean Grammar Assistant)는 [바른AI(Bareun AI)](https://bareun.ai/)의 교정 API를 사용하는 VS Code 확장 프로그램입니다. Markdown 문서의 맞춤법, 띄어쓰기, 표준어 등을 검사하고 수정합니다. 코드, 수식, 링크 주소는 검사하지 않으며, 이미 검사한 문단은 다시 전송하지 않습니다.

<img src="docs/images/hero.gif" width="720" alt="Cmd+K A로 문서 전체를 교정하는 모습">
<br><sub>시연 영상은 3배속으로 재생됩니다.</sub>

## 시작하기

1. [바른AI](https://bareun.ai/)에서 API 키를 발급받습니다.
2. 명령 팔레트(`Cmd/Ctrl+Shift+P`)에서 **BKGA: API 키 설정**을 실행합니다.
3. Markdown 파일에서 단축키를 누릅니다. `Cmd/Ctrl+K`를 누른 뒤 `A` 또는 `G`를 누르는 방식입니다.

| 단축키 | 동작 |
|---|---|
| `Cmd/Ctrl+K` → `A` | 문서 전체 교정 |
| `Cmd/Ctrl+K` → `G` | 검사만 (밑줄과 수정안 표시) |
| `Cmd/Ctrl+Z` | 교정 취소 |

요구 사항: VS Code 1.85 이상, 바른AI API 키

## 주요 기능

- **문서 전체 교정:** 수정된 부분은 점선으로 남고, 마우스를 올리면 수정 전 표현과 이유가 보입니다. 알림에서 교정 전후를 비교하거나 한 번에 취소할 수 있습니다.
- **검사 모드:** 원문은 그대로 두고 오류 유형별로 밑줄과 배경색을 표시합니다. 여러 수정안을 골라 반영하려면 **BKGA: 목록으로 검토 후 고치기**를 실행합니다.
- **한/영 전환 오류:** 영문 자판으로 입력한 한글을 복원합니다(`안녕gktpdy` → `안녕하세요`). 로컬에서 검사합니다.
- **사용자 사전:** 빠른 수정(`Cmd/Ctrl+.`)에서 단어를 무시하거나 [바른AI 사용자 사전](https://bareun.ai/custom-dict)에 추가합니다.

<img src="docs/images/hover.png" width="600" alt="밑줄에 마우스를 올리면 오류 유형, 수정안, 관련 규정이 표시된다">

| 유형 | 검사 항목 | 색상 |
|---|---|---|
| 맞춤법 | 어법, 단어, 오탈자, 한/영 전환 오류 | 주황 |
| 띄어쓰기 | 띄어쓰기 | 하늘색 |
| 어휘 | 표준어, 외래어 표기, 혼동 단어 | 분홍 |
| 기타 | 문장, 확인 필요 항목 | 회색 |

## 동작 방식

명령을 실행했을 때만 검사합니다. 문단마다 SHA-256 해시로 결과를 저장해 두고, 저장된 결과가 없는 문단만 바른AI API로 보냅니다. 긴 문단은 문장 단위로 나눠 최대 8개 요청을 동시에 처리하며, 화면에 보이는 부분부터 검사합니다.

<img src="docs/images/diagram-flow.png" width="720" alt="명령을 실행하면 문서를 문단으로 나누고 캐시와 비교해, 결과가 없는 문단만 바른AI API로 보낸 뒤 교정하거나 밑줄을 표시하고 결과를 저장한다">

## 데이터 처리 및 보안

- **전송:** 명령 실행 시 결과가 없는 문단의 텍스트만 `api.bareun.ai`로 보냅니다. 코드 블록, front matter, 수식, HTML 주석, `bkga.includePaths` 밖의 파일은 보내지 않습니다.
- **API 키:** VS Code SecretStorage(OS 키체인)에 저장하며 `settings.json`에 남기지 않습니다.
- **엔드포인트:** 사용자 설정에서만 바꿀 수 있고 HTTPS만 허용합니다.
- **검사 결과:** 로컬 확장 저장소에 보관합니다. **BKGA: 저장된 검사 결과 지우기**로 지우거나 `bkga.rememberResults`를 끌 수 있습니다.
- **로그:** 문서 내용, API 키, 응답 본문을 기록하지 않습니다.

## 설정

| 설정 | 기본값 | 설명 |
|---|---|---|
| `bkga.includePaths` | `["**/*.md"]` | 검사 대상 파일 |
| `bkga.ignoreWords` | `[]` | 교정하지 않을 단어 |
| `bkga.highlightCategories` | `true` | 오류 유형별 배경색 |
| `bkga.inlineSuggestions` | `true` | 커서 줄에 수정안 표시 |
| `bkga.severity` | `auto` | 진단 심각도 |
| `bkga.rememberResults` | `true` | 검사 결과 로컬 저장 |

나머지 설정과 명령은 VS Code 설정과 명령 팔레트에서 `bkga`로 검색할 수 있습니다.

## 문제 해결

| 증상 | 해결 방법 |
|---|---|
| 상태 표시줄에 `API 키 설정` 표시 | 클릭해서 API 키 등록 |
| `API 키가 거부되었습니다` | **BKGA: API 키 설정**으로 키를 다시 입력 |
| 단축키에 반응이 없음 | Markdown 파일인지, `bkga.includePaths`, 상태 표시줄의 `⊘ BKGA`(꺼짐) 확인 |
| 기타 오류 | **BKGA: 로그 보기**의 내용을 [GitHub Issues](https://github.com/Hun-Bot2/smart-korean-grammar-assistant/issues)에 등록 |

## 개발자 및 라이선스

<img src="docs/brand/hun-bot-robot.png" width="48" alt="Hun-Bot 로봇 아이콘" align="left">

**Hun-Bot** · [GitHub @Hun-Bot2](https://github.com/Hun-Bot2) · [MIT License](LICENSE) · [변경 이력](CHANGELOG.md)
<br clear="left">

바른AI(Bareun AI)는 Baikal AI의 한국어 처리 엔진으로, 부산대학교 맞춤법 검사기(바른한글)와는 별개의 서비스입니다. API 이용에는 [바른AI 서비스 약관](https://bareun.ai/)이 적용됩니다.
