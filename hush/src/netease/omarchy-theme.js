// Hush — Omarchy 主题色（玻璃 / 强调色的"底座"）
//
// ⚠ 生成物，别手改：./theme-sync.sh 会覆盖本文件（pack.sh 打包前自动跑）。
// 来源：~/.local/state/omarchy/current/theme/colors.toml + theme.name
// 主题：tokyo-night
//
// 颜色都是 #rrggbb；三个 *Alpha 是 Hush 的玻璃配方，不从主题读取。
const HUSH_THEME = {
  name: 'tokyo-night',
  background: '#1a1b26',
  foreground: '#a9b1d6',
  accent: '#7aa2f7', // 低彩度封面时强调色的兜底

  // ── 玻璃配方（改这里 = 改全站所有玻璃面）──
  glassFillAlpha: 0.5, // 主题底色不透明度
  glassTintAlpha: 0.1, // 封面色淡染：0 关闭，别调太浓
  glassEdgeAlpha: 0.12, // 1px 高光边（前景色）
};
