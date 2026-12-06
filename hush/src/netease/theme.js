// Hush — 主题层
// 色板 / design tokens / 皮肤样式表 / 深浅色切换。
// 只被 boot.js 的 enable() / disable() 驱动；其他文件只用这里的常量和 helper。

// Hush — Netease Content Script
//
// 由 popup 的单个 ON/OFF 开关统一控制，做五类事：
//   1) 换肤：站点自带 design token 主题系统（~80 个 token，dark 场景）。
//      页面脚本执行前先把 localStorage.currentTheme 写成 "dark"（避免闪白），
//      再用 <style>!important 把 token 盖成 Apple Music 深色（色板见下面的常量）。
//      全屏页会在容器上重定义整套 token，所以主题规则的选择器里并上了那个容器。
//   2) 隐藏用不到的 UI（侧栏栏目 / logo / 右上角账户区 / 评论 / 已购徽标 /
//      进度条上的「高潮」小圆点；收藏只在底栏隐藏，VIP 与音质标识保留）
//   3) 中文 UI → 英文（侧栏栏目、页面 tab、表头、搜索页前缀…）；站点是 SPA，
//      重渲染后由 MutationObserver 节流重跑
//   4) 整页背景 = 封面驱动的 Apple Music 动画 mesh（vendor/amlbg.js，WebGL2）：
//      普通页和全屏播放页共用同一张 canvas
//   5) 布局与交互：侧栏 / 顶栏 / 底栏收进屏幕边缘的「热区」自动显隐、全屏只留
//      居中封面、方向键控制播放、Esc 退出全屏
//
// 约定：不动会随构建变化的哈希类名，只用稳定 ID / 未混淆语义类名 / 前缀属性选择器。

// ─────────────────────────────────────────────────────────────
// 主题色板
// ─────────────────────────────────────────────────────────────
// Apple Music 深色模式：#000 底 + 近黑面 + 品牌红 #fa2d48
const BG_BASE = '#000000'; // 页面主背景（纯黑）
const BG_SURFACE = '#1c1c1e'; // 卡片 / 弹窗 / 底部播放栏
const BG_ELEVATED = '#2c2c2e'; // 菜单 / 浮层 / 侧滑面板
const BG_TOOLTIP = '#3a3a3c';

// Apple Music 红 #fa2d48（现在只是「还没采到封面色」时的兜底）
const ACCENT_HEX = '#fa2d48';
const ACCENT_FILL = '250, 45, 72'; // #fa2d48 的 rgba 分片（兜底用）
const ACCENT_TEXT_ON_FILL = '#ffffff'; // 强调色底上用白字

// 强调色现在全站都走「当前歌曲封面色」：backdrop.js 采样后写到 <html> 上
//   --hush-track-color : rgb(r, g, b)   （填充 / 进度条 / 图标）
//   --hush-track-rgb   : "r, g, b"      （要给 rgba() 拼透明度的地方）
// 因为 token 表里塞的是 var()，换歌时不用重写样式表，浏览器自己重解析。
// 还没采到色（首帧 / 封面加载失败 / 黑白封面）才回落到 Apple 红。
const TRACK_COLOR = `var(--hush-track-color, ${ACCENT_HEX})`;
const TRACK_RGB = `var(--hush-track-rgb, ${ACCENT_FILL})`;

// ── 毛玻璃（v7.2.0）：全局只有这一套参数 ──
// 用户要求「各个地方的毛玻璃质感参数要一致」，所以这里定四件套（底色 / 模糊 / 高光边 /
// 浮起阴影），下面所有玻璃面 —— 侧栏、底栏、搜索框、建议栏、菜单、弹窗、播放列表、
// 返回键、玻璃按钮 —— 全部引用这几个常量，**不要在规则里再写一次性数值**。
//
// v7.2.0：底色不再是「近黑」，改成 Omarchy 当前主题的 background（omarchy-theme.js），
// 再叠一层极淡的「当前歌曲封面色」平涂 —— 于是玻璃看起来是主题色的玻璃，
// 而不是一块黑玻璃，还会随封面微微变色（浓度在 omarchy-theme.js 里调，别在这里写死）。
// 仍然只有一层 backdrop-filter：不加第二层、不加 SVG 噪声，开销最低。
// 全屏底栏不用玻璃（用户明确要求），所以玻璃规则都限定在非全屏。
const GLASS_FILL = `rgba(${hexToRgbParts(HUSH_THEME.background)}, ${HUSH_THEME.glassFillAlpha})`;
const GLASS_TINT = `rgba(${TRACK_RGB}, ${HUSH_THEME.glassTintAlpha})`;
const GLASS_BLUR = 'blur(20px) saturate(1.12)'; // 统一的模糊（+ 一点提饱和）
const GLASS_EDGE_COLOR = `rgba(${hexToRgbParts(HUSH_THEME.foreground)}, ${HUSH_THEME.glassEdgeAlpha})`;
const GLASS_EDGE = '1px solid ' + GLASS_EDGE_COLOR; // 统一的 1px 高光边
// 浮层阴影带一点主题蓝，比纯黑更贴玻璃；左侧抽屉同理
const GLASS_ELEVATION = `0 18px 48px rgba(${hexToRgbParts(HUSH_THEME.background)}, 0.62)`;
const GLASS_SHADOW_LEFT = `18px 0 48px rgba(${hexToRgbParts(HUSH_THEME.background)}, 0.62)`;
// 半透白：侧栏选中胶囊 / 主播放键底色共用一个值
const SURFACE_SOFT = 'rgba(255, 255, 255, 0.12)';

// ── 动效：侧栏 / 普通底栏 / 顶栏三条抽屉共用这一套曲线 + 时长 ──
// 右侧播放列表用站点自己的 180ms 滑入 / 滑出，我们只改材质。
const DRAWER_TIME = '0.32s';
const DRAWER_EASE = 'cubic-bezier(0.2, 0.7, 0.2, 1)';
const DRAWER_MOTION = `${DRAWER_TIME} ${DRAWER_EASE}`;

// 毛玻璃组件共用同一个声明块：组件只报选择器，质感参数一律来自上面那组常量，
// 新增玻璃面时不要再手抄一遍数值（否则就会出现「有的 14px、有的 20px」那种不一致）。
// 底色是一层实色 + 一层「封面色淡染」平涂：淡染的 alpha 为 0 时它就是透明，
// 所以关掉淡染不需要改任何选择器（改 omarchy-theme.js 的 glassTintAlpha 即可）。
function glassRule(selectors, extra) {
  return `${selectors} {
    background-color: ${GLASS_FILL} !important;
    background-image: linear-gradient(${GLASS_TINT}, ${GLASS_TINT}) !important;
    backdrop-filter: ${GLASS_BLUR} !important;
    -webkit-backdrop-filter: ${GLASS_BLUR} !important;
    border: ${GLASS_EDGE} !important;
    ${extra || ''}
  }`;
}

let skinCssCache = '';

