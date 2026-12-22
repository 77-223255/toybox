# Hush

Hush 是个人自用的 Chrome MV3 扩展：把网易云音乐和 Hacker News 上烦人的部分按下去。
工具栏 popup 只有两个独立开关（红 = 网易云，橙 = HN），状态各存一份，没有设置项。

## 网易云音乐（所有 `music.163.com` 页面；主场景 `/st/webplayer`）

- Apple Music 风深色配色：近黑底、近黑卡片，强调色取当前封面色（兜底为 Omarchy 主题 accent）。
- 侧栏、顶栏（返回 + 搜索）、底栏玻璃材质来自当前 Omarchy 主题；平时收进屏幕边缘，鼠标靠近左边缘 / 顶部返回+搜索区 / 底部才滑出。
- 整页背景是随封面变色的 amlbg WebGL mesh：播放时流动，暂停冻结。
- 首页（推荐页）只藏直系子节点，什么都不放；背景走亮档（与全屏同一档，几乎不压暗），普通页暗档。
- 全屏只留居中悬浮封面（无边框，软阴影 + 很淡的封面色外发光）+ 贴底 3px 进度线（站点 hover 加粗为 6px 并露出圆点），没有任何常驻可见控件；鼠标靠近顶部居中搜索区时顶栏（返回 + 搜索）滑出，可正常搜索：
  点封面 = 播放 / 暂停；按住封面向左拖 = 下一首，向右拖 = 上一首，向下拖 = 退出全屏；未到阈值松手弹回，命中阈值加强光晕，切歌成功新封面从另一侧弹入。
  静止时封面不倾斜不移动，只有拖拽 / 切歌时才有倾斜和位移；键盘 ← / → 切歌，↑ 进 / 退全屏，↓ 或 Space 播放 / 暂停，Esc 退出全屏（输入框 / 弹窗时不劫持；方向键仍可切歌 / 退出，Space 在聚焦按钮上让给按钮）。
- 进度条、爱心、正在播放指示、音量条和主界面品牌色都取当前封面色。
- 侧栏栏目、页面 tab、表头、搜索页前缀等静态中文 UI 自动换成英文（歌名 / 专辑名、按钮 tooltip 等动态内容不动）；`#recommend` 改名 Home，`#community` Following、`#myFavoriteMusic` Favorites、`#myFavorite` Collection，分组标题改为 Playlists / Saved Playlists。
- 隐藏 `#choice` / `#audio` / `#privateFm` / `#historyPlaylist` / `#myAudio` 等侧栏栏目、logo、账户区、评论 / 分享标记、粘性操作条、进度条上的高潮标记点；
  专辑 / 歌曲页的收藏按钮以及 SQ / VIP 标识保留（其它页面只保证不误伤它们）。

## Hacker News（`https://news.ycombinator.com`）

- 整站深色 + 大字号；保留顶部 `#ff6600` 导航条和品牌橙链接。

## 打包 / 安装

源码在 `src/`，无构建步骤。`cd hush && ./pack.sh`：先同步当前 Omarchy 主题色，再打包 `hush.crx` 并校验扩展 ID；装了 `zip` 时还会生成 `hush.zip`。
打开 `chrome://extensions` → 开发者模式 → 把 `hush.crx` 拖进去即可安装。
扩展 ID 固定为 `jndhkadbocnhdlfpidbcckjboegmhpkp`，由签名私钥决定，同 ID 新 CRX 可直接覆盖升级；私钥在 `$HUSH_KEY` → `./keys/hush.pem` → `~/.local/share/hush/hush.pem`（`chmod 600`）；CRX / ZIP 不入库。

## 许可证

其余代码为 MIT；`src/vendor/amlbg.js` 为 AGPL-3.0-only，许可证全文见 `src/vendor/amlbg.LICENSE`。
