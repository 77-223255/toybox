// Hush — 主题层
// 由 boot.js 的 enable() / disable() 驱动；全屏页在容器上重定义 token，规则要并上那个容器。
// 不动会随构建变化的哈希类名，只用稳定 ID / 未混淆语义类名 / 前缀属性选择器。

// ── 主题色板：Apple Music 深色（#000 底 + 近黑面；强调色取当前封面色）──
const BG_BASE = '#000000'; // 页面主背景（纯黑）
const BG_SURFACE = '#1c1c1e'; // 卡片 / 弹窗 / 底部播放栏
const BG_ELEVATED = '#2c2c2e'; // 菜单 / 浮层 / 侧滑面板
const BG_TOOLTIP = '#3a3a3c';

// 强调色兜底 = Omarchy accent（与 backdrop.js 的混色源一致）；实际是当前歌曲封面色。
const ACCENT_HEX = HUSH_THEME.accent;
const ACCENT_FILL = hexToRgbParts(ACCENT_HEX);
const ACCENT_TEXT_ON_FILL = '#ffffff'; // 强调色底上用白字

// backdrop.js 采样后写到 <html>：--hush-track-color（填充 / 进度条 / 图标）、
// --hush-track-rgb（rgba() 拼透明度）；token 表里是 var()，换歌不用重写样式表。
const TRACK_COLOR = `var(--hush-track-color, ${ACCENT_HEX})`;
const TRACK_RGB = `var(--hush-track-rgb, ${ACCENT_FILL})`;

// ── 毛玻璃：全局统一底色 / 模糊 / 高光边 / 阴影，只有一层 backdrop-filter ──
// 底色 = Omarchy 主题 background + 封面色淡染，浓度只在 omarchy-theme.js 调；规则里不写一次性数值。
// 全屏底栏不要玻璃，玻璃规则限定在非全屏。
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

// ── 侧栏 / 普通底栏 / 顶栏共用动效；右侧播放列表用站点自己的 180ms 滑入 / 滑出，只改材质 ──
const DRAWER_TIME = '0.32s';
const DRAWER_EASE = 'cubic-bezier(0.2, 0.7, 0.2, 1)';
const DRAWER_MOTION = `${DRAWER_TIME} ${DRAWER_EASE}`;

// 新增玻璃面只报选择器，质感参数来自上面常量；edge 传 0 的面不要高光边，免得 border 写两遍。
function glassRule(selectors, extra, edge = GLASS_EDGE) {
  return `${selectors} {
    background-color: ${GLASS_FILL} !important;
    background-image: linear-gradient(${GLASS_TINT}, ${GLASS_TINT}) !important;
    backdrop-filter: ${GLASS_BLUR} !important;
    -webkit-backdrop-filter: ${GLASS_BLUR} !important;
    border: ${edge} !important;
    ${extra || ''}
  }`;
}

// 全站字体：直接交给 Chrome 的系统字体通用族，再退回 sans-serif。
const FONT_STACK = 'system-ui, sans-serif';

let skinCssCache = '';