// 惰性构造：开关是关的页面永远不该为这张 40KB+ 的样式表付构建成本（原来在脚本求值时就拼好了）。
function skinCss() {
  if (skinCssCache) return skinCssCache;
  skinCssCache = `
  /* ══════════════════════════════════════════════════════════════
   * Hush · 网易云 WebPlayer 定制皮肤
   * 内容：① 隐藏 / 换肤 ② 布局外科手术（侧栏 / 顶栏 / 底栏收进热区）
   *       ③ 全屏播放页精简 ④ 背景 canvas 宿主
   * 选择器优先级：稳定 ID > 未混淆语义类名 > 前缀属性选择器
   * ⚠ 这是模板字符串：注释里不能出现反引号，否则字符串会被提前截断
   * ══════════════════════════════════════════════════════════════ */

  /* ── 字体：全站浏览器默认 sans-serif（站点写死的字体栈 + dolphin 数字字体都换掉） ── */
  html body,
  html body * {
    font-family: sans-serif !important;
  }

  /* ── 隐藏用不到的站点 UI ──
     侧栏栏目：#recommend 推荐 / #choice 精选 / #audio 播客 / #privateFm 漫游 /
     #historyPlaylist 最近播放 / #myAudio 我的播客（保留 #community #myFavoriteMusic #myFavorite）
     左上角 logo：#topArea；右上角账户条 div[class^="Bar_"] + 消息/设置/换肤 */
  #recommend,
  #choice,
  #audio,
  #privateFm,
  #historyPlaylist,
  #myAudio,
  #topArea,
  div[class^="Bar_"],
  .MiniModeIconBar_m1jn0mly,
  [title="消息中心"],
  [title="设置"],
  [title="换肤"] {
    display: none !important;
  }
  /* 隐藏 logo 后收掉它预留的整条高度，避免下方空一块 */
  #contentContainer > div:has(> #topArea) {
    height: 0 !important;
    min-height: 0 !important;
  }

  /* ── 侧边栏：毛玻璃（覆盖在内容上的抽屉，见下面「悬浮抽屉」那段） ── */
  ${glassRule('html body #contentContainer', 'border: 0 !important;')}
  [class*="LeftScrollContainer"] {
    background: transparent !important;
  }
  /* 三个栏目：去掉前面的图标；「喜欢」后面那个心形装饰也去掉 */
  #community [class*="IconWrapper"],
  #myFavoriteMusic [class*="IconWrapper"],
  #myFavorite [class*="IconWrapper"],
  #myFavoriteMusic [class*="heartBeat"],
  #myFavoriteMusic [class*="HeartBeat"] {
    display: none !important;
  }
  /* 栏目标题：Apple Music 风格 Title Case + 加粗 */
  #community [class*="Title"],
  #myFavoriteMusic [class*="Title"],
  #myFavorite [class*="Title"] {
    font-weight: 600 !important;
  }

  /* ── 普通页面：整页背景 = Apple Music 式动画 mesh（amlbg，WebGL2）──
     Apple 的 web 版做法（反编译结论，也是 amlbg 的复刻）：把封面复制成几层、
     叠 twist 扭曲 + 高斯 bloom + 拉饱和度，全在 GPU 上、15fps 跑。
     这里直接把 amlbg 塞进一个 fixed canvas 当最底层（vendor/amlbg.js），
     JS 只负责「换封面 / 开关」，自己不再造背景效果。
     canvas 自带暗压（blackScrim），正文可读性不靠额外蒙版；
     页面的黑底与专辑页内联渐变都让开（见下一条规则），露出这层。 */
  html {
    background: #08080a !important;
  }
  html body {
    background: transparent !important;
  }
  #hush-backdrop {
    position: fixed;
    inset: 0;
    z-index: -1;
    overflow: hidden;
    pointer-events: none;
    opacity: 0;
    transition: opacity 0.6s ease;
  }
  #hush-backdrop.hush-on {
    opacity: 1;
  }
  #hush-backdrop canvas {
    display: block;
    width: 100%;
    height: 100%;
  }
  /* 页面自己的黑底（StyledBackground）和专辑页的内联渐变都让开，露出 mesh */
  html:not(.hush-vinyl-active) body [class*="StyledBackground"],
  html:not(.hush-vinyl-active) body [class*="CoverBackgroundContainer"] {
    background: transparent !important;
    background-image: none !important;
  }
  /* ── 搜索框：毛玻璃 + 反白字（站点默认透明底 + 粉紫渐变环） ── */
  ${glassRule('html body .searchbox.searchbox')}
  /* 搜索建议框：用户不要（没用），整块不显示 —— 按「里面装着 SearchResults」精确命中，
     别把底栏菜单 / 歌单菜单这些同样是 Popover 的浮层一起藏了。 */
  html body [class*="PopoverWrapper"]:has([class*="SearchResults"]),
  html body .cmd-popover-wrapper:has([class*="SearchResults"]) {
    display: none !important;
  }
  html body .searchbox.searchbox::after {
    background: none !important;
  }
  html body .searchbox.searchbox input {
    background-color: transparent !important;
    color: #ffffff !important;
    caret-color: #ffffff !important;
  }
  /* 搜索框里的放大镜整块摘掉（用户不要）：它是 .cmd-input-prefix 里的「搜索」主按钮，
     藏掉后把输入框的左内边距补回 12px，Enter 照样能搜索。 */
  html body .searchbox.searchbox .cmd-input-prefix {
    display: none !important;
  }
  html body .searchbox.searchbox .cmd-input {
    padding-left: 12px !important;
  }
  html body .searchbox.searchbox input::placeholder {
    color: rgba(255, 255, 255, 0.4) !important;
  }
  html body .searchbox.searchbox .icon {
    color: rgba(255, 255, 255, 0.45) !important;
  }

  /* ── 按钮：全部去渐变；实心主按钮用强调色前景 ── */
  html body button,
  html body [class*="cmd-button"] {
    background-image: none !important;
  }

  /* ════════════════════════════════════════════════════════════
   * 毛玻璃浮层（非全屏）
   * 站点自己的组件已经用 --colorFunction* 当底，但我们的 token 是不透明的近黑
   * （BG_SURFACE / BG_ELEVATED），一盖就把站点原生的半透 + blur 吃掉了。
   * 这里统一把「盖在内容上的层」改回半透 + 一层 blur：
   *   搜索建议 / 下拉菜单（cmd-popover）、右键菜单（StyledMenu）、
   *   新建议弹窗（cmd-modal-content）、播放列表侧栏（cmd-sidesheet-inner）。
   * 注意：底栏和全屏底栏不在这里，见下面各自那一段。
   * ════════════════════════════════════════════════════════════ */
  /* 下拉 / 右键菜单 */
  ${glassRule(
    'html body [class*="PopoverWrapper"], html body .cmd-popover-wrapper, html body .cmd-dropdown-wrapper, html body .cmd-dropdown, html body .cmd-popover',
    'border-radius: 12px !important; box-shadow: ' + GLASS_ELEVATION + ' !important;'
  )}
  /* 菜单（底栏「添加到歌单」、「更多」那些） */
  ${glassRule('html body [class*="StyledMenu"]', 'box-shadow: ' + GLASS_ELEVATION + ' !important;')}
  /* 新建歌单 / 确认框这类居中弹窗 */
  ${glassRule('html body .cmd-modal-content', 'box-shadow: ' + GLASS_ELEVATION + ' !important;')}
  /* 弹窗里的输入框：同一套底色 + 高光边（它下面已经是玻璃，再叠 blur 没意义） */
  html body .cmd-modal-content .cmd-input-wrapper,
  html body .cmd-modal-content input,
  html body .cmd-modal-content textarea {
    background-color: ${GLASS_FILL} !important;
    border: ${GLASS_EDGE} !important;
  }
  /* 播放列表侧栏（cmd-sidesheet）：站点自己就是「半透 + blur(160px)」的玻璃，
     但 #page_pc_playlist 上有一层行内 background: var(--colorFunction17) 把它盖死了。
     行内样式没有 !important，直接压成透明，露出下面那层玻璃。
     blur 160px 太贵，换成和全局一致的一层 20px。 */
  html body #page_pc_playlist {
    background: transparent !important;
  }
  ${glassRule('html body .cmd-sidesheet-inner')}
  /* 播放列表侧栏的「呈现方式」完全交还站点：贴右边、自己的 12px 左圆角、
     自己的 180ms 滑入 / 滑出动画、自己的投影，我们只改材质（玻璃），
     不调位置、不改圆角、不覆盖动画。 */

  /* ── 播放列表浮层头部的小按钮（收藏全部 / 清空 / 定位当前歌曲 …）：
     站点是裸图标按钮，这里给它们同一套玻璃小胶囊，和其它玻璃面一致。 ── */
  ${glassRule('html body [class*="cmd-sidesheet-header"] button', 'border-radius: 8px !important;')}

  /* ── 顶栏返回键：也做成玻璃小按钮（站点平时是描边、hover 才上底色） ── */
  ${glassRule('html body [class*="HistoryIconBackground"]')}
  /* hover 只提亮，不换材质（保持同一套质感参数） */
  html body [class*="HistoryIconBackground"]:hover {
    filter: brightness(1.35) !important;
  }

  /* ── 顶栏：返回键 + 搜索框整体居中（不再贴左边） ──
     HeaderRow 是 grid，列宽写死（28 8 258 8 36 20 …），所以直接把这两个脱离网格，
     搜索框绝对居中，返回键贴在它左边（258/2 + 8 + 28 = 165px）。 */
  html body [class*="HeaderRow"] {
    position: relative !important;
  }
  html body [class*="HeaderRow"] [class*="SearchWrapper"] {
    position: absolute !important;
    left: 50% !important;
    top: 50% !important;
    width: 258px !important;
    margin: 0 !important;
    transform: translate(-50%, -50%) !important;
  }
  html body [class*="HeaderRow"] > [class*="HistoryIconBackground"] {
    position: absolute !important;
    left: calc(50% - 165px) !important;
    top: 50% !important;
    transform: translateY(-50%) !important;
  }
  html body .cmd-button-surface-pri,
  html body .cmd-button-surface-pri .icon,
  html body .cmd-button-surface-pri i,
  html body .cmd-button-surface-pri svg {
    color: ${ACCENT_TEXT_ON_FILL} !important;
    fill: ${ACCENT_TEXT_ON_FILL} !important;
  }
  html body .cmd-badge-primary.cmd-badge-solid,
  html body .cmd-badge-primary.cmd-badge-solid .cmd-badge-count {
    color: #000000 !important;
  }
  /* ── 实心主按钮（播放全部 / 登录 / 搜索 …）：不再用红色渐变 ──
     站点是 linear-gradient(242.83deg, colorSecondary1_2, colorSecondary1_1)，
     在我们的 Apple 红下就是一块大红块，压在玻璃上一眼脏。改成中性白玻璃：
     半透白底 + 白字 + 1px 高光边。带 .cmd-button-surface-dark 的（主播放键）
     保持站点自己那套半透 + blur，不在这里盖。 */
  ${glassRule(
    'html body .cmd-button-surface-pri:not(.cmd-button-surface-dark), html body .cmd-button-surfacePri:not(.cmd-button-surface-dark)',
    'color: #ffffff !important;'
  )}
  html body .cmd-button-surface-pri:not(.cmd-button-surface-dark):hover,
  html body .cmd-button-surfacePri:not(.cmd-button-surface-dark):hover {
    filter: brightness(1.3) !important;
  }
  /* 侧栏选中项：站点用主色实心充填，改成半透白玻璃胶囊 */
  html body #contentContainer [class*="ItemContainer"][class*="active"],
  html body #contentContainer [class*="ItemContainer"].selected {
    background-color: ${SURFACE_SOFT} !important;
    background-image: none !important;
    color: #ffffff !important;
  }
  /* 「创建的歌单」选中项：站点不是给行本身染色，而是行里塞了一个 div.background
     画 linear-gradient(270deg, #c81e37, #fa2d48)（暗红渐变），所以单改行的背景没用。
     这里把那一层换成同一个选中胶囊的底色，看起来和上面几个栏目一致。 */
  html body #contentContainer [class*="selected"] > div.background,
  html body #contentContainer [class*="selected"] > [class*="ItemBackground"] {
    background-color: ${SURFACE_SOFT} !important;
    background-image: none !important;
  }
  /* 当前播放的曲目：站点把整行文字（歌名 + 歌手）刷成粉红，压在玻璃上很脏 → 改白 */
  html body .title-playing,
  html body .sub-title-playing,
  html body [class*="title-playing"],
  html body [class*="title-playing"] a {
    color: #ffffff !important;
  }
  /* 选中的 tab 下划线：站点是 linear-gradient(242.3deg, 暗红…)，改成白色 */
  html body [class*="cmd-tabs-tab-active"]::after,
  html body [class*="cmd-tabs-tab-active"] ::after {
    background-image: linear-gradient(90deg, rgba(255, 255, 255, 0.92), rgba(255, 255, 255, 0.5)) !important;
    background-color: transparent !important;
  }
  /* 去掉「我喜欢的音乐」上方的分组分隔线 / 空行 */
  .first-group.show-bottom-border {
    border-bottom: none !important;
    padding-bottom: 0 !important;
    margin-bottom: 0 !important;
  }
  .first-group.show-bottom-border::after {
    display: none !important;
  }
  .tab-area.show-bottom-border {
    padding-top: 0 !important;
    margin-top: 0 !important;
  }

  /* ── 底栏专辑封面：静态（不转）+ 圆角 + 垂直居中 ──
     站点把它塞在 flex 行里，父级是 align-items:center，但自己带了上下 margin，
     80px 的条里会偏 1~2px，看起来就是「没居中」。这里清掉 margin 并强制 flex 居中。 */
  [class*="vinylImgCls"] {
    border-radius: 8px !important;
    background: none !important;
    animation: none !important;
    will-change: auto !important;
    overflow: hidden !important;
  }
  html body [class*="DefaultBarWrapper"] [class*="vinylImgCls"] {
    align-self: center !important;
    align-items: center !important;
    justify-content: center !important;
    margin-top: 0 !important;
    margin-bottom: 0 !important;
    display: flex !important;
  }
  html body [class*="DefaultBarWrapper"] [class*="vinylImgCls"] img {
    display: block !important;
    margin: 0 !important;
    vertical-align: middle !important;
  }
  [class*="vinylImgCls"] img {
    width: 100% !important;
    height: 100% !important;
    border-radius: 8px !important;
    object-fit: cover !important;
  }

  /* ── 有图标的按钮：只留图标、隐藏文字（更简洁，也避开中英文字宽差异） ──
     站点已用 .cmd-button-with-icon-left 区分「图标+文字」，文字在
     .cmd-button-content-left / -right 里；隐藏它、保留图标。 */
  html body button.cmd-button-with-icon-left .cmd-button-content-left,
  html body button.cmd-button-with-icon-left .cmd-button-content-right {
    display: none !important;
  }

  /* ── 底栏歌名/作者：统一 22px，整条垂直居中 ── */
  html body [class*="DefaultBarWrapper"] [class*="songPlayInfo"] {
    justify-content: center !important;
    align-items: center !important;
  }
  /* 播客（声音）底栏的 songPlayInfo 里，除了歌名还残留一个 1px 竖分隔线
     （点赞/评论按钮被隐藏后留下的空壳），它占 25px 高，会把歌名顶上去、
     导致整块不垂直居中；只保留 info-wrapper，其余直接子元素隐藏。
     音乐底栏该子元素为空（0x0），不受影响。 */
  html body :is([class*="DefaultBarWrapper"], [class*="VinylPageBarWrapper"]) [class*="songPlayInfo"] > *:not([class*="info-wrapper"]),
  html body :is([class*="DefaultBarWrapper"], [class*="VinylPageBarWrapper"]) [class*="togetherSongPlayInfo"] > *:not([class*="info-wrapper"]) {
    display: none !important;
  }
  html body [class*="DefaultBarWrapper"] .left,
  html body [class*="DefaultBarWrapper"] .left > div,
  html body [class*="DefaultBarWrapper"] [class*="info-wrapper"],
  html body [class*="DefaultBarWrapper"] [class*="TitleWrapper"] {
    align-items: center !important;
  }
  html body [class*="DefaultBarWrapper"] [class*="TitleWrapper"] {
    --t7mtn5s-0: 22px !important;
    --t7mtn5s-1: 22px !important;
  }
  html body [class*="DefaultBarWrapper"] .title,
  html body [class*="DefaultBarWrapper"] .title span,
  html body [class*="DefaultBarWrapper"] .author {
    font-size: 22px !important;
  }

  /* ── 底栏按钮：评论 / 分享 / 收藏 / 点赞 整块隐藏 ──
     收藏按钮**只在底栏**（DefaultBarWrapper / VinylPageBarWrapper）隐藏，
     专辑页 / 歌曲页的收藏按钮保留。播客（声音）底栏的「点赞」也只在底栏隐藏。
     注：音质 SQ / VIP 标识不再隐藏（用户要求保留）。 */
  html body button:has(.cmd-icon-comment_number),
  html body button:has(.cmd-icon-share),
  html body :is([class*="DefaultBarWrapper"], [class*="VinylPageBarWrapper"]) button:has(.cmd-icon-collect),
  html body :is([class*="DefaultBarWrapper"], [class*="VinylPageBarWrapper"]) button:has([title="点赞"]),
  html body :is([class*="DefaultBarWrapper"], [class*="VinylPageBarWrapper"]) button:has([title="取消点赞"]),
  [title="分享"],
  html body :is([class*="DefaultBarWrapper"], [class*="VinylPageBarWrapper"]) [title="收藏到歌单"],
  [title="添加到歌单"],
  [title="添加歌单"] {
    display: none !important;
  }

  /* ── 歌单 / 专辑卡片右上角的播放量数字：全局隐藏 ── */
  [class*="PlayCountContainer"] {
    display: none !important;
  }
  /* ── 我的收藏页：只剩「收藏专辑」一个 tab（已购专辑早已隐藏），整条 tab 区隐藏 ──
     TabSection 外面还包了一层 HeaderSection（只有这一个子节点），两者都藏，否则中间留空隙。 */
  main [class*="HeaderSection"],
  main [class*="TabSection"] {
    display: none !important;
  }
  /* ── 关注页（社区）右上角「发布」按钮隐藏 ── */
  #page_pc_community [class*="HeaderWrapper"] button:has(.post-icon) {
    display: none !important;
  }

  /* ── 控制图标（底栏 + 全屏条）：默认白，hover 提亮（不用品牌红：一碰就红很脏） ── */
  html body :is([class*="DefaultBarWrapper"], [class*="VinylPageBarWrapper"]) :is([class*="miniBarIcon"], [class*="MiniBarMiddleIcon"], [class*="middleHover"]) {
    color: #ffffff !important;
    fill: #ffffff !important;
  }
  html body [class*="miniBarIconWebpColorStyle"] {
    background: #ffffff !important;
  }
  html body :is([class*="DefaultBarWrapper"], [class*="VinylPageBarWrapper"]) :is([class*="miniBarIcon"], [class*="MiniBarMiddleIcon"]):hover {
    color: #ffffff !important;
    fill: #ffffff !important;
    opacity: 0.62 !important;
    transition: opacity 0.16s ease !important;
  }

  /* ── 进度条上的「高潮」标记点：普通底栏（slider-default）与全屏底栏（slider-vinyl）
     各有一个，都在 .dots 容器里的 .chorus-mark（ChorusMarkDot_*），一起隐藏。 ── */
  html body .dots .chorus-mark,
  html body [class*="ChorusMark"] {
    display: none !important;
  }

  /* ── 进度条：已播部分 = 从封面采样的「歌曲色」实色（普通底栏 + 全屏底栏同一个值） ──
     颜色由 backdrop.js 从封面采出来后写到 <html> 的 --hush-track-color 上（换歌即变）。
     站点自己在全屏滑块（.slider-vinyl）上内联写的是
       --track-color: linear-gradient(90deg, rgba(歌曲色, 0.1), 歌曲色)
     也就是用户不喜欢的「前端透明」；普通底栏（.slider-default）干脆不用歌曲色，
     走固定的 colorSecondary1_1/1_2（= 我们的 Apple 红）。用户要两边都跟着封面变色、
     且都不要前端透明，所以这里直接把 .track 的 background 盖成实色。
     还没采到色（首帧 / 封面加载失败）时回落到强调色。 */
  html body [class*="StyledSliderContainer"] .track {
    background: ${TRACK_COLOR} !important;
    opacity: 1 !important; /* 站点给 .track 设了 0.7 透明度，一并去掉，颜色才是实色 */
  }
  /* ── 音量浮层：站点是 volumnTooltipCss（38x132 的小竖条卡片，底色 --colorFunction15），
     给它同一套玻璃；里面的竖滑条 .VolumnSlider .track 是红色渐变，改成歌曲色。 ── */
  ${glassRule('html body [class*="volumnTooltipCss"]', 'border-radius: 8px !important;')}
  html body [class*="volumnTooltipCss"]::before {
    background: ${GLASS_FILL} !important;
  }
  html body [class*="VolumnSlider"] .track {
    background: ${TRACK_COLOR} !important;
    background-image: none !important;
  }

  /* 浮层里的滑块（音量条等别的 Slider 组件）：已播部分同样走歌曲色 */
  html body [class*="cmd-slider"] [class*="track"],
  html body [class*="cmd-slider"] [class*="Track"],
  html body [class*="cmd-slider"] [class*="fill"],
  html body [class*="cmd-slider"] [class*="Fill"] {
    background: ${TRACK_COLOR} !important;
    background-image: none !important;
  }

  /* 未播 / 缓冲：普通底栏用白色半透明；全屏底栏保持站点自己的深色，叠在背景上不抢眼 */
  html body [class*="StyledSliderContainer"]:not(.slider-vinyl)::before {
    background: rgba(255, 255, 255, 0.3) !important;
  }
  html body [class*="StyledSliderContainer"]:not(.slider-vinyl) .cache {
    background: rgba(255, 255, 255, 0.15) !important;
  }
  /* 滑块小圆点：两边都白 */
  html body [class*="StyledSliderContainer"] .thumb {
    background: #ffffff !important;
  }

  /* ── 爱心：全站统一跟「当前歌曲封面色」走（和进度条同一个变量） ──
     列表「喜欢」列、底栏点赞、歌单里的小心心…用的都是 cmd-icon-like（[aria-label="like"]），
     已喜欢的是 [title="取消喜欢"]、未喜欢的是 [title="喜欢"]，这里一并染色。
     同时给「正在播放」指示（class 里带 playing 的图标 / svg）同色，和进度条一致。 */
  html body [title="喜欢"],
  html body [title^="取消喜欢"],
  html body [aria-label="like"],
  html body .cmd-icon-like,
  html body .cmd-icon-liked,
  html body [title="喜欢"] svg,
  html body [title="喜欢"] path,
  html body [title="喜欢"] i,
  html body [title^="取消喜欢"] svg,
  html body [title^="取消喜欢"] path,
  html body [title^="取消喜欢"] i,
  html body [aria-label="like"] svg,
  html body [aria-label="like"] path,
  html body [class*="playing"] svg,
  html body [class*="playing"] path,
  html body [class*="playing"] [class*="cmd-icon"],
  html body [class*="Playing"] svg,
  html body [class*="Playing"] path {
    color: ${TRACK_COLOR} !important;
    fill: ${TRACK_COLOR} !important;
  }

  /* ── 评论隐藏（收藏保留，用户要收藏专辑 / 歌曲） ── */
  [class*="comment-count"],
  [title="评论"],
  [title="查看评论"] {
    display: none !important;
  }

  /* ── 列表行首那颗播放键（序号列里悬停出现的小三角）──
     站点原生是 cmd-button + .play-btn，我们上面那条「主播放键」规则会给它画 20x28 的
     半透白圆底；列表里那个圆底很丑，用户要「只留三角形」→ 把底色 / 圆角 / 阴影去掉，
     图标颜色仍由下面那条白字规则提供。只限定在表格行的序号列，底栏那颗播放键不受影响。 */
  html body div.tr [class*="td-num"] button.play-btn,
  html body div.tr [class*="td-num"] button:has([aria-label="play"]) {
    background: transparent !important;
    background-color: transparent !important;
    background-image: none !important;
    border-radius: 0 !important;
    box-shadow: none !important;
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
  }

  /* ── 主播放键：圆形、淡灰、无渐变 ── */
  html body [class*="playorPauseIconStyle"],
  html body [class*="StyledRoundPlayButton"],
  html body .play-btn,
  html body [class*="play-pause-btn"] {
    background-image: none !important;
    background-color: ${SURFACE_SOFT} !important;
    border-radius: 50% !important;
  }
  html body [class*="playorPauseIconStyle"] .icon,
  html body [class*="playorPauseIconStyle"] i,
  html body [class*="playorPauseIconStyle"] svg,
  html body .play-btn svg,
  html body [class*="play-pause-btn"] svg {
    color: #ffffff !important;
    fill: #ffffff !important;
  }

  /* ── 全屏播放页：只留一个居中的静止方形封面 ── */
  /* .cover-area 用视口单位铺满（站点祖先带 transform，inset:0 会算偏） */
  html body .cover-area {
    position: fixed !important;
    left: 0 !important;
    top: 0 !important;
    right: auto !important;
    bottom: auto !important;
    width: 100vw !important;
    height: 100vh !important;
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
    box-sizing: border-box !important;
    z-index: 0 !important;
    pointer-events: none !important;
  }
  html body [class*="VinylCoverContainer"] {
    pointer-events: auto !important;
    position: relative !important;
    inset: auto !important;
    transform: translateY(-6vh) !important;
    transition: transform ${DRAWER_MOTION} !important;
    width: min(56vh, 56vw) !important;
    height: min(56vh, 56vw) !important;
    display: block !important;
  }
  /* 底栏隐藏时封面平滑移到视口正中（原 -6vh 是给底栏让位） */
  html.hush-vinyl-active:not(.hush-vinyl-bar-show) body [class*="VinylCoverContainer"] {
    transform: translateY(0) !important;
  }
  html body [class*="VinylCoverContainer"] [class*="cover-container"] {
    width: 100% !important;
    height: 100% !important;
    padding-bottom: 0 !important;
    position: relative !important;
  }
  /* 唱臂 + 两层黑胶唱片层隐藏，只留专辑封面 */
  html body [class*="VinylCoverContainer"] [class*="handle"],
  html body [class*="CenterImg"]:not([class*="Cover"]) {
    display: none !important;
  }

  /* ── 播客（声音）全屏封面：与音乐封面同款 ──
     播客页左槽是 VoiceCoverContainer（不是 VinylCoverContainer），
     内部封面是 .cover（不是 CenterImg），所以单独写一套。
     尺寸 / 居中 / 随底栏移动（-6vh）与音乐全屏保持一致。 */
  html body [class*="VoiceCoverContainer"] {
    position: fixed !important;
    left: 0 !important;
    top: 0 !important;
    right: auto !important;
    bottom: auto !important;
    width: 100vw !important;
    height: 100vh !important;
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
    box-sizing: border-box !important;
    z-index: 0 !important;
    pointer-events: none !important;
  }
  html body [class*="VoiceCoverContainer"] .cover {
    width: min(56vh, 56vw) !important;
    height: min(56vh, 56vw) !important;
    margin: 0 !important;
    padding: 0 !important;
    border-radius: 8px !important;
    overflow: hidden !important;
    pointer-events: auto !important;
    background-size: cover !important;
    background-position: center !important;
    transform: translateY(-6vh) !important;
    transition: transform ${DRAWER_MOTION} !important;
  }
  /* 底栏隐藏时封面平滑移到视口正中 */
  html.hush-vinyl-active:not(.hush-vinyl-bar-show) body [class*="VoiceCoverContainer"] .cover {
    transform: translateY(0) !important;
  }
  html body [class*="VoiceCoverContainer"] .cover img {
    width: 100% !important;
    height: 100% !important;
    border-radius: 8px !important;
    object-fit: cover !important;
    animation: none !important;
  }
  /* 封面下角「播放量」气泡会跑到视口角落，播客全屏里只留封面 */
  html body [class*="VoiceCoverContainer"] > *:not(.cover) {
    display: none !important;
  }
  html body [class*="CenterImg"][class*="Cover"] {
    position: absolute !important;
    inset: 0 !important;
    margin: auto !important;
    border-radius: 8px !important;
    overflow: hidden !important;
    transform: none !important;
    animation: none !important;
    width: 100% !important;
    height: 100% !important;
  }
  html body [class*="VinylCoverContainer"] [class*="CenterImg"] img {
    border-radius: 8px !important;
  }
  /* 歌词 / 右侧信息 / 右侧操作列 / 空列 全部隐藏（都是直接子元素） */
  html body [class*="VinylPageLayoutContainer"] > :is(.display, .side, .center) {
    display: none !important;
  }

  /* ── 全屏背景：直接用同一套 amlbg mesh ──
     老做法是「在 CoverBackgroundContainer 上糊一张当前封面」，现在不需要了：
     把全屏页的背景容器设成透明，露出底层的 amlbg canvas（同一首歌的同一片 mesh），
     再把压在它后面的普通页内容藏起来（站点自己靠 body.vinyl-mode 做这件事，
     但那个类会被 hover 掉，所以按我们自己的 .hush-vinyl-active 来）。
     封面、底栏、进度条都还在，不透明层只剩它们自己。 */
  html.hush-vinyl-active [class*="CoverBackgroundContainer"],
  html.hush-vinyl-active [class*="StyledBackground"] {
    background: transparent !important;
    background-image: none !important;
  }
  /* 连子元素一起藏：站点给列表里那层 span（序号、时间）显式写了
     visibility:visible，父级 hidden 会被它顶回来，于是进全屏的头几百毫秒
     还能看见「01 02 03…」和时长数字。所以这里必须用星号把后代一起压。
     （注意：这段 CSS 在模板字符串里，注释里千万别出现反引号，会把字符串提前截断。） */
  html.hush-vinyl-active [class*="should-hide-under-vinyl-mode"],
  html.hush-vinyl-active [class*="should-hide-under-vinyl-mode"] * {
    visibility: hidden !important;
  }
  /* 退出全屏：普通页内容立刻重新可见并淡入（此时全屏封面还在自己的淡出动画里），
     把「整页重绘」那一帧藏在封面后面。只给最外层容器挂动画，后代只是翻
     visibility —— 否则几千个元素各自动画 opacity，反而更卡。
     .hush-vinyl-leaving 只活 300ms，由 player.js 的 scheduleVinylActive 维护。 */
  html.hush-vinyl-leaving [class*="should-hide-under-vinyl-mode"],
  html.hush-vinyl-leaving [class*="should-hide-under-vinyl-mode"] * {
    visibility: visible !important;
  }
  /* 只让「装着整个页面内容」的那一层做 opacity 动画（一次重绘 + 一个合成层）。
     给每个带这个类的容器都挂动画会造出好几层嵌套的合成层，反而更卡。 */
  html.hush-vinyl-leaving main[class*="right-container"] {
    animation: hush-content-in 200ms ease-out both;
  }
  @keyframes hush-content-in {
    from { opacity: 0; }
    to { opacity: 1; }
  }
  /* 站点在 CoverBackgroundContainer 里放了一层全屏 25% 黑纱（.mask, position:fixed），
     普通页它 opacity 0，全屏时变成 1 —— 就是全屏「比非全屏灰」的原因，直接摘掉。 */
  html.hush-vinyl-active [class*="CoverBackgroundContainer"] .mask {
    display: none !important;
  }
  /* ── 全屏底栏：平时只留进度条并落到底部，鼠标靠近底部时控制键滑出 ──
     html 上的 .hush-vinyl-active 由 JS（scheduleVinylActive，封面可见=全屏）维护，
     比站点随时会摘掉的 body.vinyl-mode 稳（鼠标移到左上角退出按钮时站点会摘掉
     vinyl-mode，这就是之前“左上角也唤醒底栏”的原因）。
     .hush-vinyl-bar-show 由 mousemove 在鼠标进入视口底部 ~120px 时加。 */
  html.hush-vinyl-active [class*="VinylPageBarWrapper"] .side,
  html.hush-vinyl-active [class*="VinylPageBarWrapper"] [class*="middle"] button,
  html.hush-vinyl-active [class*="VinylPageBarWrapper"] [class*="middle"] > div,
  html.hush-vinyl-active [class*="VinylPageBarWrapper"] [class*="right-side"] {
    transition: opacity ${DRAWER_MOTION}, transform ${DRAWER_MOTION} !important;
  }
  html.hush-vinyl-active:not(.hush-vinyl-bar-show) [class*="VinylPageBarWrapper"] .side,
  html.hush-vinyl-active:not(.hush-vinyl-bar-show) [class*="VinylPageBarWrapper"] [class*="middle"] button,
  html.hush-vinyl-active:not(.hush-vinyl-bar-show) [class*="VinylPageBarWrapper"] [class*="middle"] > div:not(:has([class*="Slider"])),
  html.hush-vinyl-active:not(.hush-vinyl-bar-show) [class*="VinylPageBarWrapper"] [class*="right-side"] {
    opacity: 0 !important;
    transform: translateY(12px) !important;
    pointer-events: none !important;
  }
  /* ── 全屏底栏：**完全不要玻璃**（用户明确要求） ──
     站点原生给了 background: var(--colorWhite12) + backdrop-filter: blur(120px)，
     这里不管显/隐一律摸成透明 + 无模糊，只剩进度条和控制图标本身。 */
  html.hush-vinyl-active [class*="VinylPageBarWrapper"] {
    background: transparent !important;
    background-color: transparent !important;
    background-image: none !important;
    border: none !important;
    box-shadow: none !important;
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
    /* 站点空闲时会自己把整条底栏 display:none / 收成 opacity:0，强制留着 */
    opacity: 1 !important;
    visibility: visible !important;
  }
  /* 进度条：控制键隐藏时下移底栏高度，落到底部；鼠标靠近再滑回原位 */
  html.hush-vinyl-active [class*="StyledSliderContainer"] {
    transition: transform ${DRAWER_MOTION} !important;
    will-change: transform;
  }
  html.hush-vinyl-active:not(.hush-vinyl-bar-show) [class*="StyledSliderContainer"] {
    transform: translateY(var(--hush-vinyl-bar-h, 80px)) !important;
  }
  /* 鼠标靠到左上角退出按钮时站点会退出 vinyl-mode，别让普通底栏冒出来 */
  html.hush-vinyl-active footer [class*="DefaultBarWrapper"] {
    display: none !important;
  }

  /* ── 侧边栏：悬浮抽屉（布局里不占位，内容始终满宽）──
     站点把侧栏放在一个 204px 的 flex 占位容器里（#contentContainer 绝对定位 +
     normalResizeHandler 占位）。这里把占位收成 0，侧栏改 fixed 当覆盖层：
     平时滑出屏幕，鼠标靠近左边缘（或已在侧栏上）才滑回。
     html 上的 .hush-sidebar-show 由 JS 的 mousemove（rAF 节流）维护。
     全屏时一律收起（全屏页 z-index 1000，本来就盖住它，这里只是保险）。 */
  html body div:has(> #contentContainer) {
    width: 0 !important;
    min-width: 0 !important;
    background: transparent !important;
  }
  html body [class*="normalResizeHandler"] {
    display: none !important;
  }
  html body #contentContainer {
    position: fixed !important;
    left: 0 !important;
    top: 0 !important;
    bottom: 0 !important;
    width: 202px !important;
    height: 100vh !important;
    z-index: 900 !important;
    transition: transform ${DRAWER_MOTION} !important;
  }
  html:not(.hush-sidebar-show) body #contentContainer,
  html.hush-vinyl-active body #contentContainer {
    transform: translateX(-104%) !important;
  }
  html.hush-sidebar-show:not(.hush-vinyl-active) body #contentContainer {
    box-shadow: ${GLASS_SHADOW_LEFT} !important;
  }

  /* ── 普通底栏：毛玻璃 + 自动收起，鼠标靠近视口底部才滑出（与全屏底栏同一个热区逻辑）──
     用 translate 而不是 display，免得站点重新排版；收起时让开点击。
     拖动进度条（鼠标按下）期间不要收起。html 上的 .hush-bar-show 由 JS 维护。
     玻璃只给普通页；全屏底栏不要（见上面那一段）。 */
  ${glassRule(
    'html:not(.hush-vinyl-active) body footer [class*="DefaultBarWrapper"]',
    'border: 0 !important; box-shadow: inset 0 1px 0 ' + GLASS_EDGE_COLOR + ' !important; transition: transform ' +
      DRAWER_MOTION + ' !important;'
  )}
  html:not(.hush-bar-show) body footer [class*="DefaultBarWrapper"] {
    transform: translateY(110%) !important;
    pointer-events: none !important;
  }

  /* ── 顶栏（返回箭头 + 搜索框）：脱离布局、悬浮在内容上，平时收起，
     鼠标靠近视口顶部才滑出（与侧边栏 / 底栏同一个热区逻辑）。
     改成 fixed 后站点原本给它的 72px 高度让给内容（flex 列里 flex:1 的滚动区自动撑高），
     所以收起时不只视觉上没了，布局也真的往上移。 */
  html body div:has(> [class*="HeaderRow"]) {
    position: fixed !important;
    left: 0 !important;
    right: 0 !important;
    top: 0 !important;
    width: 100% !important;
    z-index: 998 !important;
    /* 用 top 而不是 transform 做滑入：搜索框的 backdrop-filter 是这一层的后代，
       祖先一旦在跑 transform 动画，Chrome 会把模糊延后到动画结束才画出来，
       看起来就是「先透明、滑到位后才突然变毛玻璃」。换成 top 走布局动画（就这一条
       72px 的条，每帧重绘代价可忽略），模糊就是逐帧实时的，和底栏 / 侧栏一致。 */
    transition: top ${DRAWER_MOTION} !important;
  }
  html:not(.hush-header-show) body div:has(> [class*="HeaderRow"]),
  html.hush-vinyl-active body div:has(> [class*="HeaderRow"]) {
    top: -80px !important;
    pointer-events: none !important;
  }

  /* ── 歌单 / 专辑页下拉时顶部浮出的「粘性操作条」（标题 + 播放 / ... 按钮）：隐藏 ──
     页头本身照旧，不滚的时候就在原位；这条只是滚下去后复制的一份。 */
  html body [class*="StickyOper"] {
    display: none !important;
  }

  /* ── 全屏顶栏（左上角「退出全屏纯享」按钮）：直接隐藏，不再随鼠标滑出 ──
     .page-header 是 VinylPageContainer 里包住顶部 Header 的绝对定位层（top:0, h:72px），
     里面只有那个退出按钮（.close），整条隐藏即可。用 .hush-vinyl-active 限定，非全屏不受影响。
     退出全屏：底部控制条里的全屏按钮 / Esc 都能用，方向键照旧。 */
  html.hush-vinyl-active .page-header {
    display: none !important;
  }
`;
  return skinCssCache;
}


