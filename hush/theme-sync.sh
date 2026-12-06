#!/usr/bin/env bash
# Hush — 把当前的 Omarchy 主题烤进扩展
#
# 用法：./theme-sync.sh           （pack.sh 会自动调用，一般不用手动跑）
#
# 读：~/.local/state/omarchy/current/theme/colors.toml（Omarchy 生成的那份）
#     ~/.local/state/omarchy/current/theme.name
# 写：src/netease/omarchy-theme.js
#
# 玻璃的 alpha 配方（glassFillAlpha 等）是 Hush 自己的设计参数，
# 不来自主题；这个脚本只替换颜色，保证换主题后重新打包即可跟随。
set -euo pipefail
cd "$(dirname "$0")"

STATE="${OMARCHY_STATE_DIR:-$HOME/.local/state/omarchy/current}"
COLORS="$STATE/theme/colors.toml"
NAME_FILE="$STATE/theme.name"
OUT="src/netease/omarchy-theme.js"

color() {
  # $1 = colors.toml 里的键名。Omarchy 生成的是 `key = "#rrggbb"`（带引号），
  # 也有主题写成不带引号的 `key = #rrggbb`，两种都要认；去掉引号与行尾注释。
  sed -n "s/^$1[[:space:]]*=[[:space:]]*//p" "$COLORS" | head -1 |
    sed 's/^"//; s/"[[:space:]]*$//; s/[[:space:]][[:space:]]*#.*$//'
}

missing() {
  echo "theme-sync: 缺少 $COLORS" >&2
  echo "theme-sync: 保留现有的 $OUT（兜底 Catppuccin Macchiato）" >&2
  exit 0
}
[ -f "$COLORS" ] || missing

NAME="$(cat "$NAME_FILE" 2>/dev/null || echo unknown)"
BG="$(color background)"; FG="$(color foreground)"; ACCENT="$(color accent)"
# 一个颜色都没解析出来 = colors.toml 格式变了，必须出声：
# 静默退回兜底色会表现成「换了主题但玻璃不变」，很难查。
if [ -z "$BG$FG$ACCENT" ]; then
  echo "theme-sync: ⚠ $COLORS 里一个颜色都没解析出来，写的是兜底值" >&2
fi

# 缺字段就用兜底值，绝不写空字符串进 CSS 变量
BG="${BG:-#24273a}"; FG="${FG:-#cad3f5}"; ACCENT="${ACCENT:-#8aadf4}"

cat > "$OUT" <<EOF
// Hush — Omarchy 主题色（玻璃 / 强调色的"底座"）
//
// ⚠ 生成物，别手改：\`./theme-sync.sh\` 会覆盖本文件（pack.sh 打包前自动跑）。
// 来源：~/.local/state/omarchy/current/theme/colors.toml
// 主题：$NAME
//
// 兜底版本（仓库里提交的那份）是 Catppuccin Macchiato。
// 字段约定：颜色都是 \`#rrggbb\`；三个 *Alpha 是玻璃配方，属于 Hush 的设计参数。
const HUSH_THEME = {
  name: '$NAME',
  background: '$BG', // 玻璃底色（Omarchy 的 base canvas）
  foreground: '$FG', // 玻璃描边 / 高光
  accent: '$ACCENT', // 低彩度封面时强调色的兜底

  // ── 玻璃配方（改这里 = 改全站所有玻璃面）──
  glassFillAlpha: 0.5, // 主题底色的不透明度：0.5 大约等于原来 rgba(18,18,20,.55) 的手感
  glassTintAlpha: 0.1, // 封面色淡染（用户要求"不要太浓"）：0 关闭，0.08–0.12 最舒服
  glassEdgeAlpha: 0.12, // 1px 高光边（前景色）
};
EOF

echo "theme-sync: $NAME | bg=$BG fg=$FG accent=$ACCENT → $OUT"
