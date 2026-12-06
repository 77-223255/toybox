# AGENTS.md — 给未来修改此插件的 agent

## 文件结构

```
src/                     扩展源码（chromium 打包目录）
src/netease/util.js      纯函数 + 常量（hex、clamp、observerStale、缩略图、存储 key）
src/netease/theme.js     网易云：色板 / design tokens / 皮肤样式表 skinCss() / 深浅切换
src/netease/ui.js        网易云：中文 UI → 英文、隐藏 tab 与徽标（纯 DOM 改写，幂等）
src/netease/backdrop.js  网易云：amlbg 背景接线（封面 → 动画 mesh）+ 从封面采进度条颜色
src/netease/player.js    网易云：全屏判定 / 热区显隐 / Esc 退出 / 方向键控制
src/netease/boot.js      网易云：入口，开关、生命周期、SPA 变更调度（syncUi）
src/hn.js                Hacker News：注入深色主题 + 调大字号（保留品牌橙）
src/popup.html / popup.js  弹窗：上下两个无文字 ON/OFF 磁贴，撑满 popup、中间 1px 细线分割
                         （红=网易云，橙=HN）；加站点就往 body 里追加一个 .tile
src/manifest.json        MV3（版本以 manifest 为准，当前 7.4.0）；两个 content_scripts：
                         music.163.com → vendor/amlbg.js + netease/{omarchy-theme,util,theme,ui,
                         backdrop,player,boot}.js（同一个 isolated world，按顺序加载、
                         共享全局作用域），news.ycombinator.com → netease/util.js + hn.js；
                         无 web_accessible_resources（v5.0.0 已随 Systems Approach 移出而删掉）；
                         action 图标用 icons/icon16/32.png，扩展图标用 16/32/48/128
src/icons/*              图标产物 png（16/32/48/128）；源文件在 tools/icons/icon.svg
~/.local/share/hush/     扩展签名私钥 hush.pem —— 决定扩展 ID，千万别丢；
                         不入库（公开仓库），用 HUSH_KEY 可改路径
hush.crx / hush.zip      本地打包产物（**不入库**，见 .gitignore）
src/vendor/amlbg.js      整页背景引擎（amlbg 的 esbuild IIFE 构建产物，AGPL-3.0，勿手改）
src/vendor/amlbg.LICENSE 上游许可证全文（AGPL-3.0，必须随 vendor 文件一起分发）
tools/diagnose.js        网易云失灵诊断脚本（在 Console 粘贴运行）
tools/diagnose-netease.js 网易云完整诊断（可对比插件开 / 关两种 DOM，输出自动复制）
tools/audit-selectors.js 网易云选择器命中率审计（四种页面各跑一次）
tools/inspect-fullscreen.js 全屏播放页状态探针（封面 / 背景 / 类名尺寸）
tools/README.md          上面几个诊断脚本 + 生成器的用法说明
tools/gen-icons.sh       图标生成（16/32 走简化分支）
tools/gen-popup-art.py   popup 网易云磁贴底图（从本机壁纸裁一条色带）
theme-sync.sh            把当前 Omarchy 主题色写进 netease/omarchy-theme.js（pack.sh 会先跑）
src/netease/omarchy-theme.js / src/assets/tile-color.jpg   **生成物**（前者入库当兜底）
```

### 网易云部分的代码约定（v6.6.3 起）

- `src/netease/` 里的 7 个文件由 manifest 按 `omarchy-theme → util → theme → ui → backdrop → player → boot` 顺序
  注入**同一个 isolated world**，共享全局作用域（所以 `const` 名不能跨文件重复；
  代价是不能用 ES module，也不要引入打包器）。
- **分层**：`theme` 只管样式与 token，`ui` 只做纯 DOM 文案改写，`backdrop` 只管 amlbg，
  `player` 只管全屏状态 / 热区 / 键盘，`boot` 负责调度（`syncUi()` = `applyRenames()` +
  同步观察目标）与开关。跨层调用只走函数（会提升），不要在顶层互相取值。
- **开关幂等**：`enable()` 可重复调用（各 `start*` 内部有 guard）；`disable()` 用 `skinOn`
  判断「本次页面是否启用过」，从没启用过就什么都不动（否则会覆盖站点自己的主题）。
- **SPA 调度**：任何 DOM 变化都 `MutationObserver` → 400ms 节流 → `syncUi()`；
  不要在里面做 O(全站) 的重活（`renameGeneric()` 已经跑过全站选择器）。
- **历史命名对照**（迁移时改过，读老 issue / 老 commit 时用得上）：
  `SIDEBAR_CSS → skinCss()`、`applyHidden → applySkin`、`netease-hider-style → hush-skin`、
  `albumBgActive/applyAlbumBgActive/setAlbumBgActive → vinylActive/applyVinylActive/scheduleVinylActive`、
  `renameItems → applyRenames`、`startVinylBarWatcher → startHotZones`、`hideHoverChrome → hideChrome`。
  存储 key 的唯一来源是 util.js 的 `HUSH_KEYS`（`netease-hider-enabled` / `hn-hider-enabled`），
  `netease-hider-mirror` 是同源 localStorage 镜像；改名会丢用户设置。

## 图标

`tools/icons/icon.svg` 是唯一源文件（`src/icons/` 只放产物 png）：**亮蓝玻璃圆角方块**。
图案来自用户的一张照片 `~/Pictures/TheBlueOne_Mac.png`（蓝天 + 云）的方形裁切：
重新生成一律用 `./tools/gen-icons.sh`（见上面的图标条目）。

## 选择器策略（为什么这样写）

网站 CSS 是 CSS Modules，**类名带哈希后缀（如 `ItemContainer_ijv59hq`、
`Bar_b2jgnke`）会随前端构建变化**，不可靠。按优先级使用：

1. **元素 ID（最稳）**：侧栏栏目有稳定 ID
   - 隐藏：`#recommend` 推荐 / `#choice` 精选 / `#audio` 播客 / `#privateFm` 漫游
     / `#historyPlaylist` 最近播放 / `#myAudio` 我的播客
   - 左上角整体 logo（圆形图标 + “网易云音乐”标题）容器：`#topArea`
   - 保留不隐藏的：`#community` 关注、`#myFavoriteMusic` 我喜欢的音乐、`#myFavorite` 我的收藏
   - 隐藏 `#topArea` 后，还要收掉为 logo 预留的整条高度（父级 BackContainer 固定高），
     否则下方会空一块：`#contentContainer > div:has(> #topArea){height:0 !important}`。
     注意 `#topArea` 在 Linux 上是普通流内元素（`position:absolute` 只适用于 `.is-osx-tag`）。
