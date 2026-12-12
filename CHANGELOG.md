# Changelog | 변경 사항

All notable changes to BKGA (Bareun Korean Grammar Assistant) will be documented in this file.

바른 한국어 맞춤법 검사기(BKGA)의 모든 주요 변경 사항이 이 파일에 기록됩니다.

## [1.1.0] - 2026-12-12

**요약:** 단축키 하나로 문서 전체(`Cmd/Ctrl+K` → `G` → `Shift+F`)나 지금 줄(`L`)을 바로 고치고, 되돌리기 한 번으로 원래대로 돌립니다. 수정안은 줄 옆에 바로 보입니다. 한/영 전환 실수를 잡고, 분류별 색으로 문제 종류를 한눈에 구분합니다. API 키는 OS 보안 저장소로 옮겼고, 바른이 제공하는 이유와 근거 규정을 함께 보여 줍니다.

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
- 실제 바른 카테고리(`GRAMMER`, `WORD`, `TYPO`, `SPACING`, `STANDARD`, `FOREIGN_WORD`, `CONFUSABLE_WORDS`, `SENTENCE`, `CONFIRM`)에 맞게 분류를 고쳤습니다. 오탈자가 호버에서 "기타"로 보이던 문제도 함께 해결했습니다.
- 여러 문서를 편집하면 디바운스 타이머가 서로를 취소하던 문제.
- 워크스페이스 밖에서 연 Markdown 파일과 제목 없는 문서가 검사되지 않던 문제.
- git diff 등 가상 문서까지 API로 보내던 문제.
- 글자색을 바꾸는 장식과 기본 밑줄이 겹쳐 두 번 표시되던 문제.

### Changed | 변경
- **한 번에 고치기:** `Cmd/Ctrl+K` → `G` → `Shift+F`는 목록 없이 문서 전체를 바로 고치고, `L`은 지금 줄(또는 선택한 줄들)을 고칩니다. 고친 뒤 "되돌리기" 알림이 뜨며 `Cmd/Ctrl+Z` 한 번으로도 되돌아갑니다. 목록으로 검토하는 기능은 `R`로 옮겼고(선택 시 선택 영역), 이전의 `F`는 `R`·`L`로 대체했습니다. 빠른 수정 메뉴에도 *이 줄 전부 고치기*, *문서 전체 한 번에 고치기*를 추가했습니다.
- **키보드만으로 고치기:** 커서가 있는 줄의 문제 옆에 수정안을 흐린 글씨로 보여 줍니다(`bkga.inlineSuggestions`). 새 단축키(`Cmd/Ctrl+K` → `G` → 키): `.` 커서 위치 고치고 다음으로, `N`/`P` 다음/이전 문제(설명 창 자동 표시), `I` 무시, `W` 사용자 사전에 추가(커서 단어 또는 선택). 우클릭 메뉴의 사전 추가도 선택 없이 커서 단어로 동작합니다.
- **한/영 전환 실수 검사:** `안녕gktpdy`처럼 영문 자판으로 친 한국어를 두벌식 기준으로 풀어 `하세요`를 제안합니다. 로컬에서만 검사하므로 전송되지 않고 API 키 없이도 동작합니다. 영어 단어·식별자·URL은 건드리지 않습니다.
- 호버의 바뀐 글자 강조를 글자 단위 비교(LCS)로 바꿔, 띄어쓰기 몇 칸과 바뀐 글자 하나만 색칠합니다.
- 문제가 있는 부분에 분류별 옅은 배경색을 칠합니다(맞춤법 주황, 띄어쓰기 하늘, 어휘 분홍, 기타 회색). `bkga.highlightCategories`로 끌 수 있습니다.
- 호버가 바뀌는 글자만 빨강/초록으로 강조하고(`되요.` → `돼요.`에서 되/돼), 분류 색 점을 함께 보여 줍니다. 진단 메시지와 겹치던 설명 문단은 뺐습니다.
- 패키지에서 스크린샷과 개발용 파일을 빼서 크기를 503KB에서 81KB로 줄였습니다.
- 타이핑할 때마다 문서 전체를 보내지 않고, 바뀐 문단만 보내며 나머지는 캐시를 씁니다. 이전 요청은 취소됩니다.
- 코드 블록, front matter, `$$` 수식, HTML 주석은 전송하지 않습니다.
- 호버에 바른의 교정 이유와 근거 규정, 여러 수정 후보, 수정/무시/사전 추가 버튼을 표시합니다. 밑줄이 없는 단어에는 호버를 띄우지 않습니다.
- 빠른 수정 제목을 `'되요' → '돼요'(으)로 수정`처럼 바꾸고, "무시하기", "사용자 사전에 추가…", "모든 제안 검토"를 추가했습니다.
- 선택 영역/문서 일괄 수정은 목록으로 먼저 보여 주고 선택한 것만 적용합니다.
- 기본 심각도: 맞춤법·오탈자는 경고, 나머지는 정보 (`bkga.severity`).
- 상태 표시줄은 현재 문서 기준으로 표시하고 분류별 개수를 툴팁에 보여 줍니다.
- 개요 눈금자에 색각 이상에도 구분되는 분류별 색을 표시합니다.
- 시작 안내(Walkthrough)와 `BKGA: 시작 안내 열기`, `BKGA: API 키 설정/삭제` 명령, `bkga.ignoreWords`, `bkga.maxDocumentLength` 설정을 추가했습니다.
- "분석을 시작합니다" 같은 방해형 알림을 상태 표시줄 메시지로 바꿨습니다.

### Docs | 문서
- README, 마켓플레이스 소개, 라이선스(GitHub 인식용 표준 MIT 형식)를 새로 정리했습니다.
- 표시 이름을 "바른 한국어 맞춤법 검사기 (BKGA)"로 바꾸고 검색 키워드를 보강했습니다.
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
  
  - Quick access to Problems panel via status bar click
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
