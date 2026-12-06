// Hush — 文案层
// 中文 UI → 英文、隐藏不要的 tab 与徽标。纯 DOM 改写、幂等。
// 由 boot.js 的 syncUi() 在站点重渲染后节流重跑。

// ─────────────────────────────────────────────────────────────
// 侧栏改名：关注 / 喜欢 / 收藏（去掉前面的图标，栏目内页标题同步改）
// 站点是 SPA，导航时会重渲染，用 MutationObserver 节流后重跑；
// 不用 TreeWalker（曾把页面卡死）。
// ─────────────────────────────────────────────────────────────

// 侧栏分组标题（带数量，如「创建的歌单 23」）→ 英文分区标题（保留数量）
const SIDEBAR_GROUP = { from: '创建的歌单', to: 'PLAYLISTS' };
// 侧栏三条：显示文案直接复用下面的 RENAME_TEXT（数据只留一份）
// 通用 UI 文案 → English（Apple Music 式 Title Case；不含歌名 / 专辑名等动态内容）
const RENAME_TEXT = {
  // 侧栏 / 页面大标题
  '我喜欢的音乐': 'Favorites',
  '我的收藏': 'Collection',
  '我的关注': 'Following',
  '喜欢': 'Likes',
  '收藏': 'Collection',
  '关注': 'Follow',
  '已关注': 'Following',
  '粉丝': 'Followers',
  // 子页面 tab / 标题
  '综合': 'All',
  '单曲': 'Songs',
  '歌单': 'Playlists',
  '声音': 'Podcasts',
  '歌词': 'Lyrics',
  '视频': 'Videos',
  '歌曲': 'Songs',
  '专辑': 'Albums',
  '评论': 'Comments',
  '收藏者': 'Subscribers',
  '全部': 'All',
  '歌手': 'Artists',
  '用户': 'Users',
  '笔记': 'Notes',
  '播客': 'Podcasts',
  '歌手详情': 'Artist Bio',
  '相似歌手': 'Similar Artists',
  '演出': 'Shows',
  // 表格 / 通用控件
  '标题': 'Title',
  '时长': 'Duration',
  '热度': 'Plays',
  '播放全部': 'Play',
  '播放': 'Play',
  '新建歌单': 'New Playlist',
  '后退': 'Back',
  '下载': 'Download',
  '分享': 'Share',
  '更多': 'More',
  '更多操作': 'More',
  '最近一周': 'Past Week',
  '所有时间': 'All Time',
  // 搜索页标签 / 区块
  '播单': 'Shows',
  '最近爱听': 'Recently Played',
  '最近听过': 'Recently Listened',
  '万人评论': '10K+ Comments',
  '万人收藏': '10K+ Saves',
  '纯音乐': 'Instrumental',
};
const SIDEBAR_RENAME = [
  ['#community', '我的关注'],
  ['#myFavoriteMusic', '我喜欢的音乐'],
  ['#myFavorite', '我的收藏'],
].map(([sel, key]) => [sel, RENAME_TEXT[key] || key]); // 查不到就保留原文，别渲染 undefined
// 「评论 / 收藏者 / 已购专辑」标签（tab）无稳定类名，按文字匹配（允许尾部计数）
// 站点会渲染成「评论 1.2万」「收藏者 3,214」这种带千分位 / 万字的计数，一并认。
const HIDE_TABS_RE = /^(评论|收藏者|已购专辑|收藏专辑)\s*[\d.,]*(万|亿|w|k|\+)?$/i;
// 小徽标：只藏「已购」（用户要求保留 VIP / 音质 SQ 标识）
const HIDE_TAG_RE = /^已购/;

// 在有限深度内替换文本节点里的子串（不用 TreeWalker，避免卡死）。
function replaceTextDeep(el, from, to, depth) {
  if ((depth || 0) > 3) return false;
  for (let i = 0; i < el.childNodes.length; i++) {
    const node = el.childNodes[i];
    if (node.nodeType === 3) {
      if (node.textContent.indexOf(from) !== -1) {
        node.textContent = node.textContent.replace(from, to);
        return true;
      }
    } else if (node.nodeType === 1 && replaceTextDeep(node, from, to, (depth || 0) + 1)) {
      return true;
    }
  }
  return false;
}

// ─────────────────────────────────────────────────────────────
// 文案改写：中文 UI → 英文（Apple Music 式 Title Case）
// 站点是 SPA，导航会重渲染，所以由 MutationObserver 节流后整体重跑一遍。
// 每个子函数都先看「这一页有没有相关节点」，没有就立刻返回；全部幂等，
// 只在值真的不同时写 DOM，避免无意义的变更 / 重排。
// ─────────────────────────────────────────────────────────────

