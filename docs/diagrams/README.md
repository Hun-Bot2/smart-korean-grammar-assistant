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

색: 파랑 `#338ced` 바른/네트워크, 주황 `#e76624` BKGA/내 컴퓨터, 청록 `#00a888` 기억한 결과, 회색 제외. 어두운 배경(`#0d1117`)에서 색각 이상 구분을 검증했습니다.