// 浅色（站点默认 token）——关闭开关时写回，恢复原样。
const LIGHT_TOKENS = {
  colorBackground: 'rgba(247,249,252,1)',
  colorBackgroundWhite: 'rgba(255,255,255,1)',
  colorBlack1: 'rgba(40,50,72,1)',
  colorBlack10: 'rgba(40,50,72,0.1)',
  colorBlack11: 'rgba(40,50,72,0.06)',
  colorBlack12: 'rgba(40,50,72,0.03)',
  colorBlack2: 'rgba(40,50,72,0.9)',
  colorBlack3: 'rgba(40,50,72,0.8)',
  colorBlack4: 'rgba(40,50,72,0.7)',
  colorBlack5: 'rgba(40,50,72,0.6)',
  colorBlack6: 'rgba(40,50,72,0.5)',
  colorBlack7: 'rgba(40,50,72,0.4)',
  colorBlack8: 'rgba(40,50,72,0.3)',
  colorBlack9: 'rgba(40,50,72,0.25)',
  colorFunction1: 'rgba(40,50,72,0.5)',
  colorFunction10: 'rgba(40,50,72,0.1)',
  colorFunction11: 'rgba(252,59,91,1)',
  colorFunction12: 'rgba(252,61,73,1)',
  colorFunction13: 'rgba(50,119,255,1)',
  colorFunction14: 'rgba(119,88,255,1)',
  colorFunction15: 'rgba(255,255,255,1)',
  colorFunction16: 'rgba(45,45,56,1)',
  colorFunction17: 'rgba(250,250,250,1)',
  colorFunction2: 'rgba(255,255,255,1)',
  colorFunction3: 'rgba(255,255,255,0.8)',
  colorFunction4: 'rgba(255,255,255,1)',
  colorFunction5: 'rgba(40,50,72,0.06)',
  colorFunction6: 'rgba(255,255,255,0.8)',
  colorFunction7: 'rgba(40,50,72,0.8)',
  colorFunction8: 'rgba(40,50,72,1)',
  colorFunction9: 'rgba(40,50,72,0.06)',
  colorMask1: 'rgba(0,0,0,0.7)',
  colorMask2: 'rgba(0,0,0,0.3)',
  colorMask3: 'rgba(0,0,0,0.25)',
  colorMask4: 'rgba(0,0,0,0.1)',
  colorMask5: 'rgba(0,0,0,0)',
  colorPrimary1: 'rgba(255,58,58,1)',
  colorPrimary2: 'rgba(255,58,58,0.9)',
  colorPrimary3: 'rgba(255,58,58,0.8)',
  colorPrimary4: 'rgba(255,58,58,0.6)',
  colorPrimary5: 'rgba(255,58,58,0.4)',
  colorPrimary6: 'rgba(255,58,58,0.3)',
  colorPrimary7: 'rgba(255,58,58,0.1)',
  colorPrimary8: 'rgba(255,58,58,0.08)',
  colorSecondary1_1: 'rgba(252,59,91,1)',
  colorSecondary1_2: 'rgba(252,61,73,1)',
  colorSecondary2_1: 'rgba(255,58,58,1)',
  colorSecondary2_2: 'rgba(89,117,178,1)',
  colorSecondary2_3: 'rgba(54,178,133,1)',
  colorSecondary2_4: 'rgba(54,93,178,1)',
  colorSecondary3_1: 'rgba(252,110,163,1)',
  colorSecondary3_2: 'rgba(255,235,242,1)',
  colorSecondary3_3: 'rgba(50,169,252,1)',
  colorSecondary3_4: 'rgba(230,242,250,1)',
  colorSecondary4: 'rgba(211,160,59,1)',
  colorSidebar1: 'rgba(40,50,72,1)',
  colorSidebar10: 'rgba(252,61,73,1)',
  colorSidebar11: 'rgba(252,59,91,1)',
  colorSidebar12: 'rgba(252,61,73,1)',
  colorSidebar13: 'rgba(255,255,255,1)',
  colorSidebar2: 'rgba(40,50,72,0.7)',
  colorSidebar3: 'rgba(40,50,72,0.6)',
  colorSidebar4: 'rgba(40,50,72,0.4)',
  colorSidebar5: 'rgba(40,50,72,0.1)',
  colorSidebar6: 'rgba(40,50,72,0.06)',
  colorSidebar7: 'rgba(40,50,72,0.03)',
  colorSidebar8: 'rgba(255,255,255,1)',
  colorSidebar9: 'rgba(252,59,91,1)',
  colorWhite1: 'rgba(255,255,255,1)',
  colorWhite10: 'rgba(255,255,255,0.1)',
  colorWhite11: 'rgba(255,255,255,0.06)',
  colorWhite12: 'rgba(255,255,255,0.03)',
  colorWhite2: 'rgba(255,255,255,0.9)',
  colorWhite3: 'rgba(255,255,255,0.8)',
  colorWhite4: 'rgba(255,255,255,0.7)',
  colorWhite5: 'rgba(255,255,255,0.6)',
  colorWhite6: 'rgba(255,255,255,0.5)',
  colorWhite7: 'rgba(255,255,255,0.4)',
  colorWhite8: 'rgba(255,255,255,0.3)',
  colorWhite9: 'rgba(255,255,255,0.25)',
};

