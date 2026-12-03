# Hush

> ✨ **new toy** — 个人自用的浏览器扩展，还在用、还在改。

**Hush** — 让吵人的东西安静下来。个人自用插件，把几个网站里最烦的部分按下去，
popup 里用**颜色**区分各自的独立开关（红 / 橙，两个）。

- 🔴 **红色按钮 — 网易云音乐**（`https://music.163.com/st/webplayer`）
  - 隐藏用不到的 UI：左侧栏的推荐/精选/播客/漫游/最近播放/我的播客、左上角 logo、
    右上角账户/消息/设置/换肤、评论 / 分享 标识、「已购专辑」标签（**专辑 / 歌曲页的收藏按钮保留**，
    底栏的「收藏到歌单 / 添加歌单」和播客底栏的「点赞」隐藏）；
    **音质 SQ / VIP 标识保留不隐藏**；
  - **Apple Music 深色主题**：纯黑底 `#000`、近黑卡片 `#1c1c1e` / `#2c2c2e`，
    强调色 Apple Music 红 `#fa2d48`；搜索框、进度/音量条、控制图标一并换色；
    全屏页会覆盖站点在容器上重定义的整套 token；
  - **整页背景 = Apple Music 那片流动的渐变**：直接内置
    [amlbg](https://github.com/nurislamaibekuly/amlbg)（反编译 Apple Music web 版
    复刻出来的 WebGL2 实现：封面多层旋转 + twist 扭曲 + 高斯 bloom + 过饱和），
    全分辨率、30fps、跟着封面换色；**普通页低饱和、全屏高饱和**（全屏还要和封面拉开
    明度差，封面才跳出来），压暗量按封面亮度和彩度自适应（黑白/白底封面不会被压成中灰）；
    动效在 GPU 合成层上，实测 ~1–3ms/帧；
  - 全站改用浏览器默认字体（`sans-serif`），不用站点字体栈和 dolphin 数字字体；
  - 侧栏三个栏目改名 **FOLLOWING / FAVORITES / COLLECTION**（大写、去图标）；
    分组标题「创建的歌单」改为 **PLAYLISTS**（保留数量）；
  - **侧边栏 = 悬浮抽屉**：不占布局（内容始终满宽），平时收起，
    鼠标移到屏幕左边缘才滑出（磨砂近黑底 + 阴影）；
  - **顶栏（返回 + 搜索）**：悬浮在内容上，平时收起，鼠标靠近屏幕顶部才滑出；
  - **底栏**：歌名/作者统一 22px、整条垂直居中，专辑封面静止不转；
    平时收起，鼠标靠近屏幕底部才滑出；
  - 歌单 / 专辑页**滚动时不再浮出顶部「粘性操作条」**（标题 + 播放 / ... 那条）；
  - **全屏播放页（歌曲 / 播客通用）**：只留一个居中的静止方形封面（`min(56vh,56vw)`），隐藏歌词 /
    右侧信息 / 字体浮窗 / 唱臂 / 黑胶盘；背景用和普通页同一套 amlbg mesh
    （全屏再压深一点，观感更接近 Apple 的 Now Playing）；底栏隐藏时封面平滑移到视口正中；
  - **全屏底栏**：平时只留进度条，控制键（收藏/分享/喜欢/上一首/播放/下一首/右侧）
    隐藏；鼠标靠近视口底部 ~120px 时平滑滑出。
  - **进度条颜色 = 歌曲色**（普通底栏 + 全屏底栏同一个值）：从封面采一个实色
    （`backdrop.js` 采样 → `<html>` 的 `--hush-track-color`），换歌即变；
    站点原本给全屏滑块的渐变带一段前端透明（`rgba(歌曲色,.1)` → 歌曲色），
    这里统一盖成实色、不透明，普通底栏也不再是固定的 Apple 红；
  - **全屏左上角「退出全屏纯享」按钮**：直接隐藏（不再随鼠标滑出）；
    全屏时按 **Esc** 退出（插件代点那个隐藏按钮），点底栏小封面也能退出。
  - **进度条上的「高潮」标记点**（普通页底栏 + 全屏底栏各一个的小圆点）一并隐藏。
  - **方向键控制播放**（底栏 / 全屏底栏通用）：**↓ 播放 / 暂停**，**← 上一首**，**→ 下一首**；
    焦点在搜索框 / 输入框里时不劫持方向键。
- 🟠 **橙色按钮 — Hacker News**（`https://news.ycombinator.com`）
  - 整站切换为**深色主题**（页面 / 内容区 / 评论都变深色）；
  - 整体**调大字号**（首页标题、正文、评论、元信息一起放大）；
  - **保留标志性的橙色**：顶部导航条原样保留 `#ff6600`，「More」链接和评论里的链接
    也用品牌橙作强调色。

> 原来还有过一个紫色磁贴（Systems Approach 在线书的深色主题 + 可收起目录 + 中英对照），
> 已连同相关代码拆到独立项目 **Learn**（`~/Projects/learn`），
> 那边还额外带一个 K&R《C 程序设计语言》本地阅读器。两个扩展各自独立安装、互不影响。

两个开关各自独立存储（`chrome.storage.sync`，key 分别是 `netease-hider-enabled` /
`hn-hider-enabled`），互不影响。

## 打包 / 安装

源码在 `src/`。本地打包（扩展 ID 由签名私钥固定）：

```bash
cd hush
./pack.sh          # 打包 + 校验扩展 ID + 生成 hush.zip
```

<details><summary>手动打包（等同 pack.sh）</summary>

```bash
cd hush
chromium --user-data-dir=/tmp/cr-pack-profile --no-first-run --no-default-browser-check \
  --pack-extension=$PWD/src --pack-extension-key=${HUSH_KEY:-$HOME/.local/share/hush/hush.pem}
mv src.crx hush.crx   # 产物不入库（见 .gitignore）
rm -f hush.zip && (cd src && zip -qr ../hush.zip .)
```

</details>

然后 `chrome://extensions` → 开发者模式 → 拖入 `hush.crx`（或「加载已解压的扩展程序」
选 `src/`）。

> **扩展 ID 变了**：v6.1.0 起是 `kejceeipjofokabmkjplnnbfglglbceg`（旧的签名私钥丢了，
> 新的在 `~/.local/share/hush/hush.pem`，ID 从此由它固定）。所以这次要先在
> `chrome://extensions` 里**移除旧版 Hush**（`mdldpbdafiofeclcekinhcjgfhcnelcg`），
> 再拖入新的 `hush.crx`；以后同一个 ID 直接覆盖升级即可。crx / zip **不再提交到仓库**。

## 使用

点工具栏插件图标 → 上下两个磁贴，各自 ON/OFF（上=红，下=橙）：

- 🔴 红色：网易云「隐藏 + Apple Music 深色 + 全屏精简 + 方向键控制」开/关
- 🟠 橙色：Hacker News「深色主题 + 调大字号」开/关

## 签名私钥 / License

**私钥不在仓库里。** 本仓库是公开的，签名私钥一旦进去就等于把扩展 ID
`kejceeipjofokabmkjplnnbfglglbceg` 交给所有人 —— 别人可以用它签出同 ID 的扩展。
私钥请放在 `~/.local/share/hush/hush.pem`（`chmod 600`），或用
`HUSH_KEY=/path/to/hush.pem` 指定。`pack.sh` 会按这个顺序查找。

MIT —— 见仓库根目录 [`LICENSE`](../LICENSE)。

例外：`hush/src/vendor/` 里内置的 [amlbg](https://github.com/nurislamaibekuly/amlbg)
是 **AGPL-3.0-only**（许可证全文见 `src/vendor/amlbg.LICENSE`），它只影响那一份 vendor 文件。