// tab 的匹配顺序（长词在前），文案本身取自 RENAME_TEXT，避免同一份翻译写两遍。
// 匹配规则：文字等于标题，或标题后紧跟数字（「歌曲 50」）。
const TAB_ORDER = [
  '专辑详情', '歌手详情', '相似歌手', '最近爱听', '最近听过',
  '综合', '单曲', '歌单', '声音', '播单', '歌词', '视频', '歌曲',
  '专辑', '全部', '歌手', '用户', '笔记', '播客',
  '关注', '最近一周', '所有时间',
];
// tab 里个别标题和通用文案不同（不能复用 RENAME_TEXT 的那份翻译）
const TAB_EXTRA = { '专辑详情': 'Details', '关注': 'Following' };

function tabLabel(zh) {
  return TAB_EXTRA[zh] || RENAME_TEXT[zh];
}

// 侧栏 tab：只改标题文字，保留数量（「创建的歌单 23」→「PLAYLISTS 23」）
function renameSidebarEntries() {
  SIDEBAR_RENAME.forEach(([sel, label]) => {
    const item = document.querySelector(sel);
    if (!item) return;
    const title = item.querySelector('[class*="Title"]');
    if (title && title.textContent.trim() !== label) title.textContent = label;
  });
}

function renameSidebarGroup() {
  const title = document.querySelector('[class*="LeftScrollContainer"] [class*="TitleContent"]');
  if (title && title.textContent.indexOf(SIDEBAR_GROUP.from) !== -1) {
    replaceTextDeep(title, SIDEBAR_GROUP.from, SIDEBAR_GROUP.to, 0);
  }
}

// 页面内 tab（.cmd-tabs-tab）：标题后常带数字 <sup>，只换标题、保留数字。
// 先跳过要隐藏的那几个（HIDE_TABS_RE），免得白改一遍再藏。
function renamePageTabs() {
  const tabs = document.querySelectorAll('.cmd-tabs-tab');
  if (!tabs.length) return;
  tabs.forEach((tab) => {
    const text = tab.textContent.replace(/\s+/g, '');
    if (HIDE_TABS_RE.test(text)) return;
    for (let i = 0; i < TAB_ORDER.length; i++) {
      const from = TAB_ORDER[i];
      const rest = text.slice(from.length);
      if (text === from || (text.startsWith(from) && /^\d/.test(rest))) {
        replaceTextDeep(tab, from, tabLabel(from), 0);
        break;
      }
    }
  });
}

// 关注页（社区）：左上角标题「关注」→ Following；右上角「发布」按钮隐藏
function renameCommunityPage() {
  const root = document.querySelector('#page_pc_community');
  if (!root) return;
  const title = root.querySelector('[class*="HeaderWrapper"] .title');
  if (title && title.textContent.trim() === '关注') title.textContent = 'Following';
  // 「发布」按钮由 SKIN_CSS 的 button:has(.post-icon) 隐藏，JS 不再重复设置内联样式
}

// 用户主页计数标签：关注 / 粉丝
function renameUserCounts() {
  document.querySelectorAll('.sns-cnt .follow, .sns-cnt .fans').forEach((el) => {
    replaceTextDeep(el, '关注', 'Following', 0);
    replaceTextDeep(el, '粉丝', 'Followers', 0);
  });
}

// 底栏弹出的播放列表侧栏（#page_pc_playlist）：标题 + 收藏全部 / 清空
function renameQueueSheet() {
  const sheet = document.querySelector('#page_pc_playlist');
  if (!sheet) return;
  const head = sheet.querySelector('[class*="HeaderWrapper"] .left');
  if (head) replaceTextDeep(head, '播放列表', 'Queue', 0);
  sheet.querySelectorAll('[class*="HeaderWrapper"] .right .icon').forEach((ic) => {
    replaceTextDeep(ic, '收藏全部', 'Save All', 0);
    replaceTextDeep(ic, '清空', 'Clear', 0);
  });
}

// 专辑 / 歌单信息里的日期后缀：「2024-11-10创建」→「… Created」
function renameTimestamps() {
  document.querySelectorAll('.time').forEach((el) => {
    replaceTextDeep(el, '创建', ' Created', 0);
    replaceTextDeep(el, '发布', ' Released', 0);
  });
}

// 搜索页（#page_pc_search_result）：前缀类通用文案
// （歌手：/ 歌单：/ 单曲: / 粉丝: / 播放：/ 播单：/ 的相关搜索如下）
const SEARCH_PREFIX_RENAME = [
  ['的相关搜索如下', 'Related searches'],
  ['歌手：', 'Artist: '], ['歌手:', 'Artist: '],
  ['歌单：', 'Playlist: '], ['歌单:', 'Playlist: '],
  ['单曲:', 'Songs: '], ['单曲：', 'Songs: '],
  ['粉丝:', ' Followers: '], ['粉丝：', ' Followers: '],
  ['播放：', 'Plays: '], ['播放:', 'Plays: '],
  ['播单：', 'Show: '], ['播单:', 'Show: '],
];

