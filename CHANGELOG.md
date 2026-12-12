# Changelog | 변경 사항

All notable changes to BKGA (Bareun Korean Grammar Assistant) will be documented in this file.

바른AI 한국어 맞춤법 검사기(BKGA)의 모든 주요 변경 사항이 이 파일에 기록됩니다.

## [1.1.1] - 2026-12-12

### Docs | 문서
- README를 짧게 정리하고, 동작 순서를 보여 주는 그림 한 장으로 바꿨습니다. 마켓플레이스에서 열리지 않던 문서 안 링크와 영어 소개를 뺐습니다.
- 마켓플레이스 설명 문구를 바꾸고 영어 문장을 뺐습니다. 설정 화면 제목을 "바른AI 한국어 맞춤법 검사기 (BKGA)"로 맞췄습니다.

## [1.1.0] - 2026-12-12

**요약:** 한 번 보낸 문단은 다시 보내지 않습니다. 단축키 한 번(`Cmd/Ctrl+K` → `A`)으로 문서 전체를 검사하고 바로 고칩니다. 되돌리기 한 번이면 원래대로 돌아갑니다. 입력하는 동안에는 아무것도 보내지 않고, 명령을 실행할 때만 바른AI로 보냅니다. 한/영 전환 실수를 고치고, API 키는 OS 보안 저장소로 옮겼습니다.

### Security | 보안
- TLS 인증서 검증을 다시 켰습니다. v1.0.x는 `rejectUnauthorized: false`로 API 키와 문서를 중간자 공격에 노출하고 있었습니다 (1.0.0 변경 기록과 달리 실제로는 제거되지 않았음).
- API 키를 `settings.json`에서 VS Code SecretStorage로 옮겼습니다. 기존 키는 처음 실행할 때 자동으로 옮긴 뒤 설정에서 지웁니다.
- `bkga.bareun.endpoint`와 `bkga.customDictionary.endpoint`를 사용자 설정 전용(`application` scope)으로 바꾸고 https만 허용합니다. 악성 저장소의 `.vscode/settings.json`이 API 키를 다른 서버로 보내게 만들 수 있던 문제를 막았습니다.
- 리디렉션을 따라가지 않아 `api-key` 헤더가 다른 호스트로 전달되지 않습니다.
- 호버의 trusted Markdown을 BKGA 명령만 실행할 수 있도록 제한하고, 문서·서버에서 온 텍스트를 모두 이스케이프합니다.
- 사용자 사전 웹뷰에 CSP를 넣고 HTML을 이스케이프합니다.
- 로그에 문서 내용과 응답 본문을 남기지 않습니다.
- Workspace Trust를 지원합니다. 제한 모드에서는 워크스페이스의 사용자 사전 설정을 무시합니다.

### Fixed | 수정
- 설정에 새 API 키를 넣어도 보안 저장소에 남아 있던 이전 키가 계속 쓰이던 문제를 고쳤습니다. 이제 새로 입력한 키가 이전 키를 대체하고, 실행 중에 입력해도 바로 옮겨집니다.
- 이모지 등이 있는 문서에서 밑줄과 수정 위치가 어긋나던 문제(UTF-32/UTF-16 오프셋 불일치). 선택 영역 수정이 엉뚱한 텍스트를 바꿀 수 있었습니다.
- 사용자 사전이 검사에 적용되지 않던 문제: 이제 `custom_dict_names`를 함께 보냅니다.
- 실제 바른AI 카테고리(`GRAMMER`, `WORD`, `TYPO`, `SPACING`, `STANDARD`, `FOREIGN_WORD`, `CONFUSABLE_WORDS`, `SENTENCE`, `CONFIRM`)에 맞게 분류를 고쳤습니다. 오탈자가 호버에서 "기타"로 보이던 문제도 함께 해결했습니다.
- 워크스페이스 밖에서 연 Markdown 파일과 제목 없는 문서가 검사되지 않던 문제.
- git diff 등 가상 문서까지 API로 보내던 문제.
- 글자색을 바꾸는 장식과 기본 밑줄이 겹쳐 두 번 표시되던 문제.

### Changed | 변경

