# 아이콘

- `../../media/icon.png`: 확장 아이콘(256px). `icon.html`을 Chrome에서 256×256으로 찍어 만듭니다.
  ```bash
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --hide-scrollbars \
    --default-background-color=00000000 --window-size=256,256 \
    --screenshot=../../media/icon.png "file://$PWD/icon.html"
  ```
- `bareun-mark.png`: 바른AI 마크. 기존 아이콘 원본(v1)에서 잘라낸 것으로, 새로 그리지 않았습니다.
- `BKGA-Small-v1.png`: 1.0 아이콘.