2. **未混淆的语义类名**：`.first-group`、`.tab-area`（配合 `.show-bottom-border`
   去分隔线/空行）
3. **中文 title 属性**：`[title="消息中心"] [title="设置"] [title="换肤"]`
4. **前缀属性选择器**：`div[class^="Bar_"]` 匹配右上角账户条
   （哈希会变，但 `Bar_` 前缀一般不变）
5. **列表行首的播放键**：`div.tr > .td-num > div.styledIndexCellCls > button.play-btn`
是站点原生按钮（`cmd-button-surface-pri` + `.play-btn`），我们只把它的圆底去掉、留三角；
**不要**删掉 `td-num` 限定，否则底栏那颗主播放键也会被去圆。

**搜索框**：`.searchbox` 是未混淆类名（在顶部栏 / 内容区均有）。它的默认样式是
   `background-color:transparent` + 粉紫渐变 `::after` 描边环（`--s14tpfr6-1/7`）。
   深灰主题下要强制深灰底、去掉渐变、加中性描边，用 `skinCss()` 里的
   `html body .searchbox.searchbox{...!important}`（重复类名提高优先级，压过
   `.SearchWrapper_xxx .searchbox`）。

## 深色主题（重要）

站点前端自带 design token 主题系统，不要用 `filter: invert()` 之类的暴力方案。
原理：站点在 `<html>` 上写行内 CSS 变量（`--colorBackground` / `--colorBlack3` …），
变量取值来自 `@cloudmusic-desktop` 的 tokens，每个 token 有若干场景：
`color_white`（浅色，实际缺省→用 token 默认值）、`dark`、`color_red`、`color_custom`。
主题名存在 `localStorage.currentTheme`（`light|dark|red|color|customskin`），
应用挂载时读取它，并把对应场景的 token 写到 `<html>`。

因此 `src/netease/theme.js` 的做法（用户要的是 **Apple Music 深色**：纯黑底 + 近黑卡片 +
品牌红 `#fa2d48`；不是官方的蓝灰 dark，也不是之前的深灰/绿）：

- 页面脚本执行前（`run_at: document_start`）把 `currentTheme` 设成 `dark`，
  并同步注入深色主题样式，**无闪白**；
- 站点在挂载时会往 `<html>` 写**行内** token（官方 dark）。行内非 `!important`
  会被 `theme.js` 注入的 `<style id="hush-theme">:root{--x:… !important}`
  盖掉，所以最终一定是我们的主题；
- `THEME_TOKENS = DARK_TOKENS + SURFACE_OVERRIDES + ACCENT_OVERRIDES`：
  - `SURFACE_OVERRIDES`：把“背景类” token 换成分层近黑：
    页面底 `BG_BASE=#000000` < 卡片 `BG_SURFACE=#1c1c1e` <
    浮层 `BG_ELEVATED=#2c2c2e` < tooltip `BG_TOOLTIP=#3a3a3c`；
  - `ACCENT_OVERRIDES`：Apple Music 红 `#fa2d48`（`ACCENT_HEX` / `ACCENT_FILL`）
    → `colorPrimary1..8`、`colorSecondary1_1/1_2`、`colorFunction11/12`、`colorSidebar9..12`；
  - 实心按钮：**半透白玻璃 + 白字**（`cmd-button-surface-pri`，不吃强调色）；
    播放键图标白色；tab 下划线是白渐变 —— 强调色只管图标 / 列表徽标 / hover / 浮层；
- **全屏页 token 覆盖**：全屏播放页 `VinylPageContainer` 会用专辑主色在**容器上**
  重定义整套 `color*` token（`:root` 盖不过它：CSS 变量就近继承）。所以
  `setThemeStyle()` 把 `THEME_TOKENS` 写成一条规则，选择器是
  `THEME_SELECTOR = ':root, body, #root, [class*="VinylPageContainer"]'`（`!important`）。
- **字体**：站点文本字体是一串写死的系统字体栈
  （`-apple-system / Helvetica / PingFang SC / Microsoft YaHei ...`），
  `skinCss()` 里用 `html body, html body * { font-family: sans-serif !important }`
  全部换成通用 `sans-serif`（走浏览器字体设置里的默认值）。
  站点唯一的 webfont 是 `dolphin` / `dolphin-s`（播放量「万/亿/千」数字字体）和
  `desktop-ui-tag-font`，一并换掉即可；**图标是 SVG，不是图标字体，不受影响**，
  所以这里可以放心用 `*` 覆盖。input/button/textarea 不继承字体，必须用 `*`；
- 专辑 / 歌单详情页的背景是 **JS 内联**写上去的
  `linear-gradient(180deg, 封面主色… )`（组件名 `CoverBackgroundContainer` /
  `StyledBackground`，哈希会变所以用 `[class*="…"]`），token 无法覆盖。
  现在这两种容器**普通页和全屏都**设成 `background: transparent`，让位给底层的 amlbg
  canvas（见下面「整页背景 / 自动隐藏的 chrome」）；
- 运行时点按钮切换：注入/移除那个深灰 `<style>`，立即生效、无需刷新；
- 关闭时：移除深灰 `<style>` 与字体/按钮样式，并把 80 个浅色 token 作为**行内**样式写回
  （顶掉站点挂载时写的深色行内值），`currentTheme` 置回 `light`；
- 另有一个同源 `localStorage['netease-hider-mirror']` 镜像（`'1'`/`'0'`），
  让 document_start 时能同步决定是否预置深灰。

若站点升级后主题不对，排查方式：
在已登录页面 Console 里看 `localStorage.currentTheme` 与 `<html>` 的 inline style；
必要时从站点 JS（`@cloudmusic-desktop` tokens）重新导出 80 个 token 的 dark/default 值，
替换 `src/netease/theme.js` 里的 `LIGHT_TOKENS` / `DARK_TOKENS`。

改配色只需要动 `src/netease/theme.js` 顶部的 `BG_*` / `ACCENT_*` 常量（`skinCss()` 与
`SURFACE_OVERRIDES` / `ACCENT_OVERRIDES` 都引用它们），以及 `popup.html` 里的
`#neteaseBtn` 的底色 + `#neteaseBtn.on .paint` 的位图（换彩条改 `tools/gen-popup-art.py`）。