- **이름과 아이콘을 바른AI로**: 표시 이름을 "바른AI 한국어 맞춤법 검사기 (BKGA)"로, 안내 문구의 '바른'을 '바른AI'로 바꿨습니다. 부산대 맞춤법 검사기의 새 이름 '바른한글'과 헷갈리지 않도록 README 맨 위에 구분을 적었습니다. 아이콘은 128px에서도 읽히도록 바른AI 마크와 이름만 크게 넣었습니다. 확장 ID는 그대로라 기존 사용자도 업데이트를 받습니다.

- **보고 있는 곳부터**: 화면에 보이는 문단과 그 가까운 곳부터 보내, 긴 글도 보고 있는 부분의 밑줄이 먼저 생깁니다. 보낼 글이 2,000자 이상이면 알림에 진행률(`3/12 · 찾은 곳 8`)과 **취소**가 나오고, 취소해도 받은 결과는 표시·저장되어 다시 실행하면 남은 부분만 보냅니다.
- **같은 오류 한 번에**: 빠른 수정(`Cmd+.`)에 "같은 오류 N곳 모두 수정"이 생겼습니다.

- **긴 문서도 빨리**: 문서를 8000자 요청 하나로 보내던 것을, 긴 문단은 문장 사이에서 120자 안팎으로 자르고 최대 8개 요청에 고르게 나눠 한꺼번에 보냅니다(요청당 120~400자). 바른AI는 틀린 곳이 많을수록 오래 걸려(오류가 많은 784자 요청 17초) 긴 문서는 15초 제한에 걸려 통째로 실패했습니다. 답이 오는 대로 밑줄을 그리고, 결과는 문장 단위로 기억합니다. 이제 늦은 요청은 반으로 나눠 다시 보내고, 끝내 답이 없는 문단만 빼고 나머지 결과를 보여 줍니다. 받은 결과는 바로 저장해 다시 실행하면 남은 문단만 보냅니다. 바른AI가 요청이 많다고 답하면(429) 하나씩 보내도록 물러납니다. 진행 상황은 상태 표시줄에 `3/7`로 표시됩니다.