// 深色（站点 "dark" 场景 token）——打开开关时写入。
// 只列「不被 SURFACE_OVERRIDES / ACCENT_OVERRIDES 覆盖」的那些：
// 背景 / 强调色 / 少数表面由下面两张覆盖表决定，这里再写一遍没有意义。
const DARK_TOKENS = {
  colorBlack1: 'rgba(255,255,255,1)',
  colorBlack10: 'rgba(255,255,255,0.1)',
  colorBlack11: 'rgba(255,255,255,0.06)',
  colorBlack12: 'rgba(255,255,255,0.03)',
  colorBlack2: 'rgba(255,255,255,0.9)',
  colorBlack3: 'rgba(255,255,255,0.8)',
  colorBlack4: 'rgba(255,255,255,0.7)',
  colorBlack5: 'rgba(255,255,255,0.6)',
  colorBlack6: 'rgba(255,255,255,0.5)',
  colorBlack7: 'rgba(255,255,255,0.4)',
  colorBlack8: 'rgba(255,255,255,0.3)',
  colorBlack9: 'rgba(255,255,255,0.25)',
  colorFunction1: 'rgba(255,255,255,0.9)',
  colorFunction10: 'rgba(255,255,255,0.15)',
  colorFunction13: 'rgba(50,119,255,1)',
  colorFunction14: 'rgba(119,88,255,1)',
  colorFunction16: 'rgba(255,255,255,1)',
  colorFunction2: 'rgba(255,255,255,0.06)',
  colorFunction5: 'rgba(255,255,255,0.2)',
  colorFunction7: 'rgba(255,255,255,0.7)',
  colorFunction8: 'rgba(255,255,255,1)',
  colorFunction9: 'rgba(255,255,255,0.08)',
  colorMask1: 'rgba(0,0,0,0.7)',
  colorMask2: 'rgba(0,0,0,0.3)',
  colorMask3: 'rgba(0,0,0,0.25)',
  colorMask4: 'rgba(0,0,0,0.1)',
  colorMask5: 'rgba(0,0,0,0)',
  colorSecondary2_1: 'rgba(255,58,58,1)',
  colorSecondary2_2: 'rgba(94,124,189,1)',
  colorSecondary2_3: 'rgba(54,178,133,1)',
  colorSecondary2_4: 'rgba(120,158,240,1)',
  colorSecondary3_1: 'rgba(252,110,163,1)',
  colorSecondary3_2: 'rgba(255,255,255,0.1)',
  colorSecondary3_3: 'rgba(50,169,252,1)',
  colorSecondary3_4: 'rgba(255,255,255,0.1)',
  colorSecondary4: 'rgba(211,160,59,1)',
  colorSidebar1: 'rgba(255,255,255,1)',
  colorSidebar13: 'rgba(255,255,255,1)',
  colorSidebar2: 'rgba(255,255,255,0.7)',
  colorSidebar3: 'rgba(255,255,255,0.6)',
  colorSidebar4: 'rgba(255,255,255,0.4)',
  colorSidebar5: 'rgba(255,255,255,0.1)',
  colorSidebar6: 'rgba(255,255,255,0.06)',
  colorSidebar7: 'rgba(255,255,255,0.03)',
  colorSidebar8: 'rgba(255,255,255,1)',
  colorWhite1: 'rgba(255,255,255,1)',
  colorWhite10: 'rgba(255,255,255,0.1)',
  colorWhite11: 'rgba(255,255,255,0.06)',
  colorWhite12: 'rgba(255,255,255,0.03)',
  colorWhite2: 'rgba(255,255,255,0.9)',
  colorWhite3: 'rgba(255,255,255,0.8)',
  colorWhite4: 'rgba(255,255,255,0.7)',
  colorWhite5: 'rgba(255,255,255,0.6)',
  colorWhite6: 'rgba(255,255,255,0.5)',
  colorWhite7: 'rgba(255,255,255,0.4)',
  colorWhite8: 'rgba(255,255,255,0.3)',
  colorWhite9: 'rgba(255,255,255,0.25)',
};