// 13 条前缀合成一条正则，只对「命中了才有事可做」的文本节点动手
const SEARCH_PREFIX_RE = new RegExp(
  SEARCH_PREFIX_RENAME.map(([from]) => from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'),
  'g'
);
const SEARCH_PREFIX_MAP = new Map(SEARCH_PREFIX_RENAME);

function renameSearchPage() {
  const root = document.querySelector('#page_pc_search_result');
  if (!root) return;
  root.querySelectorAll('*').forEach((el) => {
    for (let i = 0; i < el.childNodes.length; i++) {
      const node = el.childNodes[i];
      if (node.nodeType !== 3) continue;
      const t = node.textContent;
      if (!SEARCH_PREFIX_RE.test(t)) continue;
      node.textContent = t.replace(SEARCH_PREFIX_RE, (m) => SEARCH_PREFIX_MAP.get(m) || m);
    }
  });
}

// 表格表头：`.th` 的 textContent 会混入排序提示（如「标题默认」），
// 所以直接改里面的叶子 `.title`。只有「专辑」是单数、和 RENAME_TEXT 里的
// 通用表不同，其余全部复用 RENAME_TEXT。
const TABLE_HEAD_OVERRIDE = { '专辑': 'Album' };

function renameTableHeaders() {
  document.querySelectorAll('main .th .title').forEach((el) => {
    const t = el.textContent.trim();
    const label = TABLE_HEAD_OVERRIDE[t] || RENAME_TEXT[t];
    if (label && el.textContent !== label) el.textContent = label;
  });
}

// 通用扫描：精确文案改名 + 隐藏不要的 tab / 徽标。
// `.cmd-tabs-tab` 在这里出现一次是有意的：tab 那趟只处理「标题 + 数字」，
// 而文字恰好等于某个键（例如单独一个「播放」）的 tab 只有这趟能命中。
const GENERIC_SELECTOR =
  '[role="tab"], .cmd-tabs-tab, .cmd-tag, [class*="TagWrapper"], ' +
  '#contentContainer [class*="Tab"], #contentContainer [class*="Title"], ' +
  'main [class*="Tab"], main [class*="Title"]:not([class*="TitleCell"]), ' +
  'main [class*="TabSection"] button, main .tag .text, main button, h1, h2, h3';

// 「评论 / 收藏者 / 已购」这类隐藏只对**真正的 tab 与徽标容器**生效。
// 以前是任何命中 GENERIC_SELECTOR 的元素都藏 —— 用户自己的歌单/专辑恰好叫
// 「评论」「已购专辑」时会被永久隐藏（而且 SPA 复用节点后行内 display:none 会跟着跑）。
const TAB_SCOPE_SELECTOR =
  '[role="tab"], [role="tablist"], .cmd-tabs, .cmd-tabs-tab, .tag, .cmd-tag, ' +
  '[class*="TagWrapper"], [class*="TabSection"], [class*="Tabs"]';

function isTabish(el) {
  return !!el.closest(TAB_SCOPE_SELECTOR);
}

function renameGeneric() {
  document.querySelectorAll(GENERIC_SELECTOR).forEach((el) => {
    const text = el.textContent.trim();
    if ((HIDE_TABS_RE.test(text) || HIDE_TAG_RE.test(text)) && isTabish(el)) {
      if (el.style.display !== 'none') el.style.display = 'none';
      return;
    }
    const next = RENAME_TEXT[text];
    if (!next || el.textContent === next) return;
    if (el.children.length) {
      // 图标 + 文字的按钮 / 带子节点的标题：只替换文字节点，别动子元素
      replaceTextDeep(el, text, next, 0);
    } else {
      el.textContent = next;
    }
  });
}

// 底栏小封面：站点给的是 40x40 缩略图，而显示框是 60x60 —— 放大 1.5 倍必然糊。
// 用共享的 imageThumbUrl 换成 200x200（幂等；站点重渲染写回低清时下一次 syncUi 再补）。
const BAR_COVER_SIZE = 200;

function upscaleBarCover() {
  document.querySelectorAll('[class*="BarWrapper"] [class*="vinylImgCls"] img').forEach((img) => {
    const src = img.getAttribute('src');
    const next = imageThumbUrl(src, BAR_COVER_SIZE);
    if (next && next !== src) img.setAttribute('src', next);
  });
}

function applyRenames() {
  upscaleBarCover();
  renameSidebarEntries();
  renameSidebarGroup();
  renamePageTabs();
  renameCommunityPage();
  renameUserCounts();
  renameQueueSheet();
  renameTimestamps();
  renameSearchPage();
  renameTableHeaders();
  renameGeneric();
}
