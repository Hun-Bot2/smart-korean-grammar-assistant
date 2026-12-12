# 스크린샷·동영상 촬영 목록

마켓플레이스와 README에 쓰는 이미지는 `docs/images/`에 둡니다. 모두 **실제 바른 API 결과**로 찍습니다.

## 촬영 환경

- 데모 문서: `docs/demo/sample.md` (이모지, 코드 블록, 인라인 코드 포함, 흔한 오류 포함)
- 테마: Dark Modern / Light Modern 각 1벌 (기본은 Dark)
- 글꼴 크기 16, 창 크기 1600×1000, 사이드바·미니맵 숨김, 줌 100%
- 확장 기능은 BKGA만 켠 깨끗한 프로필 (`code --profile BKGA-demo`)
- 개인 정보(경로, 계정명, 다른 탭)가 화면에 없을 것

## 이미지 (PNG, 가로 1600 이하)

| 파일 | 장면 | 보여 줄 것 |
|---|---|---|
| `hero.gif` | 문서 열기 → 커서를 줄로 옮겨 흐린 수정안 보기 → `Cmd+K` → `G` → `.` 세 번(고치며 다음으로) → `Cmd+K` → `G` → `Shift+F` → 적용 | 마우스 없이 끝나는 핵심 흐름, 15초 이내 |
| `hover.png` | '되요' 위 호버 (또는 `Cmd+K` → `G` → `N`으로 이동) | 분류 색 점과 라벨, 바뀌는 글자만 빨강→초록, 근거 규정, 수정/무시 |
| `quickfix.png` | `Cmd+.` 메뉴 | `'되요' → '돼요'(으)로 수정`, 무시하기, 사용자 사전에 추가 |
| `inline.png` | 커서가 '되요' 줄에 있을 때 | 배경색, 밑줄, 줄 끝의 흐린 `→ 돼요.` |
| `keyboard-slip.png` | `안녕gktpdy` 줄 | 한/영 전환 진단과 `하세요` 제안 |
| `review.png` | `Cmd+K` → `G` → `Shift+F` | 미리보기 목록, 체크 상태, 행 번호와 분류 |
| `overview.png` | 편집기 전체 | 개요 눈금자 색, 상태 표시줄 `BKGA n`, 코드 블록에는 밑줄 없음 |
| `statusbar.png` | 상태 표시줄 툴팁 | 분류별 개수 |
| `dictionary.png` | 사용자 사전 패널 | 단어가 들어 있는 카드 |
| `walkthrough.png` | 시작 안내 | 4단계 |
| `apikey.png` | API 키 입력 | 마스킹된 입력창 (실제 키가 보이지 않게) |

## GIF 변환

```bash
ffmpeg -i hero.mov -vf "fps=12,scale=1200:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer" -loop 0 docs/images/hero.gif
```

5MB를 넘으면 fps를 10으로 낮추거나 scale을 1000으로 줄입니다.