## Hacker News 深色 + 大字号（`src/hn.js`）

- 站点：`*://news.ycombinator.com/*`；存储 key = `hn-hider-enabled`；
  popup 橙色按钮发消息 `{ action: 'updateHnConfig', enabled }`。
- 上古 table 布局，颜色一部分写在 CSS、一部分写在 `bgcolor` 属性上：CSS 规则（尤其 `!important`）
  能盖过 `bgcolor` 属性，这正是能改深色的原因。
- **保留标志性橙色**：顶栏是 `#hnmain > tbody > tr:first-child > td[bgcolor="#ff6600"]`。
  所以**绝对不要**给所有 `#hnmain td` 设背景色（那会把橙色顶栏也刷掉），只改 `#hnmain` 本身；
  橙色还用在 `.morelink` 与评论链接 `.comment a` / `.commtext a` 上。
- 主要选择器：内容底色 `#hnmain`；正文 `td.default` / `.comment` / `.commtext`；
  首页标题 `.title` / `.titleline > a` / `.storylink`；元信息 `.subtext` / `.comhead`；
  顶栏 `.pagetop`（强制白字白链接，防止被通用链接色污染）。
- 字号：基础 15px、标题 17px、元信息 / comhead 13px、pagetop 14px，全部 `!important` 覆盖站点写死的 `pt` 值。
- 不单独加开关；`applyStyle()` 在 document_start 先挂（默认开启，避免闪白），init 读到关闭再 `removeStyle()`。
- 不做内容隐藏，只改主题与字号 —— 与「Hush」在其它站点的“隐藏”不同，这是有意为之。

## 网易云：JS 侧改动（改名 / 文字隐藏 / 全屏封面）

`skinCss()` 只能“隐藏/换肤”，改不了文字，所以下面几件在 JS 里做，统一挂在一个
`MutationObserver`（`document.documentElement`，childList+subtree，400ms 节流）上，
回调跑 `applyRenames()`（幂等，只在值变化时写）：

- **侧栏改名**：`SIDEBAR_RENAME` = `#community→FOLLOWING`、`#myFavoriteMusic→FAVORITES`、
  `#myFavorite→COLLECTION`；配套 CSS 加 `text-transform:uppercase` / `letter-spacing`，
  隐藏 `IconWrapper` 与心形装饰。分组标题「创建的歌单」由 `SIDEBAR_GROUP_RENAME` 改成
  `PLAYLISTS`（保留后面的数字），用 `replaceTextDeep()` 限定深度替换文本节点。
- **收藏按钮：只藏底栏**：用户要收藏专辑 / 歌曲，所以 `skinCss()` 里
  `[title="收藏"]` / `[title="取消收藏"]` / `.collect-btn` **全局都不隐藏**；
  `button:has(.cmd-icon-collect)` 与 `[title="收藏到歌单"]` 前面加了
  `[class*="DefaultBarWrapper"]` / `[class*="VinylPageBarWrapper"]` 限定，
  只在底栏生效（全屏条同理）。改收藏可见性时小心别把底栏限定去掉。
- **按文字隐藏**（站点无稳定类名）：`HIDE_TABS_RE`（评论/收藏者/已购专辑）、
  `HIDE_TAG_RE`（现在只藏「已购」；VIP / 音质 SQ 保留不藏，用户要求）。
  - `.cmd-tag` / `[class*="TagWrapper"]` 必须**全页**扫：底栏里的 VIP 在 `main` 之外，
    限定到 `main` 会漏（曾因此让底栏 VIP 重新出现）；`[class*="Tab"]` /
    `[class*="Title"]` 限定到 `#contentContainer` / `main`，且 `main` 侧排除
    `[class*="TitleCell"]`（每行曲目都是 TitleCell，量大且只含歌名）。
  - 这些 VIP 徽标的 class 是 `.cmd-tag...`，**不含 "VIP"**，`[class*="VIP"]` 盖不住，
    真正起作用的是 JS 的 `HIDE_TAG_RE`；`[class*="VIP"]` 已按审计删除。
- **已删的死选择器**（首页/我喜欢/专辑/全屏 4 页命中 0）：`red-star-comment-wrapper`、
  `IconComp`、`DidplayModeEntryStyle`、`VolumnSlider`/`VolumnThumb`、`likenumber`、
  `BasePlayButtonWrapper`、`TrianglePlayButtonWrapper`、`cmd-progress-track*`、`Comment`
  （大写）；全屏歌词类已改名，直接 `VinylPageLayoutContainer > :is(.display,.side,.center)`。
- **不能用 `TreeWalker`**（曾把页面卡死）；只用 `querySelectorAll` + 幂等写入。
- **进度条上的「高潮」标记点已隐藏**（用户要求）：站点在 `StyledSliderContainer` 里有一个
  `.dots` 容器，里面是 `.chorus-mark`（`ChorusMarkDot_c1xsqzfc`）；普通底栏
  （`slider-default`，即“外部页面”的底栏）与全屏底栏（`slider-vinyl`）各一个。
  `skinCss()` 里用 `html body .dots .chorus-mark, html body [class*="ChorusMark"]{display:none}`
  一并隐藏，**别把 `.dots` / 整个滑块隐藏**（那会把进度条本体也藏掉）。

**全屏封面**（逻辑在 `player.js`，CSS 在 `theme.js` 的 `skinCss()`）：
- 歌曲全屏封面 `VinylCoverContainer`、播客（声音）全屏封面 `VoiceCoverContainer`
  （内层是 `.cover`）。两者都做：居中、`min(56vh,56vw)`、静止、随底栏移动（底栏滑出 `-6vh`，
  隐藏回正）。JS 里 `COVER_SELECTOR` 同时选中两种封面，`IntersectionObserver` 逐个观察，
  任一可见即算全屏（`scheduleVinylActive`）。
- `.cover-area` 用 `position:fixed + 100vw/100vh`（祖先带 transform，`inset:0` 会算偏）；
  `VinylCoverContainer` 固定 `min(56vh,56vw)` + `translateY(-6vh)`。
