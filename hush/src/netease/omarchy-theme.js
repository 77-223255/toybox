// Hush — Omarchy 主题色（玻璃 / 强调色的"底座"）
//
// ⚠ 生成物，别手改：`./theme-sync.sh` 会覆盖本文件（pack.sh 打包前自动跑）。
// 来源：~/.local/state/omarchy/current/theme/colors.toml
// 主题：saimper-glass
//
// 兜底版本（仓库里提交的那份）是 Catppuccin Macchiato。
// 字段约定：颜色都是 `#rrggbb`；三个 *Alpha 是玻璃配方，属于 Hush 的设计参数。
const HUSH_THEME = {
  name: 'saimper-glass',
  background: '#24273a', // 玻璃底色（Omarchy 的 base canvas）
  foreground: '#cad3f5', // 玻璃描边 / 高光
  accent: '#8aadf4', // 低彩度封面时强调色的兜底

  // ── 玻璃配方（改这里 = 改全站所有玻璃面）──
  glassFillAlpha: 0.5, // 主题底色的不透明度：0.5 大约等于原来 rgba(18,18,20,.55) 的手感
  glassTintAlpha: 0.1, // 封面色淡染（用户要求"不要太浓"）：0 关闭，0.08–0.12 最舒服
  glassEdgeAlpha: 0.12, // 1px 高光边（前景色）
};
