# 개인 정보와 보안

글과 API 키를 다루는 방식입니다. 취약점은 [SECURITY.md](../SECURITY.md)의 방법으로 신고해 주세요.

## 보내는 것

| 언제 | 무엇을 | 어디로 |
|---|---|---|
| 검사, 교정 명령을 실행할 때 | 저장된 결과가 없는 문장, 사용자 사전 이름, API 키 | 바른AI 교정 API (`api.bareun.ai`) |
| 검사할 문장이 있을 때, 10분에 한 번까지 | API 키 | 바른AI 사용량 조회 API (`bareun.ai`) |
| 사용자 사전 동기화를 실행할 때 | 사용자 사전의 모든 단어와 이름, API 키 | 바른AI 사용자 사전 API (`api.bareun.ai`) |

모든 요청에 BKGA의 버전과 앱 ID가 함께 갑니다. 앱 ID는 모든 사용자에게 같은 값이고, 바른AI가 앱별 호출 수를 세는 데 씁니다.

그 밖의 통신은 없습니다. 사용 통계와 오류 보고를 수집하지 않습니다.

## 보내지 않는 것

| 대상 | 처리 |
|---|---|
| 코드 블록, front matter, `$$` 수식, HTML 주석, `<pre>`, `<script>`, `<style>` | 제외 |
| MDX의 `import`, `export`, JSX 태그와 속성, `{ }` 안의 식 | 제외. 문장 중간에 있으면 가림 |
| `.txt`를 뺀 일반 텍스트 파일 (키, 로그, `.env` 등) | 제외 |
| 한글이 없는 문장 | 제외 (`bkga.ignoreEnglishInMarkdown`을 끄면 전송) |
| 인라인 코드, 링크 주소, HTML 태그, 인라인 수식 | 글자는 `x`, 숫자는 `0`으로 가림 |
| 이메일, 전화번호, 주민등록번호, 여권번호, 운전면허번호, 카드번호, 계좌번호 | 가림 |
| `비밀번호:`, `ID:`, `token=` 뒤의 값, 16자 이상의 키와 토큰 | 가림 |
| IP 주소, 파일 경로 | 가림 |

**문장 속 이름, 집 주소, 회사 정보는 가리지 못합니다.** 규칙으로 구별할 수 없어 그대로 전송합니다.

## 저장하는 것

| 대상 | 위치 | 보호 |
|---|---|---|
| API 키 | VS Code SecretStorage | OS 키체인으로 암호화 |
| 검사 결과 | 확장 저장소의 `results-v2.json` | 문장 자체를 키로 쓰는 AES-256-GCM. 원문이 없으면 열 수 없음 |
| 무시한 단어, 사용자 사전 | VS Code 사용자 설정. 프로젝트 설정에는 쓰지 않고, 있어도 무시함 | 없음 (읽을 수 있는 글자로 저장) |
| 무시한 문장 | 확장 저장소 (`globalState`) | 문장의 해시만 저장. 원문은 저장하지 않음 |
| 로그 | VS Code 로그 폴더의 `BKGA.log` | 상태 코드, 글자·문장·어절 수, 시간만 기록 |

## 막는 위험

| 위험 | 막는 방법 | 코드 |
|---|---|---|
| `settings.json`이나 설정 동기화로 키가 새어 나감 | 키를 SecretStorage로 옮기고 설정에서 지움 | `src/bareun/credentials.ts` |
| 프로젝트 설정이 키를 다른 서버로 보냄 | 엔드포인트는 사용자 설정만 허용, HTTPS만 허용, 리디렉션 거부 | `src/core/endpoint.ts`, `src/bareun/client.ts` |
| 오류 메시지에 키나 경로가 섞임 | 오류의 종류와 코드만 기록 | `src/core/bareunError.ts` |
| 문서나 응답에 심은 링크와 HTML이 실행됨 | 모든 글자를 이스케이프, 호버에서 실행할 수 있는 명령을 목록으로 제한, 웹뷰 스크립트 금지 | `src/core/escape.ts`, `src/ui/hover.ts`, `src/dictionary/panel.ts` |
| 특이한 문서가 VS Code를 멈추게 함 | 정규식 처리 시간을 단위 테스트로 확인 | `tests/unit/markdown.test.ts`, `tests/unit/mdx.test.ts` |
| 설치한 패키지가 악성 코드를 실행함 | 런타임 의존성 없음, 설치 스크립트 차단, CI 액션을 커밋 해시로 고정 | `package.json`, `.github/workflows/` |
| 개발 도구에서 취약점이 새로 발견됨 | PR, 매주 월요일, 배포할 때마다 확인. 심각한 것은 이유를 적어 허용하기 전까지 실패 | `scripts/audit.js`, `.github/workflows/audit.yml` |
| 설치한 패키지가 바꿔치기됨 | npm에서 온 것인지, 체크섬이 있는지 단위 테스트로 확인하고 npm 서명을 검사 | `tests/unit/architecture.test.ts`, `package.json`의 `audit` |
| 배포 토큰이 새어 가짜 업데이트가 올라감 | GitHub에 토큰을 저장하지 않음. 배포할 때 15분짜리 권한을 받고, 그 작업에서는 배포 도구만 실행 | `.github/workflows/publish.yml` |
| 보이지 않는 글자로 악성 코드를 숨김 | 저장소의 모든 텍스트 파일을 단위 테스트로 확인 | `tests/unit/architecture.test.ts` |

## 배포 설정

`v`로 시작하는 태그를 올리면 `.github/workflows/publish.yml`이 확장을 만들고, 승인을 받은 뒤 Marketplace에 올립니다. 워크플로 파일은 태그마다 따로 있어 고쳐 쓸 수 있으므로, 실제로 막는 것은 저장소 밖의 아래 설정입니다. **첫 태그를 올리기 전에 순서대로 설정합니다.**

| 순서 | 위치 | 설정 |
|---|---|---|
| 1 | GitHub 저장소 > Settings > Environments | `marketplace` 환경을 만들고 Required reviewers에 본인을 지정 |
| 2 | 같은 화면의 Deployment branches and tags | 태그 규칙 `v*`만 허용 |
| 3 | [Marketplace 게시자 페이지](https://marketplace.visualstudio.com/manage) > Trusted Publishing | 저장소 `Hun-Bot2/smart-korean-grammar-assistant`, 워크플로 `publish.yml`, 환경 `marketplace` |
| 4 | 첫 배포가 끝난 뒤 | 쓰던 배포 토큰을 Azure DevOps에서 폐기하고 `vsce logout Hun-Bot` 실행 |

- 환경을 먼저 만들지 않으면 GitHub가 승인 없는 환경을 자동으로 만듭니다.
- Trusted Publishing에 환경 이름을 넣지 않으면 승인 없이도 배포할 수 있습니다.

## 남는 위험

- 바른AI로 보낸 글의 보관과 이용은 [바른AI 서비스 약관](https://bareun.ai/service)을 따릅니다.
- `results-v2.json`과 무시한 문장 목록에는 문장의 해시가 있습니다. 같은 문장을 가진 사람은 그 문장을 검사하거나 무시했는지 알 수 있습니다.
- GitHub나 Marketplace 계정을 빼앗기면 가짜 업데이트를 막지 못합니다. 두 계정 모두 2단계 인증을 켭니다.
- 이전 버전의 문제와 할 일은 [SECURITY.md](../SECURITY.md#지원-버전)에 있습니다.
