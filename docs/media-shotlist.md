# 스크린샷·동영상 촬영 목록

마켓플레이스와 README에 쓰는 이미지는 `docs/images/`에 둡니다. 모두 **실제 바른 API 결과**로 찍습니다.

## 촬영 환경

- 데모 문서: `docs/demo/sample.md` (이모지, 코드 블록, 인라인 코드 포함, 흔한 오류 포함)
- 테마: Dark Modern / Light Modern 각 1벌 (기본은 Dark)
- 글꼴 크기 16, 창 크기 1600×1000, 사이드바·미니맵 숨김, 줌 100%
- 확장 기능은 BKGA만 켠 깨끗한 프로필 (`code --profile BKGA-demo`)
- 개인 정보(경로, 계정명, 다른 탭)가 화면에 없을 것

## 이미지 (PNG, 가로 1600 이하)

README(= 마켓플레이스 페이지)가 쓰는 것만 찍습니다.

| 파일 | 장면 | 보여 줄 것 |
|---|---|---|
| `hero.gif` | 오류 많은 문서를 2초 보여 줌 → `Cmd+K` → `G` → `Shift+F` → 밑줄이 한꺼번에 사라지고 "N개를 고쳤습니다 · 되돌리기" 알림 → 1초 멈춤 | 단축키 한 번으로 전체 수정, 10초 이내 |
| `inline.png` | 커서가 1번 항목 둘째 줄에 있을 때 | 분류별 배경색, 밑줄, 줄 끝의 흐린 `→ 돼요.` |
| `keyboard-slip.png` | `안녕gktpdy` 줄에서 `Cmd+K` → `G` → `N` | 한/영 전환 설명 창과 `하세요` 제안 |
| `hover.png` | '되요' 위 호버 | 분류 색 점, 바뀌는 글자만 빨강→초록, 근거 규정, 수정/무시 |
| `review.png` | `Cmd+K` → `G` → `R` | 미리보기 목록, 체크 상태, 행 번호와 분류 |
| `overview.png` | 편집기 전체 | 배경색, 스크롤바 색 표시, 상태 표시줄 `BKGA n`, 코드 블록에는 밑줄 없음 |
| `dictionary.png` | `Cmd+K` → `G` → `D` | 단어가 들어 있는 사용자 사전 패널 |

## GIF 변환

```bash
ffmpeg -i hero.mov -vf "fps=12,scale=1200:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer" -loop 0 docs/images/hero.gif
```

5MB를 넘으면 fps를 10으로 낮추거나 scale을 1000으로 줄입니다.
