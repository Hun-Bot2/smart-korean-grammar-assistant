# 구조

## 검사 한 번의 흐름

1. `src/commands.ts`가 명령을 받습니다.
2. `src/ui/checkCommand.ts`가 검사를 실행하고, 검사하지 못한 이유나 빠진 문장을 알립니다.
3. `src/check/checker.ts`가 검사를 진행합니다. 자모가 풀린 한글은 `src/core/hangul.ts`로 먼저 합치고, 결과의 위치는 원문에 맞게 되돌립니다.
   1. `src/core/markdown.ts`: 문서를 문장으로 나누고 코드, 수식, 주석을 뺍니다. MDX의 코드는 `src/core/mdx.ts`가 찾습니다.
   2. `src/core/sensitive.ts`: 남은 코드, 주소, 개인 정보를 `x`와 `0`으로 가립니다. 길이가 그대로라 응답의 위치가 원문과 맞습니다.
   3. `src/core/keyboardSlips.ts`, `src/core/particles.ts`: 한/영 전환 오류와 영어 뒤의 조사를 로컬에서 찾습니다.
   4. `src/check/ignoredSentences.ts`: 무시한 문장을 뺍니다.
   5. `src/check/resultStore.ts`: 저장된 결과가 있는 문장을 뺍니다.
   6. `src/check/sender.ts`: 나머지 문장을 보냅니다. `src/core/checkRunner.ts`가 작은 요청으로 묶어 최대 8개씩 동시에 보내며, 화면에 보이는 문장이 먼저입니다.
   7. `src/bareun/client.ts`: 요청을 보냅니다. 응답은 `src/core/bareunResponse.ts`가 검증합니다.
4. `src/check/documentIssues.ts`가 결과를 문서별로 보관하고 VS Code 진단으로 표시합니다. 영어가 섞인 문장의 잘못된 교정과 사용자 사전의 단어를 바꾸는 교정은 `src/core/filters.ts`가 걸러 냅니다.
5. `src/extension.ts`의 `draw()`가 배경색, 수정안, 상태 표시줄을 그립니다.
6. 교정 명령이면 `src/ui/review.ts`가 편집 한 번으로 고치고, `src/ui/fixFeedback.ts`가 바뀐 곳을 표시합니다.

입력하는 동안에는 검사하지 않습니다. `src/core/followEdits.ts`가 이미 표시한 결과의 위치만 옮깁니다.

## 보내는 양과 속도

고정값을 쓰지 않고 검사할 때마다 계산합니다.

| 값 | 계산에 쓰는 것 | 코드 |
|---|---|---|
| 요청 크기 (120~1,000자) | 보낼 글자 수, 초당 요청 한도, 최근 응답 속도 | `src/core/pace.ts` |
| 요청 간격 | 초당 요청 한도, 바른AI가 요청을 거절한 기록 | `src/core/pace.ts` |
| 보내기 전 확인 | 남은 사용량의 1/4을 넘거나 남은 양보다 많을 때. 남은 양 안의 500어절 이하는 묻지 않음 | `src/core/plan.ts` |

