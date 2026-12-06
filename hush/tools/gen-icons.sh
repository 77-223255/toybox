#!/usr/bin/env bash
# Hush — 从 tools/icons/icon.svg 生成 src/icons/*.png
#
# 用法：./tools/gen-icons.sh   （pack.sh 不自动调用：图标是设计资产，改动要人看图）
#
# 16/32 不是把 128 缩下去：小尺寸下细边会消失、细节会变噪点。
# 这里在渲染时临时去掉「斜光带 / 镜面反光 / 内圈细边」，并把外圈加粗到 6 单位，
# 于是小图标只剩「照片 + 压深 + 一圈能落成 1~2px 的亮边」。
set -euo pipefail
cd "$(dirname "$0")/.."

SRC="tools/icons/icon.svg"
OUT="src/icons"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

command -v rsvg-convert >/dev/null || { echo "需要 rsvg-convert（librsvg）" >&2; exit 1; }

# 大尺寸：完整源
for s in 48 128; do
  rsvg-convert -w "$s" -h "$s" "$SRC" -o "$OUT/icon$s.png"
done

# 小尺寸：去掉会糊成噪声的三层，外圈加粗
python3 - "$SRC" "$TMP/small.svg" <<'PY'
import re, sys
src, dst = sys.argv[1], sys.argv[2]
s = open(src).read()
s = re.sub(r'\s*<polygon points="-40,96 72,-24 104,-24 -8,96"[^>]*/>', '', s)
s = re.sub(r'\s*<rect width="128" height="128" fill="url\(#specular\)"/>', '', s)
s = re.sub(r'\s*<rect x="2.7" y="2.7"[^>]*stroke-width="1"/>', '', s)
s = s.replace('stroke-opacity="0.46" stroke-width="1.6"', 'stroke-opacity="0.62" stroke-width="6"')
open(dst, 'w').write(s)
PY
for s in 16 32; do
  rsvg-convert -w "$s" -h "$s" "$TMP/small.svg" -o "$OUT/icon$s.png"
done

echo "生成："
ls -l "$OUT"/icon16.png "$OUT"/icon32.png "$OUT"/icon48.png "$OUT"/icon128.png