- **背景 = 和普通页同一套 amlbg mesh**（v6.6.0 起，用户要求的）：把
  `CoverBackgroundContainer` / `StyledBackground` 设成透明，露出底层那个 `z-index:-1` 的
  canvas；再把压在它后面的普通页内容藏起来
  （`html.hush-vinyl-active [class*="should-hide-under-vinyl-mode"]{visibility:hidden}`——
  站点自己靠 `body.vinyl-mode` 做这件事，但那个类会被 hover 掉，所以按我们自己的类）。
  封面 / 底栏 / 进度条都还留着，不透明层只剩它们自己。
  **不要**再用旧的「封面放大 + `filter:blur(60px)`」方案（已删：`--hush-album-cover`、
  `updateAlbumBg()`、`clearAlbumBg()` 都不在了）。
- **站点自己那层全屏黑纱要摘掉**：`CoverBackgroundContainer > .mask`（`position:fixed`、
  `rgba(0,0,0,.25)`，普通页 `opacity:0`、全屏变 1）。它才是「全屏比非全屏灰」的元凶，
  `html.hush-vinyl-active [class*="CoverBackgroundContainer"] .mask{display:none}`。
- **两套颜色参数**（`applyBackdropTuning()`，用户要求「反过来」）：
  - 普通页：`saturationScale 1.15`、`brightness 1.0`、`blackScrim = clamp(0.56+lum*0.22, .56, .8)`
    —— 背景只当氛围，卡片/文字是主角；
  - 全屏：`saturationScale 1.9`、`brightness 1.02`、
    `blackScrim = clamp(0.28+chroma*0.36, .28, .62)` —— 浓、亮，跟封面拉开明度差；
    **几乎只看彩度**：大红大紫要多压（实测红封面 0.42 太炸、0.53 刚好），
    而黑白 / 白底封面必须少压（0.6 会变成一片中灰，0.32 才透得出那点暖色）。
  - `lum` / `chroma` 由 `artworkStats(img)`（16×16 canvas，一次 getImageData）算，
    换歌时更新，两边都跟着动。
- **全屏判定「进快退慢」**（`scheduleVinylActive` + `ensureVinylModeWatcher`）：
  进 —— 监听 `body` 的 `class`（站点一点小封面就同步挂 `vinyl-mode`），MutationObserver
  是 microtask，在下一帧画出来之前就把 `.hush-vinyl-active` 挂上，所以歌单序号 / 时间数字
  **不会先闪一下再消失**（`IntersectionObserver` 慢好几帧，这正是之前「数字残留一会儿」的原因）；
  退 —— `IntersectionObserver` 为准，延迟 300ms 再收，避开进/退场动画期间封面 `0×0` 的抖动。
- **退出全屏要用"交叉淡出"而不是硬切**（v6.6.4，用户反馈退出时有一段卡顿）：
  - 一检测到要退出（`scheduleVinylActive(false)`）就挂 `<html>.hush-vinyl-leaving`：
    普通页内容立刻 `visibility: visible`，并让 **`main[class*="right-container"]` 这一层**
    做 200ms opacity 淡入。只给这一层挂动画：给每个
    `[class*="should-hide-under-vinyl-mode"]` 都挂会造出好几层嵌套合成层，反而 55ms 一帧。
  - 同一个时刻调 `applyBackdropTuning(false)`：背景配色从"全屏档"用 rAF 插值到
    "普通页档"（`tweenBackdropParams`，280ms）。以前是等 300ms 后撤类那一瞬间硬换色，
    看起来像"退出后背景晚半秒才变暗"。
  - 300ms 后撤 `.hush-vinyl-active` 和 `.hush-vinyl-leaving`。
  - 实测（1592×909 headless，rAF 帧间隔）：退出过程最差帧 20–21ms；**把插件关掉、
    只用站点自己的全屏**做对照也是 30ms 一帧——所以剩下那一帧重绘是站点自己的，
    我们能做的是把它藏在淡出后面，而不是消灭它。

**全屏底栏自动隐藏**（`startHotZones()` + `skinCss()` 末尾规则）：
- 两个 `<html>` 类（**不要**用 `body.vinyl-mode`：鼠标移到左上角退出按钮时站点会摘掉它，
  一摘掉旧规则就全失效，底栏于是被“唤醒”）：
  - `hush-vinyl-active`：由 `scheduleVinylActive`（封面可见 = 全屏）维护；
  - `hush-vinyl-bar-show`：`mousemove`（rAF 节流）判断 `clientY >= innerHeight - 120`。
    （同一个 handler 还管普通底栏 / 侧边栏 / 顶栏，见「整页背景 / 自动隐藏的 chrome」。）
- 隐藏态：`VinylPageBarWrapper` 的 `.side` / `.middle button` /
  `.middle > div:not(:has([class*="Slider"]))` / `.right-side` 透明下移 + 背景透明；
  进度条 `StyledSliderContainer` 是底栏的**兄弟节点**（同在 `RowGap` 里），用
  `translateY(var(--hush-vinyl-bar-h, 80px))` 落到底部（`--hush-vinyl-bar-h` 由
  `updateVinylBarMetrics()` 量底栏高度写入）。
- `html.hush-vinyl-active footer [class*="DefaultBarWrapper"]{display:none}`：站点在 hover
  退出按钮时短暂退出 vinyl-mode，别让普通底栏冒出来。
- **封面居中动效**：底栏隐藏时 `VinylCoverContainer` 从 `translateY(-6vh)` 平滑移到
  `translateY(0)`（视口正中）；`html.hush-vinyl-active:not(.hush-vinyl-bar-show)` 选择器
  权重高于基础规则，两者都 `!important`。
- 站点自身空闲可能把整条底栏 `display:none`；用 `opacity/visibility:visible` 强制保留。
- **全屏顶栏（左上角「退出全屏纯享」按钮）直接隐藏**：`VinylPageContainer` 内 `.page-header`
  （绝对定位 top:0、h:72px）里面**只有**那个退出按钮（`.close > button`，图标
  `cmd-icon-unfold`），所以直接用 `html.hush-vinyl-active .page-header{display:none}` 整条藏掉，
  不再随鼠标滑出（旧的 `hush-vinyl-topbar-show` / `VINYL_TOP_ZONE` / 视口顶部唤醒逻辑已删）。
- **全屏时要能退得出来**（用户只要求隐藏按钮，不是把入口删干净）：站点自己**不处理 Esc**，
  底栏也没有其它退出按钮，所以 JS 里补了 `exitVinylFullscreen()`：全屏时按 Esc → 程序化点那个
  隐藏的站点按钮（`.page-header .close button` / `[title="退出全屏纯享"]`，`display:none`
  不影响 `click()` 触发 React 监听）；拿不到按钮就退而点底栏小封面
  `[class*="vinylImgCls"]`（站点自带的切换入口）。别当成“多余”删了。
