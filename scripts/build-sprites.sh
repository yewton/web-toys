#!/usr/bin/env bash
# inflation-clicker のスプライト（敵・アイテム）を配信用 WebP に変換する。
#
#   入力: inflation-clicker/assets/<set>/*.jpg   (生成元の原画。配信はしない)
#   出力: public/inflation-clicker/images/<set>/*.webp
#
# 原画を差し替えたときだけ手で実行する。ビルド (npm run build) からは呼ばれない
# ＝ ImageMagick / cwebp は CI の依存ではない。
#
# Usage: scripts/build-sprites.sh [enemies|items]   (省略時は両方)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# セットごとの設定: 出力の一辺 / WebP 品質 / 大きさ正規化 / 端フェード
#
# NORMALIZE は「絵の実体がフレームの何 % を占めるようにするか」。0 で無効。
#   敵    : 1 体ずつ単独で出るので、原画の構図をそのまま活かす（無効）。
#   アイテム: 常に画面の同じ位置に同じ枠で出るため、原画ごとの大小差がそのまま
#            「絵によって小さい」というムラに見える。ここで揃える。値を 70 と低めに
#            取ってあるのは、表示側 (.item-sprite) が四角い縁を円形マスクでぼかすため、
#            絵に食い込まずにぼかせる余白をフレーム内に確保する必要があるから。
#
# FEATHER は出力サイズに対する端フェードの幅 (%)。黒点を詰めても背景が一様でない
# 原画では、縁に数 % の残差が線となって見えるため馴染ませる。絵に食い込ませない幅にする。
#   敵    : 原画が端近くまで描かれているぶん広めに取れない → 4%（絵は端まで届いていない）
#   アイテム: 正規化で 7% の余白が確保されるので、その内側に収まる 1.5% で足りる。
set_config() {
  case "$1" in
    enemies) SIZE=640; QUALITY=78; NORMALIZE=0;  FEATHER_PCT=4.0; BLUR_PCT=2.2 ;;
    items)   SIZE=256; QUALITY=80; NORMALIZE=70; FEATHER_PCT=1.5; BLUR_PCT=1.0 ;;
    *) echo "未知のセット: $1 (enemies | items)" >&2; exit 1 ;;
  esac
}

# 黒レベルを詰める余白。四隅の実測値にこれを足した値を黒点にする。
BLACK_MARGIN=1.2
# 絵の実体を測るときの黒からの許容差。淡いグローまで拾わず、明るい本体だけを測る。
TRIM_FUZZ=6

for cmd in convert cwebp; do
  command -v "$cmd" >/dev/null || { echo "$cmd が必要です (apt install imagemagick webp)" >&2; exit 1; }
done

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

build_set() {
  local set_name="$1"
  set_config "$set_name"
  local src_dir="$ROOT/inflation-clicker/assets/$set_name"
  local out_dir="$ROOT/public/inflation-clicker/images/$set_name"
  mkdir -p "$out_dir"

  # 端フェード用マスク（中央が白・縁が黒）。出力サイズ基準なのでセットごとに一度作る。
  local inset blur mask="$work/feather-$set_name.png"
  inset="$(awk -v s="$SIZE" -v p="$FEATHER_PCT" 'BEGIN { printf "%d", s * p / 100 }')"
  blur="$(awk -v s="$SIZE" -v p="$BLUR_PCT" 'BEGIN { printf "%.1f", s * p / 100 }')"
  convert -size "${SIZE}x${SIZE}" xc:black -fill white \
    -draw "rectangle $inset,$inset $((SIZE - 1 - inset)),$((SIZE - 1 - inset))" \
    -blur "0x${blur}" "$mask"

  echo "[$set_name] size=$SIZE q=$QUALITY normalize=${NORMALIZE:-off}"
  local src name out black v spec bbox
  for src in "$src_dir"/*.jpg; do
    name="$(basename "$src" .jpg)"
    out="$out_dir/$name.webp"

    # 背景の黒レベルを四隅から測る。原画によっては背景が数 % 持ち上がっており、
    # そのまま screen 合成すると背景の四角が明るく浮くため、ここで純黒へ詰める。
    # 四隅は全カットで確実に「絵のない背景」なので、その最小値を背景値とみなす。
    local w h
    w="$(convert "$src" -format '%w' info:)"
    h="$(convert "$src" -format '%h' info:)"
    black=99
    for spec in "16x16+0+0" "16x16+$((w - 16))+0" "16x16+0+$((h - 16))" "16x16+$((w - 16))+$((h - 16))"; do
      v="$(convert "$src" -crop "$spec" +repage -colorspace Gray -resize 1x1! -format '%[fx:mean*100]' info:)"
      black="$(awk -v a="$black" -v b="$v" 'BEGIN { print (b < a) ? b : a }')"
    done
    black="$(awk -v b="$black" -v m="$BLACK_MARGIN" 'BEGIN { printf "%.2f", b + m }')"

    convert "$src" -level "${black}%,100%" "$work/leveled.png"

    if [ "$NORMALIZE" != 0 ]; then
      # 絵の実体の外接矩形を測り、その最大辺が出力の NORMALIZE% になるよう、
      # 実体の中心を軸にした正方形を切り出す。切り出しであって拡縮ではないので、
      # 外接矩形の外に伸びる淡いグローも一緒にスケールされて失われない。
      # -border 1 は絵が端に接していても trim が効くようにするため。その 1px ぶん
      # 報告されるオフセットがずれるので、原画座標へ戻すときに引く。
      bbox="$(convert "$work/leveled.png" -bordercolor black -border 1 -fuzz "${TRIM_FUZZ}%" -trim -format '%w %h %X %Y' info:)"
      # shellcheck disable=SC2086
      set -- $bbox
      local bw=$1 bh=$2 bx=$(($3 - 1)) by=$(($4 - 1)) side cx cy pad
      side="$(awk -v w="$bw" -v h="$bh" -v n="$NORMALIZE" 'BEGIN { m = (w > h) ? w : h; printf "%d", m * 100 / n }')"
      cx=$((bx + bw / 2))
      cy=$((by + bh / 2))
      # 切り出し窓が原画からはみ出しても黒で埋まるよう、いったん十分な余白を足してから切る。
      # -crop は -gravity の影響を受けるので、切り出し直前に NorthWest へ戻す。
      pad=$side
      convert "$work/leveled.png" -background black -gravity center \
        -extent "$((w + 2 * pad))x$((h + 2 * pad))" \
        -gravity NorthWest \
        -crop "${side}x${side}+$((pad + cx - side / 2))+$((pad + cy - side / 2))" +repage \
        "$work/normalized.png"
      mv "$work/normalized.png" "$work/leveled.png"
    fi

    # 縮小 → 端フェード → WebP。
    # -sharp_yuv は黒地に乗る高彩度の発光 (緑の炎・紫のオーラ) で 4:2:0 の色にじみを抑える。
    convert "$work/leveled.png" -filter Lanczos -resize "${SIZE}x${SIZE}" \
      "$mask" -compose Multiply -composite -strip png:- \
      | cwebp -quiet -q "$QUALITY" -m 6 -sharp_yuv -mt -o "$out" -- -

    printf '  %-12s black=%5s%%  %s KB\n' "$name" "$black" "$(( $(stat -c%s "$out") / 1024 ))"
  done
  echo "  → ${out_dir#"$ROOT/"}"
}

sets=("$@")
[ ${#sets[@]} -eq 0 ] && sets=(enemies items)
for s in "${sets[@]}"; do
  build_set "$s"
done