// 站点官方 dark 主题偏蓝灰（背景 rgba(19,19,26,1) / 表面 rgba(45,45,56,1)），
// 这里在官方 dark 基础上，把所有“背景类”token 换成柔和深灰（不是纯黑），
// 并按层次分层：页面底色 < 卡片/弹窗 < 菜单/浮层 < tooltip。
// 文字 / 图标 / 描边等沿用官方 dark 的反白值。
const SURFACE_OVERRIDES = {
  colorBackground: BG_BASE, // 页面主背景
  colorBackgroundWhite: BG_ELEVATED, // 菜单 / 浮层背景
  colorFunction3: BG_ELEVATED, // StyledMenu 背景
  colorFunction4: BG_SURFACE, // 卡片 / 弹窗 / 底部播放栏等表面
  colorFunction6: BG_ELEVATED, // 侧滑面板
  colorFunction17: BG_SURFACE, // 表面
  colorFunction15: BG_TOOLTIP, // tooltip，保留一点层次
};

// 强调色：只替换「品牌主色」家族（图标 / 进度 / 红心 / 实心按钮渐变 / 侧栏选中 /
// tab 下划线 / 列表里的小徽标），语义色（错误红 / 成功绿 / 蓝 / 黄 / 紫）保持站点原样。
//
// v7.2.0：不再写死 Apple 红，全部换成一个 var() 引用（--hush-track-rgb）——
// 于是主界面所有「品牌色」都跟着当前封面走，和进度条 / 爱心是同一个色；
// 白黑封面色不足时 backdrop.js 的采样器会往主题 accent 混，不会糊成灰。
// 值里带逗号，所以一律用 `` 模板串拼，不要写成 'rgba(' + TRACK_RGB + ...'。
const ACCENT_OVERRIDES = {
  colorPrimary1: `rgba(${TRACK_RGB},1)`,
  colorPrimary2: `rgba(${TRACK_RGB},0.9)`,
  colorPrimary3: `rgba(${TRACK_RGB},0.8)`,
  colorPrimary4: `rgba(${TRACK_RGB},0.6)`,
  colorPrimary5: `rgba(${TRACK_RGB},0.4)`,
  colorPrimary6: `rgba(${TRACK_RGB},0.3)`,
  colorPrimary7: `rgba(${TRACK_RGB},0.1)`,
  colorPrimary8: `rgba(${TRACK_RGB},0.08)`,
  // 实心按钮的渐变两端：原来是「红 → 深红」，现在用同一个色的 100% / 72%
  colorSecondary1_1: `rgba(${TRACK_RGB},1)`,
  colorSecondary1_2: `rgba(${TRACK_RGB},0.72)`,
  colorFunction11: `rgba(${TRACK_RGB},1)`,
  colorFunction12: `rgba(${TRACK_RGB},1)`,
  colorSidebar9: `rgba(${TRACK_RGB},1)`,
  colorSidebar10: `rgba(${TRACK_RGB},1)`,
  colorSidebar11: `rgba(${TRACK_RGB},1)`,
  colorSidebar12: `rgba(${TRACK_RGB},1)`,
};