- **틀린 이유를 바로 읽을 수 있게**: 분류마다 한 줄 설명을 붙였습니다(예: 띄어쓰기 — 띄어 쓰거나 붙여 써야 해요). 호버 머리말과 문제 패널(바른AI 설명이 없을 때)에 나오고, 커서 줄 힌트에 수정안과 함께 분류 이름이 붙습니다(`→ 돼요 · 맞춤법(어법)`).
- **고친 곳이 남아 보입니다**: 전체 고치기 뒤 초록 강조가 사라져도 고친 자리에 점선 밑줄과 스크롤바 표시가 남고, 올려 보면 원래 글·분류·이유가 나옵니다. 다음 검사·고치기나 되돌리기 때 지워집니다.
- **같은 글을 다시 보내지 않음:** 전체 고치기가 고친 문단을 "검사 완료"로 기억해, 고친 직후 다시 검사해도 전송하지 않습니다. 검사 결과는 문단 해시(SHA-256)를 열쇠로 이 컴퓨터에 보관되어 VS Code를 다시 켜도 바뀐 문단만 보냅니다(`bkga.rememberResults`, `BKGA: 저장된 검사 결과 지우기`). API 키나 서버 주소가 바뀌어도 이미 검사한 문단은 다시 보내지 않습니다(사용자 사전 내용이 바뀔 때만 새로 검사).
- **고친 결과를 눈으로 보여 줌:** 전체 고치기 직후 고친 자리가 초록색으로 빛났다가 사라지고(스크롤바에도 표시), 분류별 개수와 걸린 시간(`✓ 12곳을 고쳤습니다 (맞춤법 5 · 띄어쓰기 6) — 0.8초`)을 한 줄로 알려 줍니다. "바뀐 곳 보기"를 누르면 고치기 전과 후를 나란히 비교합니다. 상태 표시줄 툴팁은 분류별 개수를 색 막대로 보여 줍니다.
- 어두운 테마에서 잘 보이도록 분류 배경색과 호버 강조를 진하게 하고, 커서 줄의 수정안을 초록색(`bkga.inlineSuggestion`)으로 바꿨습니다. 진행 표시는 알림 대신 상태 표시줄에만 나옵니다.
- **전체 고치기 하나로 단순화:** `Cmd/Ctrl+K` → `A`(또는 상태 표시줄 BKGA 클릭, 우클릭 → 전체 고치기)가 문서를 검사하고 찾은 문제를 한 번에 고칩니다. 하나의 편집이라 "되돌리기" 알림이나 `Cmd/Ctrl+Z` 한 번으로 되돌아갑니다. 고치기 전에 보고 싶으면 `Cmd/Ctrl+K` → `G`(검사만 하기), 골라서 고치려면 명령 팔레트의 *목록으로 검토 후 고치기*를 씁니다. 단축키는 `Cmd/Ctrl+K` → `A`(전체 고치기)와 `Cmd/Ctrl+K` → `G`(검사만) 두 개로 줄였습니다. 1.0의 `Cmd/Ctrl+K G E/A/F/D`는 없앴고, 나머지 명령은 명령 팔레트에 있습니다.
- **명령을 실행할 때만 전송:** 파일을 열거나 입력하는 동안에는 바른AI로 아무것도 보내지 않습니다(1.0은 입력할 때마다 문서 전체를 보냈습니다). 검사한 뒤 글을 고치면 밑줄만 글을 따라 움직이고, 다음 실행 때 바뀐 문단만 보냅니다.
- **한/영 전환 실수 검사:** `안녕gktpdy`처럼 영문 자판으로 친 한국어를 두벌식 배열로 풀어 `안녕하세요`로 고칩니다. BKGA에 들어 있는 검사라 바른AI로 보내지 않습니다. 영어 단어·식별자·경로·URL은 건드리지 않습니다.
- 검사 후 커서가 있는 줄의 문제 옆에 수정안을 흐린 글씨로 보여 줍니다(`bkga.inlineSuggestions`). 무시하기와 사용자 사전 추가는 우클릭 메뉴와 빠른 수정에서 커서 위치 단어로 바로 됩니다.
- 호버의 바뀐 글자 강조를 글자 단위 비교(LCS)로 바꿔, 띄어쓰기 몇 칸과 바뀐 글자 하나만 색칠합니다.
- 문제가 있는 부분에 분류별 옅은 배경색을 칠합니다(맞춤법 주황, 띄어쓰기 하늘, 어휘 분홍, 기타 회색). `bkga.highlightCategories`로 끌 수 있습니다.
- 호버가 바뀌는 글자만 빨강/초록으로 강조하고(`되요.` → `돼요.`에서 되/돼), 분류 색 점을 함께 보여 줍니다. 진단 메시지와 겹치던 설명 문단은 뺐습니다.
- 패키지에서 스크린샷과 개발용 파일을 빼서 크기를 503KB에서 81KB로 줄였습니다.
- 코드 블록, front matter, `$$` 수식, HTML 주석은 전송하지 않습니다.
- 호버에 바른AI의 교정 이유와 근거 규정, 여러 수정 후보, 수정/무시/사전 추가 버튼을 표시합니다. 밑줄이 없는 단어에는 호버를 띄우지 않습니다.
- 빠른 수정 제목을 `'되요' → '돼요'(으)로 수정`처럼 바꾸고, "무시하기", "사용자 사전에 추가…", "문서 전체 한 번에 고치기", "목록으로 검토 후 고치기"를 추가했습니다.
- 기본 심각도: 맞춤법·오탈자는 경고, 나머지는 정보 (`bkga.severity`).
- 상태 표시줄은 현재 문서 기준으로 표시하고, 클릭하면 전체 고치기를 실행합니다. 검사 후에는 분류별 개수를 툴팁에 보여 줍니다.
- 개요 눈금자에 색각 이상에도 구분되는 분류별 색을 표시합니다.
- 시작 안내(Walkthrough)와 `BKGA: 시작 안내 열기`, `BKGA: API 키 설정/삭제` 명령, `bkga.ignoreWords`, `bkga.maxDocumentLength` 설정을 추가했습니다.
- "분석을 시작합니다" 같은 방해형 알림을 상태 표시줄 메시지로 바꿨습니다.

### Docs | 문서
- README, 마켓플레이스 소개, 라이선스(GitHub 인식용 표준 MIT 형식)를 새로 정리했습니다.
- 표시 이름을 "바른AI 한국어 맞춤법 검사기 (BKGA)"로 바꾸고 검색 키워드를 보강했습니다.
- 존재하지 않는 "통계적 교정" 항목을 설명에서 뺐습니다.

