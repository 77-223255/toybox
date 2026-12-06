# diagnose.js — 插件失灵时的诊断工具

当网易云 WebPlayer 改版导致插件失效时：

1. 打开 https://music.163.com/st/webplayer
2. F12 → Console，粘贴运行本文件全部内容
3. 把输出发给 AI agent，根据真实 DOM 更新 `src/netease/theme.js` 里的选择器

## inspect-fullscreen.js — 全屏播放页状态探针

点开全屏播放页后，在 Console 运行本文件：

- 判断当前是否处于全屏态（`VinylPageContainer` 存在 + `.cover-area` 铺满视口 + 封面可见）；
- 打印 `cover-area` / `VinylCoverContainer` / `CoverBackgroundContainer` 的尺寸与显隐；
- 打印 `--hush-track-color` / `--hush-track-rgb`（歌曲色，进度条与强调色用的就是它）；
- `diagnose-netease.js` 有 `[1b] PLAYBACK STATE` 段：播放/暂停各跑一次，确认背景「播放才流动」的信号；
- 列出 `VinylPageLayoutContainer` 直接子元素与封面容器内部的类名/尺寸。

## 生成器

- `gen-icons.sh`：从 `tools/icons/icon.svg` 生成 `src/icons/{16,32,48,128}.png`
  （16/32 走简化分支：去掉斜光带/镜面/内圈、外圈加粗）。
- `gen-popup-art.py`：从本机壁纸裁出 popup 网易云磁贴的彩色底图（`src/assets/tile-color.jpg`）。
  需要 Pillow 与 `~/Pictures/20250901_Mac.png`；只改 `CROP_Y` 就能换一段色带。