// 最终主题 = 站点 dark 场景 + 我们的背景/表面 + 封面强调色
const THEME_TOKENS = Object.assign({}, DARK_TOKENS, SURFACE_OVERRIDES, ACCENT_OVERRIDES);

// 样式节点 id：hush-* 只是 DOM 标记，改名不影响已存的设置
const SKIN_STYLE_ID = 'hush-skin';
const THEME_STYLE_ID = 'hush-theme';
// 存储 key 沿用历史名字（netease-hider-*）：改掉会让用户已有的开关状态丢失。
// 唯一来源在 util.js 的 HUSH_KEYS，这里只是本模块的别名。
const STORAGE_KEY = HUSH_KEYS.netease;
// 站点自己的主题偏好 key：页面脚本执行前写成 dark，站点就会直接按深色挂载（不闪白）
const THEME_KEY = 'currentTheme';
// 同源 localStorage 镜像：让页面脚本执行前就能同步决定是否进入深色，避免闪白。
const MIRROR_KEY = 'netease-hider-mirror';

// localStorage 在沙箱/禁用第三方 cookie 等情况下会抛异常，统一包一下。
function lsSet(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch (e) {
    /* ignore */
  }
}
function lsGet(key) {
  try {
    return localStorage.getItem(key);
  } catch (e) {
    return null;
  }
}

