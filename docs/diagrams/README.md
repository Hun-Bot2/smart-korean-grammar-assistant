# 다이어그램 원본

README의 그림(`docs/images/diagram-*.png`)을 만드는 HTML/SVG 원본입니다. 고친 뒤 아래 명령으로 다시 만드세요.

```bash
cd docs/diagrams
for f in sending split; do
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --hide-scrollbars \
    --force-device-scale-factor=2 --window-size=1200,$( [ $f = split ] && echo 640 || echo 600 ) \
    --screenshot=../images/diagram-$f.png "file://$PWD/$f.html"
done
```

색: 흰 바탕(`#ffffff`)에 검정 글자(`#1f2328`), 보조 글자 회색(`#57606a`), 상자 연회색(`#f6f8fa`)으로 짜고, **강조색은 파랑(`#0969da`) 하나만** 씁니다. 파랑은 "네트워크를 지나가는 것"에만 씁니다.

근거:
- 글자 대비: 본문 16:1, 보조 글자 6.4:1, 파랑 5.2:1로 WCAG 2.x AA(4.5:1)를 넘습니다.
- 채도 높은 색은 넓은 면적에 쓰면 눈이 피로하고 읽기 어렵습니다. 큰 면은 무채색, 작은 표시(화살표·버튼)에만 진한 색을 씁니다(Ware, *Information Visualization*, 2012).
- 색은 한 가지 뜻에만 씁니다. 나머지 구분은 테두리 굵기·점선·검정 채움으로 합니다. 그래서 흑백으로 인쇄하거나 색각 이상이 있어도 뜻이 남습니다(Tufte의 "가장 작은 유효 차이").
