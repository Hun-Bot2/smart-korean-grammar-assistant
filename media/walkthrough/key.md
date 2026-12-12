## 바른AI API 키

1. [bareun.ai](https://bareun.ai/)에 가입합니다.
2. 대시보드에서 API 키를 복사합니다.
3. 명령 팔레트(`Cmd/Ctrl+Shift+P`) → **BKGA: API 키 설정**에 붙여넣습니다.

키는 VS Code SecretStorage(macOS 키체인, Windows 자격 증명 관리자, Linux libsecret)에만 저장되며
`settings.json`이나 Settings Sync에는 남지 않습니다.

> 검사할 때는 Markdown 문단 텍스트가 바른AI API(api.bareun.ai)로 전송됩니다.
> 코드 블록, front matter, `$$` 수식, HTML 주석은 전송하지 않습니다.