// token 表 → CSS 自定义属性声明串（复用：:root 主题 / 全屏页容器 / <html> 行内）
function tokenDecls(tokens, important) {
  return Object.keys(tokens)
    .map((name) => `--${name}:${tokens[name]}${important ? ' !important' : ''};`)
    .join('');
}

// 用 <style> + !important 写主题变量：站点自己也会往 <html> 写行内 token
// （官方 dark），行内非 important 会被这里的 !important 盖掉，保证永远是我们的主题。
// 站点在全屏播放页会把整套 color token 重定义在 [class*="VinylPageContainer"] 容器上，
// 只在 :root 写一遍会被它盖掉 —— 所以同一条规则里并上这个容器。
// （以前是另一个 <style> + vinylTokenCss() 再抄一遍 80 个 token，等于凭空多 7KB CSS。）
const THEME_SELECTOR = ':root, body, #root, [class*="VinylPageContainer"]';

function setThemeStyle(tokens) {
  let style = document.getElementById(THEME_STYLE_ID);
  if (!style) {
    style = document.createElement('style');
    style.id = THEME_STYLE_ID;
    (document.head || document.documentElement).appendChild(style);
  }
  style.textContent = `${THEME_SELECTOR}{${tokenDecls(tokens, true)}}`;
}

function clearThemeStyle() {
  const style = document.getElementById(THEME_STYLE_ID);
  if (style) style.remove();
}

