# 기여 안내

버그 신고, 기능 제안, 문서 수정, 코드 모두 환영합니다. *Issues and pull requests in English are welcome too.*

참여하는 모든 사람은 [행동 강령](CODE_OF_CONDUCT.md)을 따릅니다.

## 어디에 남기나요

| 내용 | 위치 |
|---|---|
| 버그, 기능 제안 | [이슈](https://github.com/Hun-Bot2/smart-korean-grammar-assistant/issues/new/choose) |
| 보안 취약점 | [SECURITY.md](SECURITY.md) (공개 이슈에 올리지 마세요) |
| 교정 결과가 틀림, API 키, 요금 | [바른AI](https://bareun.ai/). 교정 판단은 바른AI 서버가 합니다 |

이슈, PR, 테스트에는 **API 키와 개인적인 글을 넣지 마세요.** 문제가 다시 생기는 짧은 예문으로 바꿔 주세요.

## 개발 환경

Node 22 이상과 VS Code가 필요합니다. API 키 없이도 모든 테스트를 실행할 수 있습니다.

```bash
git clone https://github.com/Hun-Bot2/smart-korean-grammar-assistant.git
cd smart-korean-grammar-assistant
npm ci --ignore-scripts
npm run check
```

VS Code로 폴더를 열고 `F5`를 누르면 확장이 실행된 새 창에 예제 문서가 열립니다.

| 명령 | 용도 |
|---|---|
| `npm run check` | 타입 검사와 단위 테스트 |
| `npm run test:integration` | 실제 VS Code를 내려받아 가짜 바른AI 서버로 테스트. 테스트 창이 앞에 뜨므로 끝날 때까지 키보드를 쓰지 마세요 |
| `npm run package` | 설치 파일(`.vsix`) 생성 |

코드 구조는 [docs/architecture.md](docs/architecture.md), 지켜야 할 보안 규칙은 [AGENTS.md](AGENTS.md#보안-규칙)에 있습니다. 코딩 에이전트도 같은 파일을 읽습니다.

## PR 보내기

1. 큰 변경은 이슈에서 먼저 이야기해 주세요. 오타와 작은 버그는 바로 PR을 보내도 됩니다.
2. `main`에서 브랜치를 만들고, PR 하나에는 한 가지 변경만 담습니다.
3. 동작을 바꾸면 테스트를 추가합니다. 버그 수정이면 고치기 전에 실패하는 테스트입니다.
4. 사용자가 알아챌 변경이면 [CHANGELOG.md](CHANGELOG.md)의 `[Unreleased]`에 한 줄을 추가합니다.
5. `npm run check`와 `npm run test:integration`이 통과하는지 확인합니다.

버전 변경과 배포는 유지관리자가 합니다.

## 라이선스

기여한 내용은 이 저장소와 같은 [MIT License](LICENSE)로 배포됩니다.