// 惰性构造：开关关着时不构建样式表。
function skinCss() {
  if (skinCssCache) return skinCssCache;
  skinCssCache = `
  /* Hush · 网易云 WebPlayer 定制皮肤；选择器优先级：稳定 ID > 未混淆语义类名 > 前缀属性选择器。
     注意：这是模板字符串，注释里不能出现反引号，否则字符串会被提前截断。 */

  /* ── 字体：全站统一走 Chrome 的系统字体（system-ui），站点写死的字体栈 + dolphin 数字字体都一起换掉 ── */
  html body,
  html body * {
    font-family: ${FONT_STACK} !important;
  }

  /* ── 隐藏用不到的站点 UI：侧栏栏目 #choice 精选 / #audio 播客 / #privateFm 漫游 / #historyPlaylist 最近播放 / #myAudio 我的播客（保留 #recommend 首页 #community #myFavoriteMusic #myFavorite，只藏导航入口不藏页面）；左上角 logo #topArea；右上角账户条 div[class^="Bar_"] + 消息/设置/换肤 ── */
  #choice,
  #audio,
  #privateFm,
  #historyPlaylist,
  #myAudio,
  #topArea,
  div[class^="Bar_"],
  div[class*="MiniModeIconBar_"],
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

  /* ── 首页（推荐页 #page_pc_home）整页藏掉：用户不要首页的任何内容，也不放封面，只留亮色 mesh 背景。
     藏直系子节点而不是 display:none 整页：站点 keep-alive 卸载页面时节点自然消失，也省得判断路由。 ── */
  #page_pc_home > * {
    display: none !important;
  }

  /* ── 侧边栏：毛玻璃（覆盖在内容上的抽屉，见下面「悬浮抽屉」那段） ── */
  ${glassRule('html body #contentContainer', '', '0')}
  [class*="LeftScrollContainer"] {
    background: transparent !important;
  }
  /* 四个栏目：去掉前面的图标；「喜欢」后面那个心形装饰也去掉 */
  #recommend [class*="IconWrapper"],
  #community [class*="IconWrapper"],
  #myFavoriteMusic [class*="IconWrapper"],
  #myFavorite [class*="IconWrapper"],
  #myFavoriteMusic [class*="heartBeat"],
  #myFavoriteMusic [class*="HeartBeat"] {
    display: none !important;
  }
  /* 栏目标题：Apple Music 风格 Title Case + 加粗（四个栏目一致，选中态也用同一字重） */
  #recommend [class*="Title"],
  #community [class*="Title"],
  #myFavoriteMusic [class*="Title"],
  #myFavorite [class*="Title"] {
    font-weight: 600 !important;
  }

  /* ── 普通页面：整页背景 = 动画 mesh（amlbg，WebGL2，BACKDROP_FPS 见 backdrop.js）。
     amlbg 塞进 fixed canvas 当最底层（vendor/amlbg.js）；canvas 自带暗压，页面黑底与专辑页内联渐变让开露出这层。 ── */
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
  /* 页面自己的黑底（StyledBackground）和专辑页的内联渐变都让开，露出 mesh；全屏页里同样透明（否则退出时背景会闪回站点自己的灰色），别再给内容加蒙版。 */
  html body [class*="StyledBackground"],
  html body [class*="CoverBackgroundContainer"] {
    background: transparent !important;
  }
  /* ── 搜索框：毛玻璃 + 反白字（站点默认透明底 + 粉紫渐变环，::after 那条环也要去掉） ── */
  ${glassRule('html body .searchbox.searchbox')}
  /* 搜索建议框：用户不要（没用），整块不显示；按「里面装着 SearchResults」精确命中 PopoverWrapper / cmd-popover-wrapper。别把底栏菜单 / 歌单菜单这些同样是 Popover 的浮层一起藏了。 */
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
  /* 搜索框里的放大镜整块摘掉（用户不要）：它是 .cmd-input-prefix 里的「搜索」主按钮；藏掉后把输入框左内边距补回 12px，Enter 照样能搜索，图标本身不必保留。 */
  html body .searchbox.searchbox .cmd-input-prefix {
    display: none !important;
  }
  html body .searchbox.searchbox .cmd-input {
    padding-left: 12px !important;
  }
  html body .searchbox.searchbox input::placeholder {
    color: rgba(255, 255, 255, 0.75) !important;
  }
  html body .searchbox.searchbox .icon {
    color: rgba(255, 255, 255, 0.8) !important;
  }
  /* 弹窗 / 表单里的占位符与计数器同理（站点用 colorBlack7 = 40% 白，玻璃上读不清） */
  html body .cmd-input:not(.cmd-input-disabled)::placeholder,
  html body .cmd-input-counter:not(.cmd-input-counter-exceed) {
    color: rgba(255, 255, 255, 0.72) !important;
  }

  /* ── 按钮：全部去渐变（background-image: none）；实心主按钮用强调色前景 ── */
  html body button,
  html body [class*="cmd-button"] {
    background-image: none !important;
  }

  /* ── 毛玻璃浮层（非全屏）：不透明 token 会盖掉站点原生半透 + blur，这里统一改回半透 + 一层 blur。
     底栏和全屏底栏见下面各自那一段。 ── */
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
  /* 播放列表侧栏：站点原生是「半透 + blur(160px)」，但 #page_pc_playlist 行内 background 把它盖死了；
     行内样式无 !important，压成透明露玻璃；blur 160px 太贵，换成全局 20px。 */
  html body #page_pc_playlist {
    background: transparent !important;
  }
  ${glassRule('html body .cmd-sidesheet-inner')}
  /* 播放列表侧栏的「呈现方式」完全交还站点：贴右边、自己的 12px 左圆角、自己的 180ms 滑入 / 滑出动画、自己的投影，我们只改材质（玻璃），不调位置、不改圆角、不覆盖动画。 */

  /* ── 播放列表浮层头部的小按钮（收藏全部 / 清空 / 定位当前歌曲 …）：站点是裸图标按钮，这里给它们同一套玻璃小胶囊，和其它玻璃面一致，hover 只提亮不换材质。 ── */
  ${glassRule('html body [class*="cmd-sidesheet-header"] button', 'border-radius: 8px !important;')}

  /* ── 顶栏返回键：也做成玻璃小按钮（站点平时是描边、hover 才上底色） ── */
  ${glassRule('html body [class*="HistoryIconBackground"]')}
  /* hover 只提亮，不换材质（保持同一套质感参数） */
  html body [class*="HistoryIconBackground"]:hover {
    filter: brightness(1.35) !important;
  }

  /* ── 顶栏：返回键 + 搜索框整体居中（不再贴左边）──
     HeaderRow 是 grid，列宽写死（28 8 258 8 36 20 …），所以直接把这两个脱离网格，搜索框绝对居中，返回键贴在它左边（258/2 + 8 + 28 = 165px）。 */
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
  /* ── 实心主按钮（播放全部 / 登录 / 搜索 …）：站点红色渐变压在玻璃上很脏，改成中性白玻璃，hover 只提亮。
     带 .cmd-button-surface-dark 的主播放键保持站点自己的半透 + blur，不在这里盖。 */
  ${glassRule(
    'html body .cmd-button-surface-pri:not(.cmd-button-surface-dark), html body .cmd-button-surfacePri:not(.cmd-button-surface-dark)',
    'color: #ffffff !important;'
  )}
  html body .cmd-button-surface-pri:not(.cmd-button-surface-dark):hover,
  html body .cmd-button-surfacePri:not(.cmd-button-surface-dark):hover {
    filter: brightness(1.3) !important;
  }
  /* 侧栏选中项：站点用主色实心充填，改成半透白玻璃胶囊（.ItemContainer.active / .selected） */
  html body #contentContainer [class*="ItemContainer"][class*="active"],
  html body #contentContainer [class*="ItemContainer"].selected {
    background-color: ${SURFACE_SOFT} !important;
    background-image: none !important;
    color: #ffffff !important;
  }
  /* 「创建的歌单」选中项：站点不是给行本身染色，而是行里塞了一个 div.background 画 linear-gradient(270deg, #c81e37, #fa2d48)（暗红渐变），所以单改行的背景没用。这里把那一层换成同一个选中胶囊的底色，看起来和上面几个栏目一致，图标 / 文字仍由站点渲染。 */
  html body #contentContainer [class*="selected"] > div.background,
  html body #contentContainer [class*="selected"] > [class*="ItemBackground"] {
    background-color: ${SURFACE_SOFT} !important;
    background-image: none !important;
  }
  /* 当前播放的曲目：站点把整行文字（歌名 + 歌手）刷成粉红，压在玻璃上很脏 → 改白（.title-playing / .sub-title-playing） */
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
     站点把它塞在 flex 行里，父级是 align-items:center，但自己带了上下 margin，80px 的条里会偏 1~2px，看起来就是「没居中」。这里清掉 margin 并强制 flex 居中，图片对象仍用 object-fit:cover 裁切。 */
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
     站点已用 .cmd-button-with-icon-left 区分「图标+文字」，文字在 .cmd-button-content-left / -right 里；隐藏它、保留图标，点击区域不变。 */
  html body button.cmd-button-with-icon-left .cmd-button-content-left,
  html body button.cmd-button-with-icon-left .cmd-button-content-right {
    display: none !important;
  }

  /* ── 底栏歌名/作者：统一 22px，整条垂直居中 ── */
  html body [class*="DefaultBarWrapper"] [class*="songPlayInfo"] {
    justify-content: center !important;
    align-items: center !important;
  }
  /* 播客（声音）底栏的 songPlayInfo 里，除了歌名还残留一个 1px 竖分隔线（点赞/评论按钮被隐藏后留下的空壳），它占 25px 高，会把歌名顶上去、导致整块不垂直居中；只保留 info-wrapper，其余直接子元素隐藏。音乐底栏该子元素为空（0x0），不受影响。 */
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

  /* ── 底栏按钮：评论 / 分享 / 收藏 / 点赞 整块隐藏；收藏与播客点赞只在底栏隐藏，专辑 / 歌曲页保留。
     SQ / VIP 标识保留。 */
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
  /* ── 我的收藏页：只剩「收藏专辑」一个 tab（已购专辑早已隐藏），整条 tab 区隐藏；TabSection 外面还包了一层 HeaderSection（只有这一个子节点），两者都藏，否则中间留空隙。 ── */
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
    opacity: 1 !important;
    filter: brightness(1.25) !important;
    transition: filter 0.16s ease !important;
  }

  /* ── 进度条上的「高潮」标记点：普通底栏（slider-default）与全屏底栏（slider-vinyl）各有一个，都在 .dots 容器里的 .chorus-mark（ChorusMarkDot_*），一起隐藏；两个容器都要点。 ── */
  html body .dots .chorus-mark,
  html body [class*="ChorusMark"] {
    display: none !important;
  }

  /* ── 进度条：已播部分 = 封面采样色实色（普通 + 全屏共用）。
     backdrop.js 写 --hush-track-color；两边站点原本是前端透明 / 固定品牌红，这里统一盖成实色，未采到色时回落强调色。 */
  html body [class*="StyledSliderContainer"] .track {
    background: ${TRACK_COLOR} !important;
    opacity: 1 !important; /* 站点给 .track 设了 0.7 透明度，一并去掉，颜色才是实色 */
  }
  /* ── 音量浮层：普通页套同一套玻璃（::before 也要同色），全屏里恢复站点自己的深色浮层；.VolumnSlider .track 走歌曲色。 ── */
  ${glassRule(
    'html:not(:is(.hush-vinyl-active, .hush-vinyl-leaving)) body [class*="volumnTooltipCss"]',
    'border-radius: 8px !important;'
  )}
  html:not(:is(.hush-vinyl-active, .hush-vinyl-leaving)) body [class*="volumnTooltipCss"]::before {
    background: ${GLASS_FILL} !important;
  }
  html:is(.hush-vinyl-active, .hush-vinyl-leaving) body [class*="volumnTooltipCss"] {
    background: rgba(52, 52, 62, 1) !important;
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
  }
  html:is(.hush-vinyl-active, .hush-vinyl-leaving) body [class*="volumnTooltipCss"]::before {
    background: rgba(52, 52, 62, 1) !important;
  }
  html body [class*="VolumnSlider"] .track {
    background: ${TRACK_COLOR} !important;
  }

  /* 浮层里的滑块（音量条等别的 Slider 组件）：已播部分同样走歌曲色 */
  html body [class*="cmd-slider"] [class*="track"],
  html body [class*="cmd-slider"] [class*="Track"],
  html body [class*="cmd-slider"] [class*="fill"],
  html body [class*="cmd-slider"] [class*="Fill"] {
    background: ${TRACK_COLOR} !important;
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

  /* ── 爱心：喜欢 / 正在播放图标统一跟歌曲色（和进度条同一个变量）。 ── */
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
  /* 红心旁边的计数（站点写死 #fc3d49）也跟着歌曲色，不然绿封面下红字很跳 */
  html body .redstar-count.color-red {
    color: ${TRACK_COLOR} !important;
  }

  /* ── 评论隐藏（收藏保留，用户要收藏专辑 / 歌曲） ── */
  [class*="comment-count"],
  [title="评论"],
  [title="查看评论"] {
    display: none !important;
  }

  /* ── 列表行首播放键（序号列悬停小三角）：去掉主播放键规则画上的底 / 圆角 / 阴影 / blur，只留三角形。 ── */
  html body div.tr [class*="styledIndexCellCls"] button.play-btn {
    background: transparent !important;
    border-radius: 0 !important;
    box-shadow: none !important;
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
  }

  /* ── 序号列：数字 ↔ 三角 / 暂停 / 正在播放 之间不要硬切 ──
     站点用 visibility 直接翻，这里补 opacity / visibility 过渡（只动合成器属性，不改站点 hover 判定）。 */
  html body div.tr [class*="styledIndexCellCls"] :is(.text, .play-btn, .pause, .playing, .play-icon) {
    transition: opacity 0.14s ease, visibility 0.14s !important;
  }
  html body div.tr [class*="styledIndexCellCls"] :is(.play-btn, .pause.pause.pause),
  html body div.tr:hover [class*="styledIndexCellCls"]:has(.play) .text {
    opacity: 0 !important;
  }
  html body div.tr:hover [class*="styledIndexCellCls"] :is(.play-btn, .pause.pause.pause) {
    opacity: 1 !important;
  }
  /* 正在播放的动图 / 彩色三角：平时在，悬停时淡出换成可点的暂停键 */
  html body div.tr:hover [class*="styledIndexCellCls"] :is(.playing, .play-icon) {
    opacity: 0 !important;
  }
  /* 当前行的播放/暂停（没有 .play-btn 类）也会吃站点 60% 白的颜色，统一成白色 */
  html body div.tr [class*="styledIndexCellCls"] .play :is(svg, path, i) {
    color: #ffffff !important;
    fill: #ffffff !important;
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
    /* 封面永远居中：底栏已经没了 */
    transform: translateY(0) !important;
    width: min(56vh, 56vw) !important;
    height: min(56vh, 56vw) !important;
    display: block !important;
    box-sizing: border-box !important;
    padding: 0 !important;
    border-radius: 12px !important;
    background: none !important;
    /* 悬浮封面：Apple Music / Spotify 式软阴影 + 很淡的封面主色外发光，不加任何边框 */
    box-shadow:
      0 20px 44px rgba(0,0,0,.55),
      0 4px 14px rgba(0,0,0,.35),
      0 0 90px rgba(var(--hush-track-rgb, 255, 122, 89), .20) !important;
    translate: var(--hush-vinyl-dx, 0px) var(--hush-vinyl-dy, 0px) !important;
    rotate: var(--hush-vinyl-rot, 0deg) !important;
    /* 播放 / 暂停用 scale 属性表达（和站点的 transform 不打架）：播放满幅，暂停 / 停止缩 1/3 */
    scale: 0.67;
    transition:
      scale ${DRAWER_MOTION},
      translate 0.42s cubic-bezier(0.34, 1.56, 0.64, 1),
      rotate 0.42s cubic-bezier(0.34, 1.56, 0.64, 1),
      box-shadow 0.25s ease !important;
  }
  html.hush-playing body [class*="VinylCoverContainer"],
  html.hush-playing body [class*="VoiceCoverContainer"] {
    scale: 1;
  }
  html body [class*="VinylCoverContainer"] [class*="cover-container"] {
    width: 100% !important;
    height: 100% !important;
    padding-bottom: 0 !important;
    position: relative !important;
    overflow: hidden !important;
    border-radius: 12px !important;
  }
  /* 唱臂 + 两层黑胶唱片层隐藏，只留专辑封面 */
  html body [class*="VinylCoverContainer"] [class*="handle"],
  html body [class*="CenterImg"]:not([class*="Cover"]) {
    display: none !important;
  }

  /* ── 播客（声音）全屏封面：与音乐封面同款；结构是 VoiceCoverContainer / .cover（不是 CenterImg），所以单写。 ── */
  html body [class*="VoiceCoverContainer"] {
    scale: 0.67;
    transition: scale ${DRAWER_MOTION}, translate 0.42s cubic-bezier(0.34, 1.56, 0.64, 1) !important;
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
    border-radius: 12px !important;
    overflow: hidden !important;
    pointer-events: auto !important;
    position: relative !important;
    background-size: cover !important;
    background-position: center !important;
    transform: translateY(0) !important;
    translate: var(--hush-vinyl-dx, 0px) var(--hush-vinyl-dy, 0px) !important;
    rotate: var(--hush-vinyl-rot, 0deg) !important;
    transition:
      translate 0.42s cubic-bezier(0.34, 1.56, 0.64, 1),
      rotate 0.42s cubic-bezier(0.34, 1.56, 0.64, 1),
      box-shadow 0.25s ease !important;
    box-shadow:
      0 20px 44px rgba(0,0,0,.55),
      0 4px 14px rgba(0,0,0,.35),
      0 0 90px rgba(var(--hush-track-rgb, 255, 122, 89), .20) !important;
  }
  html body [class*="VoiceCoverContainer"] .cover::after {
    content: "";
    position: absolute;
    inset: 0;
    border-radius: inherit;
    pointer-events: none;
    box-shadow: inset 0 0 0 1px rgba(255,255,255,.10);
  }
  html body [class*="VoiceCoverContainer"] .cover img {
    width: 100% !important;
    height: 100% !important;
    border-radius: 12px !important;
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
    border-radius: 12px !important;
    overflow: hidden !important;
    transform: none !important;
    animation: none !important;
    width: 100% !important;
    height: 100% !important;
  }
  html body [class*="VinylCoverContainer"] [class*="CenterImg"][class*="Cover"]::after {
    content: "";
    position: absolute;
    inset: 0;
    border-radius: inherit;
    pointer-events: none;
    box-shadow: inset 0 0 0 1px rgba(255,255,255,.10);
  }
  html body [class*="VinylCoverContainer"] [class*="CenterImg"] img {
    border-radius: 12px !important;
  }
  /* 歌词 / 右侧信息 / 右侧操作列 / 空列 全部隐藏（都是直接子元素） */
  html body [class*="VinylPageLayoutContainer"] > :is(.display, .side, .center) {
    display: none !important;
  }

  /* ── 进全屏：普通页内容收起来（用 .hush-vinyl-active，站点 hover 时会摘掉 body.vinyl-mode）。
     站点给 should-hide-under-vinyl-mode 设 content-visibility:hidden 会让滚动位置归零，这里抬回 visible 改用 visibility 藏。 */
  body.vinyl-mode [class*="should-hide-under-vinyl-mode"],
  html.hush-vinyl-active [class*="should-hide-under-vinyl-mode"] {
    content-visibility: visible !important;
    visibility: hidden !important;
  }
  /* 序号列 / 封面图自己写了 visibility:var(...)（= visible），父级的 hidden 压不住它们，得再点一下；只点直接子节点，GIF / SVG 靠继承，不必遍历整棵子树。 */
  body.vinyl-mode [class*="should-hide-under-vinyl-mode"] div.tr [class*="styledIndexCellCls"] > *,
  body.vinyl-mode [class*="should-hide-under-vinyl-mode"] [class*="CenterImg"],
  html.hush-vinyl-active [class*="should-hide-under-vinyl-mode"] div.tr [class*="styledIndexCellCls"] > *,
  html.hush-vinyl-active [class*="should-hide-under-vinyl-mode"] [class*="CenterImg"] {
    visibility: hidden !important;
    /* 序号列自己有 0.14s visibility 过渡，进全屏这一刻必须立刻生效（压过基线规则） */
    transition: none !important;
  }
  /* 退出全屏：内容立刻可见并淡入，把整页重绘那一帧藏在封面后面；只给最外层容器挂 opacity 动画。 */
  html.hush-vinyl-leaving [class*="should-hide-under-vinyl-mode"],
  html.hush-vinyl-leaving [class*="should-hide-under-vinyl-mode"] [class*="CenterImg"],
  /* 序号列只放开播放键 / 动图，.text 让站点自己的 visibility:var() 决定
     （当前播放行的序号本来就是 hidden，别在退场时硬翻成 visible） */
  html.hush-vinyl-leaving [class*="should-hide-under-vinyl-mode"] div.tr [class*="styledIndexCellCls"] > *:not(.text),
  html.hush-vinyl-leaving [class*="should-hide-under-vinyl-mode"] [class*="styledIndexCellCls"] > *:not(.text) {
    visibility: visible !important;
    transition: none !important;
  }
  html.hush-vinyl-leaving main[class*="right-container"] {
    animation: hush-content-in 260ms cubic-bezier(0.22, 0.61, 0.36, 1) both;
  }
  @keyframes hush-content-in {
    from { opacity: 0; }
    to { opacity: 1; }
  }
  /* 站点在 CoverBackgroundContainer 里放了一层全屏 25% 黑纱（.mask, position:fixed），普通页它 opacity 0，全屏时变成 1 —— 就是全屏「比非全屏灰」的原因，直接摘掉，别让它在退场时回来。 */
  html.hush-vinyl-active [class*="CoverBackgroundContainer"] .mask {
    display: none !important;
  }
  /* ── 全屏底栏：只留一条进度线，其余全部不要 ──
     不能 display:none：player.js 的 pickPlayerButton() 靠 isLaidOut 挑按钮，藏布局会弄死键盘 ↓ / ← / → 和左右边条点按切歌，
     只能透明 + 不接鼠标。html.hush-vinyl-active 由 player.js 维护。 ── */
  html.hush-vinyl-active [class*="VinylPageBarWrapper"] .side,
  html.hush-vinyl-active [class*="VinylPageBarWrapper"] [class*="left-side"],
  html.hush-vinyl-active [class*="VinylPageBarWrapper"] [class*="middle"] button:not(.slider-vinyl):not(:has(.slider-vinyl)),
  html.hush-vinyl-active [class*="VinylPageBarWrapper"] [class*="middle"] > div:not(.slider-vinyl):not(:has(.slider-vinyl)),
  html.hush-vinyl-active [class*="VinylPageBarWrapper"] [class*="right-side"] {
    opacity: 0 !important;
    transform: translateY(12px) !important;
    pointer-events: none !important;
  }
  /* ── 全屏底栏：完全不要玻璃；整条 bar 透明且不接鼠标（里面已无可见可点元素），只剩进度条。 ── */
  html:is(.hush-vinyl-active, .hush-vinyl-leaving) [class*="VinylPageBarWrapper"] {
    display: flex !important;
    background: transparent !important;
    border: none !important;
    box-shadow: none !important;
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
    pointer-events: none !important;
    /* 站点空闲时会自己把整条底栏 display:none / 收成 opacity:0，强制留着 */
    opacity: 1 !important;
    visibility: visible !important;
  }
  html:is(.hush-vinyl-active, .hush-vinyl-leaving) [class*="VinylPageBarWrapper"] [class*="cmd-button-surface-dark"] {
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
  }
  /* ── 全屏进度线：贴死视口底部（不留边距），静止时 3px、六成不透明度，鼠标放上去由站点自己的 slider 加粗到 6px 并露出小圆点（不重写它的 hover 逻辑） ── */
  html.hush-vinyl-active [class*="StyledSliderContainer"].slider-vinyl {
    position: fixed !important;
    left: 0 !important;
    right: 0 !important;
    /* 站点自己把进度条放在 footer 里（默认 top 已定），不把 top 抬回 auto 的话 bottom 不生效，会贴到视口顶部 */
    top: auto !important;
    bottom: 0 !important;
    width: auto !important;
    margin: 0 !important;
    transform: none !important;
    transition: opacity 0.18s ease !important;
    opacity: 0.6;
    pointer-events: auto !important;
  }
  html.hush-vinyl-active:not(.hush-vinyl-leaving) [class*="StyledSliderContainer"].slider-vinyl:hover {
    opacity: 1;
  }
  /* ── 全屏手势：没有热区、没有可见控件。点封面 = 播放 / 暂停；向左拖 = 下一首，向右拖 = 上一首；向下拖 = 退出。
     静止时封面不倾斜不移动，只有手势期间才通过这四个变量倾斜 / 位移；命中阈值时 .hush-vinyl-armed 加强光晕。 ── */
  html.hush-vinyl-active body [class*="VinylCoverContainer"],
  html.hush-vinyl-active body [class*="VoiceCoverContainer"] .cover {
    cursor: grab;
    touch-action: none;
    -webkit-user-select: none;
    user-select: none;
  }
  html.hush-vinyl-dragging body [class*="VinylCoverContainer"],
  html.hush-vinyl-dragging body [class*="VoiceCoverContainer"] .cover {
    transition: none !important;
    cursor: grabbing;
  }
  html.hush-vinyl-armed body [class*="VinylCoverContainer"],
  html.hush-vinyl-armed body [class*="VoiceCoverContainer"] .cover {
    box-shadow:
      0 26px 54px rgba(0,0,0,.62),
      0 8px 20px rgba(0,0,0,.40),
      0 0 120px rgba(var(--hush-track-rgb, 255, 122, 89), .42) !important;
  }
  html.hush-vinyl-armed body [class*="VinylCoverContainer"] [class*="CenterImg"][class*="Cover"]::after,
  html.hush-vinyl-armed body [class*="VoiceCoverContainer"] .cover::after {
    box-shadow:
      inset 0 0 0 1px rgba(255,255,255,.18),
      inset 0 0 32px rgba(var(--hush-track-rgb, 255, 122, 89), .16) !important;
  }
  /* 切歌成功后的“发新牌”入场：从拖拽方向的另一侧弹回来；只动内层画芯，不跟外层拖拽变量打架。 */
  @keyframes hush-deal-next {
    from { translate: 9% 0; rotate: 2deg; scale: .97; opacity: .62; }
    to { translate: 0 0; rotate: 0deg; scale: 1; opacity: 1; }
  }
  @keyframes hush-deal-prev {
    from { translate: -9% 0; rotate: -2deg; scale: .97; opacity: .62; }
    to { translate: 0 0; rotate: 0deg; scale: 1; opacity: 1; }
  }
  html.hush-vinyl-deal-next body [class*="VinylCoverContainer"] [class*="CenterImg"][class*="Cover"] {
    animation: hush-deal-next 340ms cubic-bezier(0.22, 0.8, 0.24, 1) both !important;
  }
  html.hush-vinyl-deal-prev body [class*="VinylCoverContainer"] [class*="CenterImg"][class*="Cover"] {
    animation: hush-deal-prev 340ms cubic-bezier(0.22, 0.8, 0.24, 1) both !important;
  }
  html.hush-vinyl-deal-next body [class*="VoiceCoverContainer"] .cover img {
    animation: hush-deal-next 340ms cubic-bezier(0.22, 0.8, 0.24, 1) both !important;
  }
  html.hush-vinyl-deal-prev body [class*="VoiceCoverContainer"] .cover img {
    animation: hush-deal-prev 340ms cubic-bezier(0.22, 0.8, 0.24, 1) both !important;
  }
  /* 退出全屏：全屏那一层先淡出，等它透明了再撤 .hush-vinyl-active。
     我们的 !important 几何（.cover-area 铺满视口、封面固定 min(56vh,56vw)）把站点自己的退场动画压住了，时长与 player.js 的 VINYL_LEAVE_SWAP / VINYL_LEAVE_TOTAL 对齐，别提前撤类。 */
  html.hush-vinyl-leaving body [class*="VinylCoverContainer"],
  html.hush-vinyl-leaving body [class*="VoiceCoverContainer"],
  html.hush-vinyl-leaving [class*="VinylPageBarWrapper"],
  html.hush-vinyl-leaving body [class*="StyledSliderContainer"].slider-vinyl,
  html.hush-vinyl-leaving .slider-vinyl {
    opacity: 0 !important;
    transition: opacity 180ms ease-out !important;
    pointer-events: none !important;
  }
  /* 播客的 .cover 自己写了 pointer-events:auto，父级的 none 拦不住它 */
  html.hush-vinyl-leaving body [class*="VoiceCoverContainer"] .cover {
    pointer-events: none !important;
  }
  /* 全屏页里的菜单（歌词菜单等）恢复站点的不透明底：全屏不要玻璃 */
  html:is(.hush-vinyl-active, .hush-vinyl-leaving) [class*="VinylPageContainer"] [class*="StyledMenu"] {
    background: var(--colorBackgroundWhite) !important;
    background-image: none !important;
    border: 0 !important;
    box-shadow: none !important;
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
  }
  /* 站点退场期间别让站点自己的左上角退出按钮闪回来，也别让站点的黑纱 / 背景色回来（hush-vinyl-active 200ms 撤、hush-vinyl-leaving 380ms 清，见 player.js 的 VINYL_LEAVE_*），两条规则都要留着。 */
  html.hush-vinyl-leaving [class*="VinylPageContainer"] .page-header {
    display: none !important;
  }
  html.hush-vinyl-leaving [class*="CoverBackgroundContainer"] .mask {
    display: none !important;
  }
  /* 鼠标靠到站点自己的左上角退出按钮时站点会退出 vinyl-mode，别让普通底栏冒出来 */
  html.hush-vinyl-active footer [class*="DefaultBarWrapper"] {
    display: none !important;
  }

  /* ── 侧边栏：悬浮抽屉（不占内容宽度）；平时滑出屏幕，鼠标靠近左边缘或已在侧栏上才滑回。
     .hush-sidebar-show 由 player.js 的 mousemove（rAF 节流）维护；全屏时一律收起。 ── */
  html body div:has(> #contentContainer) {
    width: 0 !important;
    min-width: 0 !important;
    background: transparent !important;
  }
  html body [class*="normalResizeHandler"] {
    display: none !important;
  }
  /* 站点给内容区写死 flex: 1 0 852px; width: 852px（≥852 才不溢出，窄窗口会被裁掉右侧）：
     侧栏已经改成悬浮抽屉、不占宽度，内容区可以也应该跟着窗口收窄。 */
  html body [class*="RightContainer"] {
    flex: 1 1 auto !important;
    width: auto !important;
    min-width: 0 !important;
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

  /* ── 普通底栏：毛玻璃 + 自动收起，鼠标靠近视口底部才滑出；用 translate 而不是 display，避免重新排版。
     .hush-bar-show 由 player.js 维护；拖动进度条（鼠标按下）期间不收起；全屏底栏不要玻璃。 ── */
  ${glassRule(
    'html:not(.hush-vinyl-active) body footer [class*="DefaultBarWrapper"]',
    'box-shadow: inset 0 1px 0 ' + GLASS_EDGE_COLOR + ' !important; transition: transform ' +
      DRAWER_MOTION + ' !important;',
    '0'
  )}
  html:not(.hush-bar-show) body footer [class*="DefaultBarWrapper"] {
    transform: translateY(110%) !important;
    pointer-events: none !important;
  }

  /* ── 顶栏（返回箭头 + 搜索框）：脱离布局悬浮，平时收起，鼠标靠近视口顶部才滑出；原本 72px 高度让给内容。 ── */
  html body div:has(> [class*="HeaderRow"]) {
    position: fixed !important;
    left: 0 !important;
    right: 0 !important;
    top: 0 !important;
    width: 100% !important;
    z-index: 998 !important;
    /* 用 top 而不是 transform：祖先跑 transform 会让后代搜索框的 backdrop-filter 延后到动画结束才画出来；top 走布局重绘（只这一条 72px 条）。 */
    transition: top ${DRAWER_MOTION} !important;
  }
  html:not(.hush-header-show) body div:has(> [class*="HeaderRow"]) {
    top: -80px !important;
    pointer-events: none !important;
  }
  /* 全屏里搜索框同样可以从顶部滑出：应用 .hush-header-show 时恢复被 should-hide-under-vinyl-mode 藏掉的顶栏 */
  html.hush-vinyl-active.hush-header-show body div:has(> [class*="HeaderRow"]) {
    top: 0 !important;
    z-index: 1005 !important;
  }
  html.hush-vinyl-active.hush-header-show body div:has(> [class*="HeaderRow"]),
  html.hush-vinyl-active.hush-header-show body [class*="HeaderRow"] {
    visibility: visible !important;
    content-visibility: visible !important;
    pointer-events: auto !important;
  }

  /* ── 歌单 / 专辑页下拉时顶部浮出的粘性操作条：隐藏；页头本身照旧。 ── */
  html body [class*="StickyOper"] {
    display: none !important;
  }

  /* ── 全屏顶栏（站点自己的左上角退出按钮 .page-header）：直接隐藏；Esc 仍可退出（见 player.js）。 ── */
  html.hush-vinyl-active .page-header {
    display: none !important;
  }
  /* 减少动效偏好：全屏发牌 / 拖拽弹簧直接走淡入或即时状态，不做大幅位移 / 过冲。 */
  @media (prefers-reduced-motion: reduce) {
    html.hush-vinyl-deal-next body [class*="VinylCoverContainer"] [class*="CenterImg"][class*="Cover"],
    html.hush-vinyl-deal-prev body [class*="VinylCoverContainer"] [class*="CenterImg"][class*="Cover"],
    html.hush-vinyl-deal-next body [class*="VoiceCoverContainer"] .cover img,
    html.hush-vinyl-deal-prev body [class*="VoiceCoverContainer"] .cover img {
      animation: none !important;
    }
    html body [class*="VinylCoverContainer"],
    html body [class*="VoiceCoverContainer"],
    html body [class*="VoiceCoverContainer"] .cover {
      transition-duration: 0.01ms !important;
    }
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
// 只列不被下面 SURFACE_OVERRIDES / ACCENT_OVERRIDES 覆盖的那些。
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

// 背景类 token 按层次分层：页面底色 < 卡片 / 弹窗 < 菜单 / 浮层 < tooltip；文字 / 图标 / 描边沿用官方 dark。
const SURFACE_OVERRIDES = {
  colorBackground: BG_BASE, // 页面主背景
  colorBackgroundWhite: BG_ELEVATED, // 菜单 / 浮层背景
  colorFunction3: BG_ELEVATED, // StyledMenu 背景
  colorFunction4: BG_SURFACE, // 卡片 / 弹窗 / 底部播放栏等表面
  colorFunction6: BG_ELEVATED, // 侧滑面板
  colorFunction17: BG_SURFACE, // 表面
  colorFunction15: BG_TOOLTIP, // tooltip，保留一点层次
};

// 只替换品牌主色家族（图标 / 进度 / 红心 / 按钮渐变 / 侧栏选中 / tab 下划线 / 徽标）；语义色保持站点原样。
// 色值走 var(--hush-track-rgb)，白黑封面色不足时 backdrop.js 会往主题 accent 混；值带逗号，一律用模板串拼。
const ACCENT_OVERRIDES = {
  colorPrimary1: `rgba(${TRACK_RGB},1)`,
  colorPrimary2: `rgba(${TRACK_RGB},0.9)`,
  colorPrimary3: `rgba(${TRACK_RGB},0.8)`,
  colorPrimary4: `rgba(${TRACK_RGB},0.6)`,
  colorPrimary5: `rgba(${TRACK_RGB},0.4)`,
  colorPrimary6: `rgba(${TRACK_RGB},0.3)`,
  colorPrimary7: `rgba(${TRACK_RGB},0.1)`,
  colorPrimary8: `rgba(${TRACK_RGB},0.08)`,
  // 实心按钮的渐变两端：同一个色的 100% / 72%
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
// 别改存储 key（netease-hider-*）：会让用户已有的开关状态丢失。唯一来源在 util.js 的 HUSH_KEYS。
const STORAGE_KEY = HUSH_KEYS.netease;
// 站点自己的主题偏好 key：页面脚本执行前写成 dark，站点就会直接按深色挂载（不闪白）
const THEME_KEY = 'currentTheme';
// 站点原本的主题偏好：开插件时改成 dark，关插件时必须放回去（站点启动就读这个 key）。
const THEME_ORIG_KEY = 'hush-theme-orig';
// 同源 localStorage 镜像：让页面脚本执行前就能同步决定是否进入深色，避免闪白。
const MIRROR_KEY = 'netease-hider-mirror';

// token 表 → CSS 自定义属性声明串（复用：:root 主题 / 全屏页容器 / <html> 行内）
function tokenDecls(tokens, important) {
  return Object.keys(tokens)
    .map((name) => `--${name}:${tokens[name]}${important ? ' !important' : ''};`)
    .join('');
}

// 站点会往 <html> 写行内 token，全屏页还会把整套 token 重定义在 [class*="VinylPageContainer"] 上，
// 所以用 !important 盖掉并并上这个容器。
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

// 关闭时把浅色 token 写回行内，顶掉站点在挂载时写入的深色行内值（currentTheme 已被写成 dark）。
function applyLightTokensInline() {
  const el = document.documentElement;
  if (!el) return;
  Object.keys(LIGHT_TOKENS).forEach((name) => {
    el.style.setProperty('--' + name, LIGHT_TOKENS[name]);
  });
}

function applyDarkTheme() {
  if (lsGet(THEME_ORIG_KEY) === null) {
    const cur = lsGet(THEME_KEY);
    if (cur) lsSet(THEME_ORIG_KEY, cur);
  }
  setThemeStyle(THEME_TOKENS);
  document.documentElement.style.colorScheme = 'dark';
  lsSet(THEME_KEY, 'dark');
}

function applyLightTheme() {
  clearThemeStyle();
  applyLightTokensInline();
  document.documentElement.style.colorScheme = 'light';
  lsSet(THEME_KEY, lsGet(THEME_ORIG_KEY) || 'light');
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
