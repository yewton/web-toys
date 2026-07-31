#!/usr/bin/env bash
# inflation-clicker の画像素材を配信用 WebP に変換する。
#
#   入力: inflation-clicker/assets/<set>/*.jpg   (生成元の原画。配信はしない)
#   出力: public/inflation-clicker/images/<set>/*.webp
#
# 原画を差し替えたときだけ手で実行する。ビルド (npm run build) からは呼ばれない
# ＝ ImageMagick / cwebp は CI の依存ではない。
#
# Usage: scripts/build-sprites.sh [enemies|items|title]   (省略時は全部)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# セットごとの設定: 出力の最長辺 / WebP 品質 / 黒点詰め / 大きさ正規化 / 端フェード
#
# LEVEL_BLACK は背景の黒を純黒へ詰めるかどうか。
#   敵・アイテム: 「黒地に発光する被写体」を切り抜かずに合成で背景を消すので、背景が
#                 数 % 浮いていると四角く見えてしまう。詰める。
#   title       : 全面に敷く背景で、暗部の煙のグラデーション自体が絵。詰めると潰れる。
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
#   title   : 全面に敷くので縁をぼかす意味がない（0 で無効）。
set_config() {
  case "$1" in
    enemies) SIZE=640;  QUALITY=78; LEVEL_BLACK=1; NORMALIZE=0;  FEATHER_PCT=4.0; BLUR_PCT=2.2 ;;
    items)   SIZE=256;  QUALITY=80; LEVEL_BLACK=1; NORMALIZE=70; FEATHER_PCT=1.5; BLUR_PCT=1.0 ;;
    # 原画の解像度のまま。滑らかな暗部のグラデーションはバンディングが出やすいので
    # 品質を上げてあるが、絵柄が平坦なので出力は 20KB 程度に収まる。
    title)   SIZE=1376; QUALITY=86; LEVEL_BLACK=0; NORMALIZE=0;  FEATHER_PCT=0;   BLUR_PCT=0 ;;
    *) echo "未知のセット: $1 (enemies | items | title)" >&2; exit 1 ;;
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
  local inset blur mask=""
  if [ "$FEATHER_PCT" != 0 ]; then
    mask="$work/feather-$set_name.png"
    inset="$(awk -v s="$SIZE" -v p="$FEATHER_PCT" 'BEGIN { printf "%d", s * p / 100 }')"
    blur="$(awk -v s="$SIZE" -v p="$BLUR_PCT" 'BEGIN { printf "%.1f", s * p / 100 }')"
    convert -size "${SIZE}x${SIZE}" xc:black -fill white \
      -draw "rectangle $inset,$inset $((SIZE - 1 - inset)),$((SIZE - 1 - inset))" \
      -blur "0x${blur}" "$mask"
  fi

  echo "[$set_name] size=$SIZE q=$QUALITY level=$LEVEL_BLACK normalize=$NORMALIZE"
  local src name out black v spec bbox
  for src in "$src_dir"/*.jpg; do
    name="$(basename "$src" .jpg)"
    out="$out_dir/$name.webp"

    local w h
    w="$(convert "$src" -format '%w' info:)"
    h="$(convert "$src" -format '%h' info:)"

    if [ "$LEVEL_BLACK" = 1 ]; then
      # 背景の黒レベルを四隅から測る。原画によっては背景が数 % 持ち上がっており、
      # そのまま screen 合成すると背景の四角が明るく浮くため、ここで純黒へ詰める。
      # 四隅は全カットで確実に「絵のない背景」なので、その最小値を背景値とみなす。
      black=99
      for spec in "16x16+0+0" "16x16+$((w - 16))+0" "16x16+0+$((h - 16))" "16x16+$((w - 16))+$((h - 16))"; do
        v="$(convert "$src" -crop "$spec" +repage -colorspace Gray -resize 1x1! -format '%[fx:mean*100]' info:)"
        black="$(awk -v a="$black" -v b="$v" 'BEGIN { print (b < a) ? b : a }')"
      done
      black="$(awk -v b="$black" -v m="$BLACK_MARGIN" 'BEGIN { printf "%.2f", b + m }')"
      convert "$src" -level "${black}%,100%" "$work/leveled.png"
    else
      black='-'
      cp "$src" "$work/leveled.png"
    fi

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
    if [ -n "$mask" ]; then
      convert "$work/leveled.png" -filter Lanczos -resize "${SIZE}x${SIZE}" \
        "$mask" -compose Multiply -composite -strip "$work/out.png"
    else
      convert "$work/leveled.png" -filter Lanczos -resize "${SIZE}x${SIZE}" -strip "$work/out.png"
    fi
    cwebp -quiet -q "$QUALITY" -m 6 -sharp_yuv -mt -o "$out" -- "$work/out.png"

    printf '  %-12s black=%5s  %s KB\n' "$name" "$black" "$(( $(stat -c%s "$out") / 1024 ))"
  done
  echo "  → ${out_dir#"$ROOT/"}"
}

sets=("$@")
[ ${#sets[@]} -eq 0 ] && sets=(enemies items title)
for s in "${sets[@]}"; do
  build_set "$s"
done
