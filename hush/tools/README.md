# tools

在 `https://music.163.com/st/webplayer` 的 Console 粘贴运行诊断脚本；输出自动复制到剪贴板。

- `diagnose.js`：网易云失效时使用，输出代码依赖的选择器命中情况与主题状态。
- `inspect-fullscreen.js`：全屏播放页尺寸 / 状态探针（封面、背景、类名与歌曲色）；退出全屏可再跑一次作对照。
- `diagnose-netease.js`：完整 DOM / 主题 / 播放状态诊断，可对比插件开关两态。
- `gen-icons.sh`：从 `tools/icons/icon.svg` 生成 `src/icons/{16,32,48,128}.png`；需 `rsvg-convert`，16/32 走简化分支，pack.sh 不自动调用。
- `gen-popup-art.py`：从 `~/Pictures/20250901_Mac.png` 裁出 popup 网易云磁贴底图 `src/assets/tile-color.jpg`；需 Pillow，换色带改 `CROP_Y`。
- `audit-selectors.js`：选择器命中率审计，在四种页面（普通 / 我喜欢 / 歌单或专辑 / 全屏）各跑一次再对照。
