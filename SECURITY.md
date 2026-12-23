# 보안 정책

## 신고 방법

[비공개 신고](https://github.com/Hun-Bot2/smart-korean-grammar-assistant/security/advisories/new)로 알려 주세요. 유지관리자만 볼 수 있습니다. 공개 이슈나 PR에는 올리지 마세요. *Reports in English are welcome.*

신고에 다음을 적어 주세요.

- 어떤 피해가 생기는지
- 다시 일으키는 방법
- BKGA, VS Code, 운영체제 버전

실제 API 키와 개인 문서는 넣지 마세요.

확인한 뒤 답을 드리고, 수정 버전을 배포한 다음 내용을 공개합니다. 원하시면 신고자 이름을 함께 적습니다.

## 지원 버전

최신 버전만 보안 수정을 받습니다. 아래 버전을 쓰고 있다면 최신 버전으로 올리세요.

| 버전 | 문제 |
|---|---|
| 1.0 | HTTPS 인증서를 검증하지 않고, API 키를 `settings.json`에 저장합니다. [bareun.ai](https://bareun.ai/)에서 키도 다시 발급받으세요 |
| 1.1.0~1.1.2 | 이메일, 전화번호, 토큰을 가리지 않고 전송하고, 검사 결과를 암호화하지 않고 저장합니다 |

## 대상

| 이 저장소에서 다룹니다 | 다른 곳에 알려 주세요 |
|---|---|
| API 키나 문서 내용이 새어 나감 | 바른AI 서버와 계정: [bareun.ai](https://bareun.ai/) |
| 명령을 실행하지 않았는데 문서를 전송함 | VS Code 자체: [Microsoft](https://github.com/microsoft/vscode/security/policy) |
| 가려야 할 정보를 가리지 않고 전송함 | |
| 문서나 프로젝트 설정으로 명령을 실행함 | |

어떤 정보를 보내고 저장하는지는 [docs/security.md](docs/security.md)에 있습니다.
