# 스크린샷·동영상 촬영 목록

마켓플레이스와 README에 쓰는 이미지는 `docs/images/`에 둡니다. 모두 **실제 바른AI API 결과**로 찍습니다.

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
| `hero.gif` | 오류 많은 문서를 2초 보여 줌 → `Cmd+K` → `A` → 고친 자리에 초록 점선 밑줄이 남음 + "N곳을 고쳤습니다 (분류별 개수) · 0.8초 · N어절 사용, N어절 남음" 알림 → "바뀐 곳 보기" 클릭 → 전/후 비교 화면 1초 | 단축키 한 번으로 전체 수정과 그 결과, 12초 이내 |
| `inline.png` | `Cmd+K` → `G`(검사만) 후, 커서를 '되요' 줄에 둠 | 분류별 배경색, 밑줄, 줄 끝의 흐린 `→ 돼요.` |
| `hover.png` | 검사 후 '되요' 위에 마우스 | 분류 이름과 한 줄 설명, 바뀌는 글자만 빨강→초록, 근거 규정 |
| `keyboard-slip.png` | 검사 후 `안녕gktpdy` 위에 마우스 | 한/영 전환 진단과 `하세요` 제안 |
| `dictionary.png` | 단어 우클릭 → 사용자 사전에 추가 → 명령 팔레트 → BKGA: 사용자 사전 보기 | 단어가 들어 있는 사용자 사전 패널 (선택) |

## GIF 변환

```bash
ffmpeg -i hero.mov -vf "fps=12,scale=1200:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer" -loop 0 docs/images/hero.gif
```

5MB를 넘으면 fps를 10으로 낮추거나 scale을 1000으로 줄입니다.
