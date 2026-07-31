#!/usr/bin/env bash
# inflation-clicker の PWA / favicon アイコンを原画から書き出す。
#
#   入力: inflation-clicker/assets/app_icon.jpg      (生成元。配信はしない)
#   出力: public/inflation-clicker/icon-*.png, favicon.png, apple-touch-icon.png
#
# 原画を差し替えたときだけ手で実行する（ビルドからは呼ばれない）。
#
# 原画は「白い余白に浮かぶ黒い角丸スクエア」として生成されている。アイコンとしては
# 白フチが出てしまうので、外周の白を塗り潰して全面黒にしてから書き出す。
#
# Usage: scripts/build-clicker-icons.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC="$ROOT/inflation-clicker/assets/app_icon.jpg"
OUT_DIR="$ROOT/public/inflation-clicker"

# 原画内の黒角丸スクエアの位置。ここが「余白を含まないアイコン」の範囲になる。
CROP=768x768+128+128
# アイコンの地色（manifest の background_color と揃える）
BG='#0a0a0b'
# パレット化の色数。平坦なベクター調の絵なので 64 色で原画と見分けが付かず、
# 24bit PNG のまま置くと 512px 1 枚で 160KB 超＝ PWA のプリキャッシュを無駄に太らせる。
PALETTE=64

command -v convert >/dev/null || { echo "ImageMagick が必要です" >&2; exit 1; }
if command -v pngquant >/dev/null; then
  HAVE_PNGQUANT=1
else
  HAVE_PNGQUANT=0
  echo "警告: pngquant が無いのでパレット化を省略します (出力は正しいがサイズが数倍になります)" >&2
fi

# 書き出した PNG をその場でパレット化する
squeeze() {
  [ "$HAVE_PNGQUANT" = 1 ] || return 0
  pngquant "$PALETTE" --speed 1 --strip --force --output "$1" "$1"
  command -v optipng >/dev/null && optipng -quiet -o2 "$1"
  return 0
}

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

# 外周の白を黒へ。四隅から flood fill した領域だけをマスクにするので、
# 絵の中にある白（上向き矢印）は塗られない。閾値で取りこぼすアンチエイリアスの
# 縁を Dilate で数 px 広げ、角丸の輪郭にグレーの線が残らないようにする。
convert "$SRC" -colorspace Gray -threshold 50% \
  -fill black -draw 'color 0,0 floodfill' \
  -fill white +opaque black -morphology Dilate Disk:2 \
  -negate "$work/outside.png"
convert "$SRC" \( +clone -fill "$BG" -colorize 100 \) "$work/outside.png" \
  -compose Over -composite "$work/full.png"

# maskable 用：原画の枠のまま＝周囲に余白があるので、丸く切られても絵が欠けない
for s in 192 512; do
  convert "$work/full.png" -filter Lanczos -resize "${s}x${s}" -strip "$OUT_DIR/icon-maskable-$s.png"
  squeeze "$OUT_DIR/icon-maskable-$s.png"
done

# any 用 / favicon / apple-touch：余白を落として絵を大きく見せる
convert "$work/full.png" -crop "$CROP" +repage "$work/tight.png"
for s in 96 144 192 512; do
  convert "$work/tight.png" -filter Lanczos -resize "${s}x${s}" -strip "$OUT_DIR/icon-$s.png"
  squeeze "$OUT_DIR/icon-$s.png"
done
convert "$work/tight.png" -filter Lanczos -resize 180x180 -strip "$OUT_DIR/apple-touch-icon.png"
squeeze "$OUT_DIR/apple-touch-icon.png"
convert "$work/tight.png" -filter Lanczos -resize 32x32 -strip "$OUT_DIR/favicon.png"
squeeze "$OUT_DIR/favicon.png"

ls -1 "$OUT_DIR"/icon-*.png "$OUT_DIR"/favicon.png "$OUT_DIR"/apple-touch-icon.png \
  | while read -r f; do printf '%-46s %s\n' "${f#"$ROOT/"}" "$(identify -format '%wx%h' "$f")"; done