- 초당 요청 한도와 남은 사용량은 [사용량 조회 API](bareun-api.md#사용량-조회)로 10분에 한 번까지 확인합니다.
- 확인하지 못하면 남은 사용량을 20,000어절로 보고, 요청 간격은 거절된 뒤에 늘립니다.

사용량은 다음과 같이 아낍니다.

- 문장마다 결과를 저장해, 고친 문장만 다시 보냅니다.
- 선택 영역을 고칠 때는 선택한 문장만 보냅니다.
- 같은 문장은 한 번만 보냅니다.
- 무시한 문장은 보내지 않습니다. 짧은 문장이라 옆 문장과 묶이는 경우에도 빼고 보냅니다.
- 사용자 사전에 단어를 넣고 빼는 동안에는 아무 문장도 다시 보내지 않습니다. 동기화하면 넣거나 뺀 단어가 있는 문장만 다시 보냅니다.
- 이미 보낸 요청은 검사를 멈춰도 답을 받아 저장합니다.
- 교정한 문장은 검사한 문장으로 저장합니다.

## 요청이 실패할 때

| 상황 | 동작 |
|---|---|
| 시간 초과, HTTP 5xx | 요청을 반으로 나눠 다시 보냅니다. 문장 하나만 남아도 실패하면 건너뛰고 개수를 알립니다 |
| 글의 앞부분만 검사함 | 검사하지 않은 문장을 더 작은 요청으로 다시 보냅니다. 문장 하나도 끝까지 검사하지 못하면 건너뛰고 개수를 알립니다 |
| 연속 8회 실패 | 검사를 멈춥니다 |
| HTTP 429 | 요청 간격을 늘려(0.3~1.2초) 다시 보냅니다. `Retry-After`가 있으면 그만큼 기다립니다. 5회 연속 거절되거나 30초 넘게 기다려야 하면 멈춥니다 |
| 사용량 부족 | 남은 사용량보다 큰 요청이 402, 429로 거절되면 바로 멈추고 남은 양을 알립니다 |
| HTTP 401, 403 | 검사를 멈추고 API 키를 다시 입력하도록 안내합니다 |
| 사용자 취소 | 더 보내지 않고, 받은 결과까지 표시합니다 |

어느 경우에도 이미 받은 결과는 저장하고, 다음 검사에서는 답을 받지 못한 문장만 보냅니다.

## 고칠 위치

| 할 일 | 파일 |
|---|---|
| 명령 추가 | `package.json`, `src/commands.ts` |
| 설정 추가 | `package.json`, `src/config.ts` |
| 가릴 정보 추가 | `src/core/sensitive.ts` |
| 검사할 문서 종류 추가 | `src/core/documentKind.ts`, `package.json`의 `when`과 `activationEvents` |
| 검사에서 뺄 문법 추가 | Markdown은 `src/core/markdown.ts`, MDX는 `src/core/mdx.ts` |
| 오류 유형의 이름, 설명, 색상 | `src/core/categories.ts`, `package.json`의 `contributes.colors` |
| 한/영 전환으로 잘못 잡힌 영어 단어 | `src/core/keyboardSlips.ts`의 `NAMES` |
| 놓친 한/영 전환 단어 | `src/core/keyboardSlips.ts`의 `COMMON` |
| 영어 뒤의 조사 | `src/core/particles.ts` |
| 영어가 섞인 문장에서 걸러 낼 교정 | `src/core/filters.ts` |
| 요청 크기와 간격 | `src/core/pace.ts` |
| 보내기 전에 묻는 기준 | `src/core/plan.ts` |
| 요청 크기의 범위, 동시 요청 수, 시간 제한 | `src/constants.ts` |
| 알림 문구 | `src/ui/checkCommand.ts`, `src/bareun/client.ts` |

`src/core/keyboardTable.ts`는 `scripts/build-keyboard-table.js`가 만드는 파일입니다. 직접 고치지 않습니다.

## Rust를 쓰지 않는 이유

Rust로 바꿔도 검사 시간과 사용량이 줄지 않습니다. 검사 시간은 거의 전부 바른AI의 응답을 기다리는 시간입니다.

| 문서 길이 | 로컬 처리 시간 |
|---|---|
| 3,000자 | 0.5ms |
| 20,000자 | 3ms |
| 200,000자 | 27ms |

바른AI는 요청 하나에 0.3~9초가 걸립니다. 맞춤법 엔진을 직접 만들게 되면 다시 검토합니다.

## 테스트

| 위치 | 내용 |
|---|---|
| `tests/unit/` | `src/core/`의 단위 테스트. `tests/unit/architecture.test.ts`는 [AGENTS.md](../AGENTS.md)의 규칙과 문서의 링크를 검사합니다 |
| `tests/integration/suite/` | 실제 VS Code에서 실행하는 테스트. 동작, 개인 정보, 사용량, 요금제, 실패 상황으로 나눕니다 |
| `tests/integration/mockBareun.ts` | 가짜 바른AI 서버. 본문에 `서버오류`, `한도초과`, `느린`이 있으면 그 상황을 만듭니다 |