### Removed | 제거
- API 키가 없을 때의 로컬 휴리스틱(이중 공백, 행 끝 공백 경고). Markdown에서 행 끝 공백 두 칸은 줄바꿈 문법이라 오탐이었습니다.

### Requirements | 요구 사항
- VS Code 1.85 이상.

## [1.0.0] - 2025-11-03

### Added | 추가됨
- **User Story 1: Inline Grammar Checks | 인라인 문법 검사**
  - Real-time Korean grammar/spelling/spacing diagnostics for Markdown files
  - 마크다운 파일에 대한 실시간 한국어 문법/맞춤법/띄어쓰기 진단
  
  - Bareun NLP cloud API integration (api.bareun.ai)
  - Bareun NLP 클라우드 API 통합 (api.bareun.ai)
  
  - Markdown-aware filtering (excludes code blocks and inline code)
  - 마크다운 인식 필터링 (코드 블록 및 인라인 코드 제외)
  
  - Debounced analysis (350ms) to prevent performance issues during typing
  - 타이핑 중 성능 문제 방지를 위한 디바운스 분석 (350ms)
  
  - Local heuristics fallback mode for offline usage
  - 오프라인 사용을 위한 로컬 휴리스틱 폴백 모드

- **User Story 2: Hover & Status Bar | 호버 및 상태 표시줄**
  - Hover provider showing detailed issue explanations with original text and suggestions
  - 원문 및 제안과 함께 상세한 문제 설명을 표시하는 호버 제공자
  
  - Status bar indicator displaying analysis state (idle/analyzing/success/error)
  - 분석 상태를 표시하는 상태 표시줄 표시기 (대기/분석 중/성공/오류)
  
  - Real-time issue count in status bar
  - 상태 표시줄의 실시간 문제 개수
  
  - Quick gccess to Problems panel via status bar click
  - 상태 표시줄 클릭으로 문제 패널에 빠르게 접근

- **Keyboard Shortcuts | 키보드 단축키**
  - `Cmd+Shift+K Cmd+Shift+E` (Mac) / `Ctrl+Shift+K Ctrl+Shift+E` (Win/Linux): Toggle enable/disable | 활성화/비활성화 전환
  - `Cmd+Shift+K Cmd+Shift+A` (Mac) / `Ctrl+Shift+K Ctrl+Shift+A` (Win/Linux): Analyze current document | 현재 문서 분석
  - `Cmd+Shift+K Cmd+Shift+F` (Mac) / `Ctrl+Shift+K Ctrl+Shift+F` (Win/Linux): Quick fix | 빠른 수정

- **Commands | 명령어**
  - `Korean Grammar: 설정 열기` - Open SKGA settings | SKGA 설정 열기
  - `Korean Grammar: 활성화/비활성화` - Toggle extension on/off | 확장 프로그램 켜기/끄기
  - `Korean Grammar: 현재 문서 분석` - Manually trigger analysis | 수동으로 분석 실행
  - `Korean Grammar: 문제 패널 보기` - Open Problems panel | 문제 패널 열기

### Configuration | 설정
- `skga.bareun.endpoint` - Bareun NLP endpoint URL | Bareun NLP 엔드포인트 URL
- `skga.bareun.apiKey` - API key for Bareun cloud service | Bareun 클라우드 서비스용 API 키
- `skga.enabled` - Enable/disable diagnostics (default: true) | 진단 활성화/비활성화 (기본값: true)

### Fixed | 수정됨
- SSL certificate verification issues with Bareun API
- Bareun API의 SSL 인증서 검증 문제

- Response parsing for camelCase field names (revisedBlocks)
- camelCase 필드 이름에 대한 응답 파싱 (revisedBlocks)

- Diagnostic position calculation using UTF-32 offsets
- UTF-32 오프셋을 사용한 진단 위치 계산

- Category-based severity mapping (TYPO → error, others → warning)
- 카테고리 기반 심각도 매핑 (TYPO → 오류, 기타 → 경고)

### Removed | 제거됨
- Debug console.log statements for production readiness
- 프로덕션 준비를 위한 디버그 console.log 문

- Development SSL certificate bypass (rejectUnauthorized: false)
- 개발용 SSL 인증서 우회 (rejectUnauthorized: false)