- 开关关掉时 `stopVinylBarWatcher()` / `stopVinylObserver()` 移除监听与 `<html>` 上的 class。

## 材质 / 动效约定（v7.x，改观感先看这一节）

用户对「质感」的要求是**全站一套参数**，所以 `theme.js` 顶部定义了一组常量 + 一个生成器，
所有玻璃面都只用它们，**规则里不要再手抄数值**（历史上就是因为手抄出现了 14/16/20px 三种模糊、
0.42/0.55/0.58/0.66 四种浓度）：

- `GLASS_FILL` / `GLASS_TINT` / `GLASS_BLUR` / `GLASS_EDGE_COLOR` / `GLASS_EDGE` / `GLASS_ELEVATION` /
  `GLASS_SHADOW_LEFT`：底色、封面色淡染层、模糊、边线色、边线、浮层阴影、左侧抽屉阴影。
  底色 = `HUSH_THEME.background`（Omarchy 当前主题）+ `glassFillAlpha`，淡染 =
  `rgba(var(--hush-track-rgb), glassTintAlpha)`；三个 alpha 在 `omarchy-theme.js` 里，
  **颜色由 `theme-sync.sh` 生成、配方是 Hush 自己的设计参数**，两边分开。
- `glassRule(selectors, extra)`：玻璃声明块生成器。组件只报选择器，特殊需求（只要上边线、
  抽屉方向阴影、圆角）走 `extra`。**加新玻璃面就用它**，别复制五段声明。
- `SURFACE_SOFT`（`rgba(255,255,255,.12)`）：侧栏选中胶囊 / 主播放键底色共用。
- `TRACK_COLOR` / `TRACK_RGB`（`var(--hush-track-color, #fa2d48)` / `var(--hush-track-rgb, 250,45,72)`）：
  **强调色 = 当前封面色**。`backdrop.js` 的 `applyTrackColor()` 一次写两个格式：
  完整 `rgb()` 给填充，分量给 `rgba()`（token 表 / 玻璃淡染要拼透明度）。
  进度条、爱心、正在播放指示、音量条、浮层 `cmd-slider`、以及 `ACCENT_OVERRIDES` 里
  全部品牌色 token 都吃它 —— **换歌不需要重写样式表**，var() 自己重解析。
  黑白 / 淡彩封面往 `HUSH_THEME.accent` 混（`mixTowardThemeAccent`），否则按钮一片灰。
- `DRAWER_TIME` / `DRAWER_EASE` / `DRAWER_MOTION`：侧栏 / 普通底栏 / 顶栏三条抽屉的动效。
  **右侧播放列表不在此列**（见下）。
- 全屏相关的 `hush-vinyl-*` 规则一律**不用**玻璃（用户明确要求全屏底栏无玻璃/无模糊）。
- 网页背景**只有** amlbg 那一层 canvas：纸纹 / 水彩参数都试过、已按用户要求撤掉
  （"网页里面的不要修改"）。popup 的「水彩」是另一回事（见 popup 那条）。

**右侧播放列表（`cmd-sidesheet`）= 站点原生呈现**：位置、圆角、180ms 滑入/滑出、投影全交还站点，
我们只把 `.cmd-sidesheet-inner` 换成玻璃（`#page_pc_playlist` 上那层行内 `background` 压成透明）。
**不要**再加「鼠标靠右边缘自动弹出 / 离开自动收回」——做过，用户明确否掉了；
入口就是底栏那颗 list 按钮。

**热区只覆盖控件本身**（用户抱怨过「整条边都是判定区域」）：
- 顶栏：只在「返回键 ~ 搜索框右缘」这一段 + 顶部 12px 内才触发（`headerSpan()` 量出来的，
  用缓存避免每帧强制布局；缓存键是 `window.innerWidth`，**不要**再加 resize 监听）。
- 左侧栏：整条左边缘 12px（这个是用户认可的）。
- 右侧：**没有**热区（见上）。

**缩略图统一走 `imageThumbUrl(src, size)`**（`theme.js`，识 `thumbnail=` 与 `param=` 两种写法、
`data:/blob:/#` 直接原样返回）：底栏小封面用 200，amlbg 背景用 512。
以前 `ui.js` / `backdrop.js` 各写一份且行为不一致（`param=` 的封面会变成两个尺寸参数）。

**全屏判定的兜底**：`ensureVinylObserver()` 在「封面容器被整棵移除」（路由切走）时
必须补一次 `scheduleVinylActive(false)`，否则 `html.hush-vinyl-active` 会残留 ——
表现是正文 `visibility:hidden`、底栏消失、热区都唤不出来，只能刷新。

**顶栏滑入用 `top` 不用 `transform`**：搜索框的 `backdrop-filter` 是那一层的后代，
祖先跑 `transform` 动画时 Chrome 会把模糊推迟到动画结束才画（观感＝先透明、到位后突然变玻璃）。

## 整页背景 / 自动隐藏的 chrome（v6.3.0 起）

用户要的是 Apple Music 那种「背景是封面、chrome 平时躲起来」的观感。四块：

