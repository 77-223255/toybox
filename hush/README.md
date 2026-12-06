# Hush

> ✨ **new toy** — 个人自用的浏览器扩展，还在用、还在改。

**Hush** — 让吵人的东西安静下来。个人自用插件，把几个网站里最烦的部分按下去，
popup 里用**颜色**区分各自的独立开关（红 / 橙，两个）。

- 🔴 **红色按钮 — 网易云音乐**（`https://music.163.com/st/webplayer`）
  - 隐藏用不到的 UI：左侧栏的推荐/精选/播客/漫游/最近播放/我的播客、左上角 logo、
    右上角账户/消息/设置/换肤、评论 / 分享 标识、「已购专辑」标签（**专辑 / 歌曲页的收藏按钮保留**，
    底栏的「收藏到歌单 / 添加歌单」和播客底栏的「点赞」隐藏）；
    **音质 SQ / VIP 标识保留不隐藏**；
  - **Apple Music 深色主题**：近黑底（`html` 是 `#08080a`，token 的页面底色是 `#000`）、近黑卡片 `#1c1c1e` / `#2c2c2e`，
    强调色 Apple Music 红 `#fa2d48`；搜索框、进度/音量条、控制图标一并换色；
    全屏页会覆盖站点在容器上重定义的整套 token；
  - **整页背景 = Apple Music 那片流动的渐变**：直接内置
    [amlbg](https://github.com/nurislamaibekuly/amlbg)（反编译 Apple Music web 版
    复刻出来的 WebGL2 实现：封面多层旋转 + twist 扭曲 + 高斯 bloom + 过饱和），
    跟着封面换色；**普通页低饱和、全屏高饱和**（全屏还要和封面拉开
    明度差，封面才跳出来），压暗量按封面亮度和彩度自适应（黑白/白底封面不会被压成中灰）；
    **60fps + 0.85 内部渲染倍率 + speed 1.35**，motion 用 `exciting`（打开 pinch/warp，
    这才是 Apple 那片「流动」的来源；`auto` 时它其实是关着的，只剩 70–120 秒一圈的自转）；
    **播放时才流动，暂停就冻结**（`pause()`，成本归 0，画面停在最后一帧）；
    动效在 GPU 合成层上，实测 ~1–3ms/帧，1440p 下 60fps ≈ 9–12% GPU 时间；
  - 全站改用浏览器默认字体（`sans-serif`），不用站点字体栈和 dolphin 数字字体；
  - 侧栏三个栏目改名 **FOLLOWING / FAVORITES / COLLECTION**（大写、去图标）；
    分组标题「创建的歌单」改为 **PLAYLISTS**（保留数量）；
  - **侧边栏 = 悬浮抽屉**：不占布局（内容始终满宽），平时收起，
    鼠标移到屏幕左边缘才滑出（**毛玻璃**：Omarchy 主题色底 + 单层 `blur(20px) saturate(1.12)` + 1px 高光边）；
  - **顶栏（返回 + 搜索）**：悬浮在内容上，平时收起；**返回键 + 搜索框整体居中**，
    热区也只覆盖居中这一段（戳左上角 / 右上角不会把顶栏叫出来）；搜索框是毛玻璃，
    **放大镜已去掉**，**搜索建议浮层不显示**；滑入用 `top` 而不是 `transform`，
    这样搜索框的模糊从第一帧就是实的，不会「先透明、滑到位才突然变玻璃」；
  - **底栏**：歌名/作者统一 22px、整条垂直居中，专辑封面静止不转、
    **垂直居中精确对齐**、缩略图从站点的 40×40 换成 **200×200**（显示框 60×60 不再放大发糊）；
    平时收起，鼠标靠近屏幕底部才滑出；底栏本身是毛玻璃（高光边用 inset 阴影画，不占布局）；
  - 歌单 / 专辑页**滚动时不再浮出顶部「粘性操作条」**（标题 + 播放 / ... 那条）；
  - **全屏播放页（歌曲 / 播客通用）**：只留一个居中的静止方形封面（`min(56vh,56vw)`），隐藏歌词 /
    右侧信息 / 字体浮窗 / 唱臂 / 黑胶盘；背景用和普通页同一套 amlbg mesh
    （全屏再压深一点，观感更接近 Apple 的 Now Playing）；底栏隐藏时封面平滑移到视口正中；
  - **全屏底栏**：平时只留进度条，控制键（收藏/分享/喜欢/上一首/播放/下一首/右侧）
    隐藏；鼠标靠近视口底部 ~120px 时平滑滑出。**整条底栏不用任何玻璃/模糊**
    （站点原生那层 `blur(120px)` 也被压成透明，只剩图标和进度条本身）。
  - **进度条颜色 = 歌曲色**（普通底栏 + 全屏底栏 + 音量条同一个值，爱心也是同一个颜色）：
    从封面采一个实色（`backdrop.js` 采样 → `<html>` 的 `--hush-track-color` / `--hush-track-rgb`，
    CSS 侧统一走 `TRACK_COLOR` / `TRACK_RGB`），换歌即变；
    站点原本给全屏滑块的渐变带一段前端透明（`rgba(歌曲色,.1)` → 歌曲色），
    这里统一盖成实色、不透明，普通底栏也不再是固定的 Apple 红；
  - **主界面所有「品牌色」也跟着封面走**：`ACCENT_OVERRIDES` 里的
    `colorPrimary1–8` / `colorSecondary1_*` / `colorFunction11-12` / `colorSidebar9–12`
    全部改成 `rgba(var(--hush-track-rgb, 兜底), α)`，于是图标、列表徽标、hover 态、
    播放列表浮层里的东西都和进度条同一个颜色（**实心主按钮是白色玻璃、tab 下划线是白渐变，
    故意不吃强调色**）；
    语义色（错误红 / 成功绿 / VIP 金 / 音质标识）不动；
    黑白 / 单色封面采不出彩度时，往 Omarchy 主题的 accent 混一半，不会变成一片灰；
  - **全屏左上角「退出全屏纯享」按钮**：直接隐藏（不再随鼠标滑出）；
    全屏时按 **Esc** 退出（插件代点那个隐藏按钮），点底栏小封面也能退出。
  - **进度条上的「高潮」标记点**（普通页底栏 + 全屏底栏各一个的小圆点）一并隐藏。
  - **爱心 / 正在播放的指示图标**：全部吃 `--hush-track-color`，和进度条同一个颜色（列表「喜欢」列、
    底栏点赞、歌单里的小心心都统一）；
  - **毛玻璃统一一套参数**：侧栏、普通底栏、搜索框、下拉/右键菜单、收藏弹窗、新建歌单弹窗、
    返回键、播放列表浮层头部按钮、音量浮层 —— 底色 / 模糊 / 高光边 / 浮起阴影全部来自
    `theme.js` 的 `GLASS_*` + `glassRule()`，改一处全站一致；
    **底色不再写死近黑**：取 Omarchy 当前主题的 `background`（`omarchy-theme.js`，
    由 `theme-sync.sh` 从 `~/.local/state/omarchy/current/theme/colors.toml` 生成），
    再叠一层极淡的「当前歌曲封面色」平涂（默认 10%），于是玻璃是主题色的玻璃、
    还会随封面微微变色，描边用的是主题前景色；
  - **音量浮层**（`volumnTooltipCss`）：毛玻璃，里面的竖滑条已播部分跟歌曲色；
  - **列表行首的播放三角**：去掉站点给它的圆底，只留三角（悬停才出现）；
  - **右侧播放列表（歌单队列）**：呈现方式完全按站点原生（贴右边、自己的 12px 左圆角、
    自己的 180ms 滑入、自己的投影），**只改材质为玻璃**；**不再**做「鼠标靠右边缘自动弹出」，
    入口就是底栏那颗 list 按钮；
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
./pack.sh          # 先 theme-sync（烤当前主题色）→ 打包 → 校验扩展 ID → 生成 hush.zip
```

需要 chromium / chrome（`chromium`、`chromium-browser`、`google-chrome`、
`google-chrome-stable` 任一个）、`openssl`、`python3`；`zip` 可选。
脚本内部依次做：theme-sync → preflight（manifest 与 popup 引用的文件都得在）→
pack-extension → 校验扩展 ID → 生成 hush.zip。

然后 `chrome://extensions` → 开发者模式 → 拖入 `hush.crx`（或「加载已解压的扩展程序」
选 `src/`）。

> **扩展 ID**：`jndhkadbocnhdlfpidbcckjboegmhpkp`（由 `~/.local/share/hush/hush.pem` 固定）。
> 同一个 ID 直接拖入新 crx 即覆盖升级，不需要先卸载。crx / zip **不入库**。

## 使用

点工具栏插件图标 → 上下两个磁贴，各自 ON/OFF。**没有设置项，就两个大按钮。**

每个按钮先给你看站点**默认**的样子，打开后再换成我们的处理：

| | 关（站点默认） | 开（我们的处理） |
|---|---|---|
| 网易云（官方云音乐 logo） | 白底 + 红 logo | **平面彩色底图 + 白色单色 logo**（无玻璃） |
| Hacker News（Y） | 橙底 + 白 logo | **黑底 + 橙 logo**（就是 HN 的深色模式） |

开关就是**整体淡入淡出**：颜料 `opacity` 0.28s、logo 颜色 0.24s、缩放 0.34s
（网易云两个 logo 交叉淡入，HN 是单个 Y 用 `fill` 变色）。
`clip-path` 圆（硬边脉冲圆）和羽化遮罩（从中心铺开）都试过，观感不如最朴素的淡入淡出。

logo 来自 [Simple Icons](https://simpleicons.org)（`neteasecloudmusic`，CC0，整块圆盘 + 镂空音符）。
未激活：白底 + 红色实心整块；激活：`assets/tile-color.jpg`（静态彩色，**不流动**）
+ **纯白单色 logo**（无玻璃、无模糊、无投影）。
底图不是画的，是从 `~/Pictures/20250901_Mac.png` 里按磁贴长宽比裁的一条横带
（红→橙→黄→绿→青→蓝都在里面），压暗 12% 让白 logo 压得住；
`tools/gen-popup-art.py` 可重现（改 `CROP_Y` 即可换一段）。

- 网易云开关：隐藏 + Apple Music 深色 + 全屏精简 + 背景流动 + 方向键控制
- Hacker News 开关：深色主题 + 调大字号

## 跟随 Omarchy 主题

玻璃的底色、描边、低彩度封面的兜底强调色都来自桌面主题：

```bash
cd hush
./theme-sync.sh      # 读当前主题 → 写 src/netease/omarchy-theme.js
```

`pack.sh` 打包前会自动跑一次，所以拖进浏览器的 CRX 一定是打包那一刻的主题。
换主题后想立刻生效：重跑 `./theme-sync.sh` 再重新加载扩展；不想重打包也能用 ——
仓库里提交的那份兜底值是 Catppuccin Macchiato（`#24273a` + `#8aadf4`），不刺眼。

图标也是同一套语言：`Pictures/TheBlueOne_Mac.png` 的方形裁切 + 一层亮蓝玻璃
（斜向反光带 / 左上镜面高光 / 底部压深 / 双圈亮边），没有字母标记。
源文件在 `tools/icons/icon.svg`，`./tools/gen-icons.sh` 生成 16/32/48/128
（16/32 走一个简化分支：去掉会糊成噪声的细节、把外圈加粗）。

## 签名私钥 / License

**私钥不在仓库里。** 本仓库是公开的，签名私钥一旦进去就等于把扩展 ID
`jndhkadbocnhdlfpidbcckjboegmhpkp` 交给所有人 —— 别人可以用它签出同 ID 的扩展。
私钥请放在 `~/.local/share/hush/hush.pem`（`chmod 600`），或用
`HUSH_KEY=/path/to/hush.pem` 指定。`pack.sh` 的查找顺序是
`$HUSH_KEY` → `hush/keys/hush.pem` → `~/.local/share/hush/hush.pem`。

MIT —— 见仓库根目录 [`LICENSE`](../LICENSE)。

例外：`hush/src/vendor/` 里内置的 [amlbg](https://github.com/nurislamaibekuly/amlbg)
是 **AGPL-3.0-only**（许可证全文见 `src/vendor/amlbg.LICENSE`），它只影响那一份 vendor 文件。
