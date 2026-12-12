# Bareun Korean Grammar Assistant (BKGA)

[![Release](https://img.shields.io/github/v/release/Hun-Bot2/smart-korean-grammar-assistant)](https://github.com/Hun-Bot2/smart-korean-grammar-assistant/releases)
[![Marketplace Version](https://img.shields.io/visual-studio-marketplace/v/Hun-Bot.bareun-korean-grammar-assistant)](https://marketplace.visualstudio.com/items?itemName=Hun-Bot.bareun-korean-grammar-assistant)
[![MIT License](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)


Bareun NLP 엔진을 사용해 마크다운 문서의 한국어 문법·맞춤법·띄어쓰기를 검사하고, 인라인 진단, 호버 설명, 빠른 수정을 제공합니다.

## 시작하기

1. [bareun.ai](https://bareun.ai/)에 가입하고 API 키를 발급받습니다.
2. 명령 팔레트(`Cmd/Ctrl+Shift+P`) → **BKGA: API 키 설정** → 키 붙여넣기.
   키는 OS 보안 저장소(키체인 등)에만 저장되고 `settings.json`에는 남지 않습니다.
3. Markdown 파일을 열면 자동으로 검사합니다.

처음 설치하면 시작 안내(Walkthrough)가 열립니다. 다시 보려면 **도움말 → 시작하기**에서 찾을 수 있습니다.

## 고치는 방법

| 범위 | 방법 |
|---|---|
| 한 곳 | 밑줄에 마우스를 올려 **수정**, 또는 `Cmd/Ctrl + .` |
| 선택 영역 | 선택 후 `Cmd/Ctrl+K G F` → 목록에서 확인 후 Enter |
| 문서 전체 | `Cmd/Ctrl+K G Shift+F` → 목록에서 확인 후 Enter |

- 일괄 수정은 항상 **목록으로 먼저 보여 주고** 선택한 것만 적용합니다. `Cmd/Ctrl+Z` 한 번으로 되돌릴 수 있습니다.
- 호버에는 바른이 제공하는 **교정 이유와 근거 규정**이 함께 표시됩니다.
- 잘못된 지적이면 **무시하기**(`bkga.ignoreWords`)나 **사용자 사전에 추가**를 고르세요.

## 표시 방식

- 밑줄은 VS Code 기본 진단 밑줄입니다. 기본값(`bkga.severity: auto`)에서는 맞춤법·오탈자가 **경고**, 띄어쓰기·표준어 등은 **정보**로 표시됩니다.
- 오른쪽 스크롤바(개요 눈금자)에 분류별 색이 표시되어, 문서 어디에 문제가 몰려 있는지 한눈에 볼 수 있습니다.

| 분류 | 바른 카테고리 | 눈금자 색 |
|---|---|---|
| 맞춤법 | `GRAMMER`, `WORD`, `TYPO` | 주황 |
| 띄어쓰기 | `SPACING` | 하늘 |
| 어휘 | `STANDARD`, `FOREIGN_WORD`, `CONFUSABLE_WORDS` | 분홍 |
| 기타 | `SENTENCE`, `CONFIRM` | 회색 |

색은 색각 이상이 있어도 구분되는 팔레트(Okabe–Ito)를 쓰고, 분류 이름은 메시지와 호버에 항상 글자로 함께 나옵니다.
- 상태 표시줄에는 **현재 문서**의 문제 수가 나오며, 마우스를 올리면 분류별 개수를 볼 수 있습니다.

## 단축키

| 명령 | Mac | Windows/Linux |
|---|---|---|
| 켜기/끄기 | `Cmd+K G E` | `Ctrl+K G E` |
| 현재 문서 다시 검사 | `Cmd+K G A` | `Ctrl+K G A` |
| 선택 영역 제안 검토 | `Cmd+K G F` | `Ctrl+K G F` |
| 문서 전체 제안 검토 | `Cmd+K G Shift+F` | `Ctrl+K G Shift+F` |
| 사용자 사전 보기 | `Cmd+K G D` | `Ctrl+K G D` |

## 개인정보와 보안

- 검사할 때 Markdown **문단 텍스트**가 바른 API(`api.bareun.ai`)로 전송됩니다. 코드 블록, YAML front matter, `$$` 수식 블록, HTML 주석은 전송하지 않습니다.
- 바뀐 문단만 다시 전송하고, 이미 검사한 문단은 캐시를 씁니다.
- API 키는 VS Code SecretStorage에만 저장됩니다. v1.0.x에서 `settings.json`에 넣었던 키는 자동으로 옮긴 뒤 지웁니다.
- 엔드포인트는 **사용자 설정에서만** 바꿀 수 있고 https만 허용됩니다(로컬 바른 서버는 `http://localhost` 허용). 워크스페이스의 `.vscode/settings.json`이 키를 다른 서버로 보내게 만들 수 없습니다.
- TLS 인증서는 항상 검증하며, 리디렉션은 따라가지 않습니다(키가 다른 호스트로 전달되지 않도록).
- 로그(출력 → BKGA)에는 문서 내용, 키, 응답 본문을 남기지 않습니다.

## 사용자 사전

[바른 사용자 사전](https://bareun.ai/custom-dict)을 연동해 고유명사나 전문 용어의 오탐을 막을 수 있습니다.

1. 밑줄 친 단어에서 `Cmd/Ctrl + .` → **사용자 사전에 추가…** (선택한 텍스트는 우클릭 메뉴에서도 추가할 수 있습니다)
2. 처음이라면 사전 이름(도메인, 영문·숫자·`-`·`_`)을 정합니다. 바른이 추천하는 품사의 사전이 목록 맨 위에 나옵니다.
3. 추가하면 바로 바른 서버에 동기화되고, 이후 검사에 자동으로 적용됩니다.

> 같은 도메인 이름의 사전은 동기화할 때 통째로 교체됩니다.

## 30초 사용 가이드
![Bareun_HowToUse_Com](https://github.com/user-attachments/assets/a3f25046-45e5-4577-931c-545bd7979b0e)

## Screenshots

#### Hover Information
![Hover Information](./assets/bkga_show.png)


#### User Dictionary
![Quick Fix](./assets/bkga_dictionary.png)


#### Problem Terminal
![Fix Selection](./assets/bkga_show.png)


## 설정

| 설정 | 기본값 | 설명 |
|---|---|---|
| `bkga.enabled` | `true` | 검사 켜기 |
| `bkga.severity` | `auto` | `auto` / `error` / `warning` / `information` / `hint` |
| `bkga.includePaths` | `["**/*.md"]` | 검사할 파일 glob. 빈 배열이면 모든 Markdown |
| `bkga.ignoreWords` | `[]` | 진단을 숨길 단어 |
| `bkga.ignoreEnglishInMarkdown` | `true` | 영어로만 된 부분은 무시 |
| `bkga.maxDocumentLength` | `200000` | 이보다 긴 문서는 자동 검사하지 않음 |
| `bkga.bareun.endpoint` | (기본 클라우드) | 사용자 설정 전용, https만 허용 |
| `bkga.customDictionary.*` | | 사용자 사전 (enabled, domainName, 단어 목록) |

## Contributing

피드백,버그 리포트, 기능 제안, 풀 리퀘스트를 환영합니다!

- **Issues**: [GitHub Issues](https://github.com/Hun-Bot2/smart-korean-grammar-assistant/issues)
- **Repository**: [GitHub](https://github.com/Hun-Bot2/smart-korean-grammar-assistant)
- **Email**: [contact@hun-bot.dev](mailto:contact@hun-bot.dev)

## License

MIT License - 자세한 내용은 [LICENSE](LICENSE) 파일을 참조하세요.