// 关闭时把浅色 token 作为行内样式写回，顶掉站点在挂载时写入的深色行内值
// （我们在页面脚本执行前把 currentTheme 写成了 dark，站点因此会挂一套深色行内 token）。
function applyLightTokensInline() {
  const el = document.documentElement;
  if (!el) return;
  Object.keys(LIGHT_TOKENS).forEach((name) => {
    el.style.setProperty('--' + name, LIGHT_TOKENS[name]);
  });
}

function applyDarkTheme() {
  setThemeStyle(THEME_TOKENS);
  document.documentElement.style.colorScheme = 'dark';
  lsSet(THEME_KEY, 'dark');
}

function applyLightTheme() {
  clearThemeStyle();
  applyLightTokensInline();
  document.documentElement.style.colorScheme = 'light';
  lsSet(THEME_KEY, 'light');
}


// 皮肤样式表，一次性挂到 <head>（token 由 setThemeStyle 那条规则负责）
function applySkin() {
  if (document.getElementById(SKIN_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = SKIN_STYLE_ID;
  style.textContent = skinCss();
  (document.head || document.documentElement).appendChild(style);
}

function removeSkin() {
  const style = document.getElementById(SKIN_STYLE_ID);
  if (style) style.remove();
}

function skinMounted() {
  return !!document.getElementById(SKIN_STYLE_ID);
}
