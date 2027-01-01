# BKGA 작업 안내

BKGA는 Markdown, MDX, 텍스트 문서의 한국어를 바른AI API로 검사하고 고치는 VS Code 확장입니다. TypeScript로 작성하며 런타임 의존성이 없습니다.

## 명령

| 명령 | 용도 |
|---|---|
| `npm ci --ignore-scripts` | 설치 (Node 24 이상) |
| `npm run check` | 타입 검사와 단위 테스트. 모든 변경 뒤에 실행합니다 |
| `npm run test:integration` | 실제 VS Code와 가짜 바른AI 서버로 통합 테스트. `src/`를 바꾸면 실행합니다 |
| `npm run audit` | 설치한 패키지의 알려진 취약점과 서명 확인. 패키지를 바꾸면 실행합니다 |
| `npx mocha -g "이름"` | 단위 테스트 일부만 실행 |
| `npm run package` | `.vsix` 생성 |

통합 테스트는 최소 지원 버전에서도 통과해야 합니다: `VSCODE_VERSION=1.85.0 npm run test:integration`

## 구조

| 위치 | 내용 |
|---|---|
| `src/core/` | VS Code를 쓰지 않는 순수 함수. 새 로직은 여기에 두고 `tests/unit/`에 테스트를 추가합니다 |
| `src/bareun/` | 바른AI 통신, API 키 보관 |
| `src/check/` | 검사 실행, 전송, 문서별 결과, 결과 저장소, 무시한 문장 |
| `src/dictionary/` | 사용자 사전 |
| `src/ui/` | 알림, 밑줄, 호버, 빠른 수정, 상태 표시줄 |
| `src/commands.ts` | 모든 명령. `package.json`의 `contributes.commands`와 같아야 합니다 |
| `src/config.ts` | 설정 읽기와 쓰기 |

- 검사 흐름과 고칠 위치: [docs/architecture.md](docs/architecture.md)
- 바른AI 요청과 응답: [docs/bareun-api.md](docs/bareun-api.md)

## 보안 규칙

예외 없이 지킵니다. 배경은 [docs/security.md](docs/security.md)에 있습니다.

1. 네트워크 요청은 `src/bareun/client.ts`에서만 보냅니다.
2. 문서 내용은 사용자가 명령을 실행했을 때만, `maskText()`로 가린 뒤 보냅니다.
3. API 키는 SecretStorage에만 저장합니다. 설정, 로그, 알림, 테스트 데이터에 넣지 않습니다.
4. 로그에는 상태 코드, 개수, 시간만 남깁니다. 오류는 `describeError()`로 기록하고 `err.message`는 쓰지 않습니다.
5. 문서와 응답에서 온 글자는 `src/core/escape.ts`를 거쳐 호버와 웹뷰에 넣습니다.
6. API 키와 엔드포인트 설정의 `scope`는 `application`입니다. 프로젝트 설정으로 바꿀 수 없어야 합니다.
7. 런타임 의존성을 추가하지 않습니다.

## 코드와 문서

- 같은 일을 하는 함수가 있는지 먼저 찾고, 있으면 그것을 씁니다.
- 코드 주석은 영어로, 코드만 봐서는 알 수 없는 이유만 적습니다.
- 사용자에게 보이는 글은 한국어 `~습니다`체로, 결과를 먼저, 한 줄에 하나씩 적습니다.
- 사용자가 알아챌 변경은 `CHANGELOG.md`의 `[Unreleased]`에 한 줄로 추가합니다.
- `mocha` 11, `@types/vscode` 1.85, `@types/node` 18은 VS Code 1.85에 맞춘 버전입니다. 올리지 않습니다.

## 요청받았을 때만 하는 일

- 커밋, push, 태그, GitHub 릴리스, Marketplace 배포(`npm run publish`)
- 버전 변경
- 실제 바른AI API 호출