**整页背景（普通页 + 全屏）= amlbg 的 Apple Music 动画背景（v6.5.0 起）**
- 用户明确要求「不要自己造」，所以直接 vendor 了
  [amlbg](https://github.com/nurislamaibekuly/amlbg)（AGPL-3.0）：
  `src/vendor/amlbg.js` 是用 esbuild 打好的**单文件 IIFE**（全局名 `AMLbg`，
  content script 不能用 ES module），`src/vendor/amlbg.LICENSE` 是它的许可证全文。
  **不要手改这个文件**；要改就去改上游源码，再按文件头注释里的 esbuild 命令重新构建。
  因为 AGPL，这个 vendor 文件（以及它的衍生修改）是 AGPL-3.0，仓库其余部分仍是 MIT。
- 它为什么值得 vendor：Apple web 版（反编译结论，见
  [aadishv 的文章](https://www.aadishv.dev/music)）根本不是「提几个主色画渐变」，
  而是把封面复制成 4 层（125% / 80% / 50% / 25% 视口宽）、各自旋转/公转，
  再叠 twist 扭曲 + 高斯 bloom + 饱和度 ×2.75，**15fps、low-power** 在 GPU 上跑。
  amlbg 就是这个效果 + pinch mesh + color grade + crossfade + ordered dither 的 WebGL2 复刻。
- 我们只负责接线（`startBackdrop()` / `updateBackdropCover()` / `stopBackdrop()`）：
  1. `ensureBackdropHost()` 建 `<div id="hush-backdrop">` + 一个 canvas（`fixed; inset:0; z-index:-1`）；
  2. 换歌 → `setCover(img)`：封面取 `BACKDROP_COVER_SELECTOR`（底栏 40×40 缩略图最稳），
     `coverThumbUrl()` 换成 **512y512**（几十 KB）后由**我们自己 `new Image()` + `crossOrigin`**
     加载 —— amlbg 内部会 canvas 读像素做调色板，页面里那张 img 跨域无 CORS 会 taint canvas。
     加载带 8s 超时，失败不记住 URL（下次还能重试）；
  3. 参数（v7.3.0，常量都在 `backdrop.js` 文件头）：`renderScale 0.85`、`framesPerSecond 60`、
     `speed 1.35`、`motion 'exciting'`（颜色参数见 `applyBackdropTuning`）
     ；
     颜色是**普通页 / 全屏两套**，见上面「两套颜色参数」；
     ⚠ `motion:'auto'` 时 amlbg 用 `isBehindLyrics`（我们没设 = false）→ `pinchMix` 恒 0 →
     顶点着色器 `mix(base, warped, 0)`，**warp/pinch 整个是关的**，只剩 70/90/120 秒一圈的自转
     （v7.1.0 及之前就是这样，用户感觉「流动很慢」的根因）。`'exciting'` 才打开 pinch，
     而且 landscape 下 bloom 半径从 160 降到 120（更便宜）；
  4. **播放联动**（`startPlaybackSync()`）：在播 → 流动，暂停 → `pause()` 冻结。
     状态判定分三级：`<audio>/<video>.paused` → 播/暂停按钮图标（`cmd-icon-pause` ⇄ `cmd-icon-play`）
     → 拿不准就当在播。监听是媒体事件捕获阶段 + 按钮 MutationObserver + 1.5s 慢轮询
     （SPA 换 DOM 后会重新绑定）。冻结时换歌**不换画面**（crossfade 停在中途会是鬼影），
     存在 `pendingCoverImg` 里，恢复播放时一起换；`resize` / 重新可见时补一次 `renderOnce(0)`
     （画布尺寸变了会被清空）。全屏时照样冻结 —— 背景暂停不会变黑（最后一帧留在合成层里），
     `shot-frozen` 实测过；只有关掉开关才 `destroy()` 并移除 host。
- **`skinCss()` 是模板字符串**：写注释时别用反引号，会把字符串提前截断，
  结果 `skinCss()` 变成 `NaN`、整张样式表只剩几百字节（曾经踩过：页面看着"半残"，
  所有 `html.hush-vinyl-active` 规则失效）。改完用
  `node -e` 量一下 `skinCss()` 的长度（v7.2.0 约 **28.8k**，且里面不该有反引号）。
- 性能（在用户机器实测：Iris Xe / 2560×1440@180Hz，`EXT_disjoint_timer_query_webgl2`）：
  这套量级的管线 **≈1–3ms/帧**，与帧率无关（像素量决定）——30fps 约 6% GPU 时间、
  60fps 约 12%；所以 60fps 时把 `renderScale` 降到 0.85（像素 −28%）≈ 原来 30fps 的 1.4 倍，
  整层本来就是糊的，肉眼看不出来。暂停冻结 = 0。
  另一笔账：`backdrop-filter` 的玻璃背后是每帧都在变的 canvas，Chrome 每帧都要重模糊
  玻璃区域（整条底栏≈3200×156 device px），30→60 一样翻倍；要再省就把 `GLASS_BLUR` 降半径，
  别在别处另加一层。
  真正的成本不在 shader，而在「别把整页做成半透明再让它每帧重合成」——
  所以卡片/侧栏保持不透明，canvas 单独一层。
- **不要再**回去用下面这些已被否决的方案：站点自带主色
  （`#VINYL_COVER_ELEMENT_ID` 的内联渐变，本质是近似平均色，发闷发灰）、
  封面全屏 `filter: blur()`、自己 k-means 提 3 色再打 3 个径向渐变（"黑底射灯"，不像 Apple）。

## Omarchy 主题 / 玻璃 / 强调色（v7.2.0）

- `src/netease/omarchy-theme.js` = `HUSH_THEME`（`background` / `foreground` / `accent` + 三个玻璃 alpha）。
  **颜色是生成物**：`theme-sync.sh` 读 `~/.local/state/omarchy/current/theme/colors.toml` +
  `theme.name` 写回去，`pack.sh` 打包前自动跑一次；仓库里提交的是 Catppuccin Macchiato 兜底。
  扩展读不了本地文件（内容脚本无文件权限），所以只能在打包时烤进来 —— 不要试
  「运行时读主题」这条路（已否决）。
- 玻璃三件套：`GLASS_FILL`（主题底色 .50）+ `GLASS_TINT`（封面色 .10）/ `GLASS_EDGE`（前景色 .12）。
  用户要「不要黑玻璃」+「封面色染色但不要太浓」→ 浓度全在 `omarchy-theme.js` 的三个 alpha 里，
  改一处全站一致；玻璃背后是 `#000` 页面 + mesh，所以底色必须比原来亮，别再改回 `rgba(18,18,20,.55)`。
- 强调色 = 封面色（`TRACK_COLOR` / `TRACK_RGB`）。主界面品牌色 token（`ACCENT_OVERRIDES`）
  全部吃 `var(--hush-track-rgb)`，包括播放列表浮层、tab 下划线、列表徽标；**语义色不动**。
- popup 的材质（用户原话：「每个按钮实际都反映了自己的功能」）：先给站点**默认**的样子，
  打开后换成我们的处理 —— 网易云 关 = 白底 + 红 logo / 开 = **平面彩色底图 +
  纯白单色 logo（无玻璃、无模糊、无投影）**；HN 关 = 橙底 + 白 logo / 开 = **黑底 + 橙 logo**。
  开关动画：两层结构 `.paint`（颜料）+ `.glyph`（logo），就是**整体淡入淡出** ——
  颜料 `opacity`（`--t-fade` 0.28s）+ logo 交叉淡入/fill 变色（`--t-ink` 0.24s）+ 缩放（`--t-pop` 0.34s）。
  已试过并否掉的方案，别回头：`clip-path: circle()`（硬边脉冲圆）、
  羽化遮罩 + `mask-size` 伸缩（收不干净 / 观感怪）、logo 的遮罩「从中心融出来」。
  被用户否掉的方案，别再回去：亮蓝 logo、铬银/金属渐变（「土」）、
  径向色块那种彩色（「奇怪」）、把底图压亮的玻璃（「压得有点亮」）、
  形状玻璃 logo / 玻璃圆盘 + 音符（「处理得不对」）、两种状态 logo 尺寸不一致。
- 网易云磁贴的 logo 是官方那条（Simple Icons `neteasecloudmusic`，CC0）：
  off = 白底 + 红色实心整块；on = **平面彩色底图 + 纯白整块 logo**（玻璃方案已否）。
  **别换回圆润的「♪」**，也别把圆盘单独拆出来做玻璃盘（用户说过「处理得不对」）。
  **不要给 popup 加设置项** —— 用户明确要「两个大按钮」的极简哲学，
  所以帧率 / 流动 / 冻结 / 淡染全部写死在代码常量里，不给开关。
- 图标：源文件是 `tools/icons/icon.svg`（`src/icons/` 只放产物 png）。
  `Pictures/TheBlueOne_Mac.png` 的方形裁切 + 一层亮蓝玻璃，**不放字母标记**。
  重新生成一律用 `./tools/gen-icons.sh`：48/128 用完整源，16/32 走简化分支
  （去斜光带/镜面/内圈、外圈加粗到 6 单位）—— 小尺寸不是把大图缩下去。
  manifest 里 `icons` 与 `action.default_icon` 都要覆盖 16/32/48/128。

**侧边栏 = 悬浮抽屉**（`hush-sidebar-show`）
- 站点布局：`#contentContainer`（202px，绝对定位）套在一个
  `div:has(> #contentContainer)`（204px，宽度来自内联 CSS 变量）里，
  旁边还有个 204px 的 `[class*="normalResizeHandler"]` 占位。**只把占位 display:none
  不够**，内容不会变宽 —— 必须把那个父容器 `width:0 !important`（用 `:has()` 选，
  不要用哈希类名）。父容器 0 宽后 `flex:1` 的 `RightContainer` 自然满宽。
- `#contentContainer` 改 `position:fixed` 当抽屉：`translateX(-104%)` 收起、
  `translateX(0)` 滑出，`z-index:900`，磨砂近黑底 + 右侧阴影。
- 底色与模糊一律来自 `GLASS_*` / `glassRule()`（Omarchy 主题色 + 封面色淡染），
  不要在这里另写浓度。

**顶栏（返回 + 搜索）= 悬浮条**（`hush-header-show`）
- 结构：`div:has(> [class*="HeaderRow"])`，高 72px，是 `RightContainer`（flex column）
  的第一个 flex item，下面是 `flex:1` 的滚动区。把它改 `position:fixed` 后滚动区自动
  撑满全高 —— 收起时**布局真的上移**（不是只视觉隐藏），这点用户明确要求过。
- 收起态 `translateY(-100%)`；在搜索框里打字时强制显示
  （`document.activeElement.closest('[class*="HeaderRow"]')`）。
- 侧边栏展开时顶栏让位，否则左上角的返回键/搜索框会压在侧栏栏目名上。

**普通底栏 = 自动收起**（`hush-bar-show`）
- `footer [class*="DefaultBarWrapper"]` 收起态 `translateY(110%) + opacity:0 +
  pointer-events:none`；`footer` 本身是 `position:fixed`，所以不占布局。
- 拖动进度条期间（`e.buttons !== 0`）不要收起。

**歌单 / 专辑页的「粘性操作条」**：滚下去时站点会 `position:fixed` 浮出一条
`[class*="StickyOper"]`（标题 + 播放 / ... ），用户不要 —— `display:none` 整条藏掉。
页头本身（不滚动时的标题）照旧保留，**别把 HeaderRow 一起藏了**。

热区常量都在 `src/netease/player.js` 的 `startHotZones()` 附近：`SIDEBAR_EDGE=12` /
`SIDEBAR_HOLD=210` / `HEADER_EDGE=12` / `HEADER_HOLD=80` / `BAR_ZONE=96` /
`VINYL_BAR_ZONE=120`。默认全部收起（CSS 用 `html:not(.xxx)`），鼠标离开窗口
（`mouseleave`）时 `hideChrome()` 全收起。全屏（`hush-vinyl-active`）时侧栏 / 顶栏 /
普通底栏都不参与。

**进度条颜色 = 歌曲色（两边同一个值，v6.6.5 起）**：站点自己的做法（反编译
`hybrid/app.js` 确认）是——
- 全屏底栏 `.slider-vinyl` 内联 `--track-color: linear-gradient(90deg, rgba(歌曲色,.1), 歌曲色)`，
  也就是用户不喜欢的「前端透明」；
- 普通底栏 `.slider-default` 根本不用歌曲色，内联的是固定的
  `linear-gradient(270deg, var(--colorSecondary1_2) …, var(--colorSecondary1_1))`
  （= 我们的 Apple 红）。

用户要**两边都跟着封面变色、且都不要前端透明**，所以现在：
- `src/netease/backdrop.js` 的 `artworkTrackColor(img)` 从封面（我们自己 crossOrigin
  加载的那张 512 缩略图，页面里的 `<img>` 没有 CORS，画进 canvas 会 taint）采一个实色：
  近白 / 近黑像素丢掉，色相做饱和度加权圆平均，S ×1.2（上限 .78）、L 固定 .56；
  纯黑白封面回落平均色。结果由 `applyTrackColor()` 写到 `<html>` 的
  `--hush-track-color`，**换歌即变**（跟着封面 `src` 的 MutationObserver 走）。
- `skinCss()` 里所有 `[class*="StyledSliderContainer"] .track` 都吃
  `background: var(--hush-track-color, 强调色) !important` + `opacity:1 !important`
  （站点给 `.track` 设了 0.7 透明度，一起去掉才是实色）。**不要**再按
  `.slider-vinyl` / `.slider-default` 分成两套颜色。
- 未播 / 缓冲部分：普通底栏仍是白色半透明（`::before` .3 / `.cache` .15）；
  全屏底栏保持站点自己的深色（叠在背景 canvas 上不抢眼）。滑块小圆点两边都白。
- 颜色采样不依赖 amlbg：`updateBackdropCover()` 先 `applyTrackColor()` 再判断
  `backdrop`，WebGL2 起不来时进度条照样变色；`startBackdrop()` 失败也会补跑一次。
  关掉开关时 `stopBackdrop()` 里 `clearTrackColor()` 摘掉变量。

## 网易云：键盘控制（`src/netease/player.js`）

- 快捷键：**↓ 播放 / 暂停**，**← 上一首**，**→ 下一首**，全屏时 **Esc 退出全屏**
  （不处理带修饰键的方向键）。
- 不用站点内部 store（content script 在隔离世界访问不到），而是**点站点自己的控制按钮**；
  用的都是稳定标识，不是哈希类名：
  - 播放/暂停：`button.play-pause-btn`（站点自己的 id 是 `#btn_pc_minibar_play`；
    普通底栏与全屏底栏**共用同一个 id**，所以不能只用 `querySelector`）；
  - 上一首 / 下一首：图标库类名 `.cmd-icon-pre` / `.cmd-icon-next`（取 `.closest('button')`）。
- 两套底栏可能同时在 DOM 里（全屏时普通底栏被 CSS 隐藏但节点还在），
  `pickPlayerButton()` 用 `getBoundingClientRect()` 过滤掉 `display:none` / 零尺寸的那套，
  并按 `html.hush-vinyl-active` 优先选全屏底栏。**不看 opacity**：全屏底栏平时
  `opacity:0` 隐藏（鼠标靠近底部才滑出），但方向键应该照样能用。
- `keydown` 挂在 `window` 的**捕获阶段**并 `preventDefault + stopPropagation`，
  避免站点自己的快捷键再执行一次；`e.repeat` 直接忽略（按住不放不连跳）。
- 焦点在 `input / textarea / select / contenteditable` 里时**不劫持**方向键
  （搜索框里方向键要能移动光标）。
- 与网易云开关同一个开关：`enable()` 里 `startKeyboard()`，`disable()` 里 `stopKeyboard()`；
  找不到控制按钮（没播歌 / 底栏没挂载）时什么都不做，也不 `preventDefault`。
- `PLAYER_KEYS` 里 `Escape → 'exitVinyl'`，由 `triggerPlayerAction()` 转给
  `exitVinylFullscreen()`；不在全屏态时返回 `false`，Esc 交给站点（关菜单之类）。

## 插件失灵时的工作流

网易云：

1. 让用户在**已登录**的 WebPlayer 页面 F12 → Console，
   运行 `tools/diagnose.js`，把输出贴回来。
2. 根据输出确认真实 DOM：栏目 ID 是否还在、类名前缀是否变了。
3. 修改 `src/netease/theme.js` 里的 `skinCss()` 模板字符串。
4. 升 `src/manifest.json` 的 version（如 3.0.0 → 3.1.0）。
5. 重新打包（见下），覆盖根目录 `hush.crx`，git 提交并推送。
6. 提醒用户：刷新页面即可（同扩展 ID，拖入新 CRX 直接覆盖，不用先删旧版）。

## 打包命令

直接运行 `./pack.sh`（等同下面手动命令 + 扩展 ID 校验 + 生成 hush.zip）。

```bash
cd hush
# 注意：如果有正在运行的 chromium 实例，不带 --user-data-dir 的调用会被转发给已有实例
# 而静默什么都不做；所以打包时最好用独立的 user-data-dir。
chromium --user-data-dir=/tmp/cr-pack-profile --no-first-run --no-default-browser-check \
  --pack-extension=$PWD/src --pack-extension-key=${HUSH_KEY:-$HOME/.local/share/hush/hush.pem}
mv src.crx hush.crx
# 可选的“加载已解压扩展”备用包
rm -f hush.zip && (cd src && zip -qr ../hush.zip .)
```

- 必须用 `--pack-extension-key` 指定签名私钥（`$HUSH_KEY` 或
  `~/.local/share/hush/hush.pem`；仓库里的 `keys/` 已被 .gitignore），
  否则每次生成新密钥 → 扩展 ID 变化 → 用户得删旧重装。
  当前扩展 ID：`jndhkadbocnhdlfpidbcckjboegmhpkp`（由 `~/.local/share/hush/hush.pem` 固定，
  换私钥才会变；版本号只看 manifest）。
  `pack.sh` 里的 `EXPECTED_ID` 必须与私钥一致，换私钥就同步改它 + README 里的 ID。
  验证方式：解析 CRX3 头里 `sha256_with_rsa.public_key`，其 SHA256 前 16 字节按
  `a`+nibble 映射即得 ID；新包与旧包应一致。
- 注意 `src/` 目录内不要残留 .pem 文件，否则报"包含密钥文件"错误。
- 产物 `src.crx` 出现在 **src/ 的同级**（即 `hush/` 目录里），改名成 `hush.crx` 供本地
  拖拽安装；**crx/zip 不入库**（见 `.gitignore`），只提交源码。
  用户是本机手动装的：把 `hush.crx` 拷到一个好找的地方（例如 `~/Downloads/hush-<版本>.crx`），
  在 `chrome://extensions` 把文件拖进去就会覆盖升级（同一个扩展 ID）。
  别再折腾 Chromium 的“外部扩展”通道（`External Extensions/*.json`）—— 试过，不生效。

## 约束

- 保持极简：popup 就是垂直堆叠的无文字 ON/OFF 磁贴，撑满整个 popup、相邻磁贴间 1px 细线分割，靠颜色区分功能；加新站点时追加一个 .tile 即可
  （红=网易云，橙=HN），别加文字、别加复选框列表；按钮里的 SVG 图标只是标识，不算文字。
- 状态存储：`chrome.storage.sync`，两个独立 key，格式都是 `{ enabled: true|false }`：
  - 网易云：`netease-hider-enabled`（深色主题 + 全屏精简 + 方向键控制由同一个开关统一控制，
    不要单独加开关）；
  - Hacker News：`hn-hider-enabled`。
- 只管这两个站点：**不要再往这里加 Systems Approach 或任何在线书 / 阅读器功能**，那些在
  `~/Projects/learn`（Learn 扩展，扩展 ID 不同、存储 key 也不同）。
- 不做自动跳转 / 模拟点击（用户明确不要，别加回来）。方向键控制是用户明确要的例外，
  但同样只点播放控制键，不做别的；Esc 退出全屏是另一个例外（只点那个被隐藏的退出按钮）。
- 不要用 TreeWalker 全页遍历文本节点（曾把页面卡死）。
