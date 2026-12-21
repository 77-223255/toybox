// Hush — Hacker News Content Script（popup 橙色按钮控制）：深色 + 大字号。
// 站点是上古 table 布局，颜色有 CSS 也有 bgcolor 属性，统一用 !important 压过。
// 橙色是 HN 的标志必须保留：顶栏是 <td bgcolor="#ff6600">，只改 #hnmain 与链接色，绝不碰顶栏背景。

const STORAGE_KEY = HUSH_KEYS.hn;
const STYLE_ID = 'hush-hn-style';
// document_start 时 chrome.storage 尚未返回，只能靠同源镜像预判，避免关态先闪深色。
const MIRROR_KEY = 'hush-hn-mirror';

const HN_ORANGE = '#ff6600'; // 标志性橙色，保留
const HN_ORANGE_TEXT = '#ff8a3d'; // 深色底上更易读的橙色（评论链接）
const BG_BASE = '#121212'; // 页面底色
const BG_MAIN = '#1b1b1b'; // #hnmain 内容底色
const TEXT = '#d6d6d6';
const TEXT_STRONG = '#ececec';
const TEXT_MUTED = '#8a8a8a';
const LINK = '#cfcfcf';
const LINK_VISITED = '#7d7d7d';

const HN_CSS = `
  /* 底色：body / 内容表。顶栏那格是 bgcolor="#ff6600"，只改 #hnmain 不会动到它。 */
  html, body { background: ${BG_BASE} !important; }
  #hnmain { background-color: ${BG_MAIN} !important; }

  /* ── 字号整体调大 ─────────────────────────────────────────── */
  body,
  td,
  .default,
  .comment,
  .commtext,
  .title,
  .titleline,
  .storylink,
  .subtext,
  .comhead,
  .pagetop,
  .yclinks {
    font-size: 15px !important;
    line-height: 1.55 !important;
  }
  .title,
  .titleline,
  .titleline > a,
  .storylink {
    font-size: 17px !important;
    line-height: 1.45 !important;
  }
  .comment,
  .commtext,
  .default {
    font-size: 15px !important;
    line-height: 1.65 !important;
  }
  .subtext,
  .comhead {
    font-size: 13px !important;
    line-height: 1.5 !important;
  }
  .pagetop {
    font-size: 14px !important;
    line-height: 1.4 !important;
  }

  /* ── 文字颜色 ─────────────────────────────────────────────── */
  body, td, #hnmain, .default, .comment, .commtext, .title, .titleline {
    color: ${TEXT} !important;
  }
  .subtext,
  .subtext a:link,
  .subtext a:visited,
  .comhead,
  .comhead a:link,
  .comhead a:visited,
  .score,
  .age,
  .yclinks,
  .yclinks a:link,
  .yclinks a:visited {
    color: ${TEXT_MUTED} !important;
  }

  /* ── 链接 ─────────────────────────────────────────────────── */
  a:link, a:visited { color: ${LINK} !important; }
  a:hover { color: ${HN_ORANGE} !important; }

  /* 首页 / 列表里的标题链接：正文用亮色，已访问的压暗 */
  .title a:link,
  .storylink:link,
  .titleline > a:link { color: ${TEXT_STRONG} !important; }
  .title a:visited,
  .storylink:visited,
  .titleline > a:visited { color: ${LINK_VISITED} !important; }

  /* 评论里的链接用品牌橙，深色下更醒目、也呼应顶栏 */
  .comment a:link,
  .commtext a:link { color: ${HN_ORANGE_TEXT} !important; }
  .comment a:visited,
  .commtext a:visited { color: #b34700 !important; }
  .comment a:hover,
  .commtext a:hover { color: ${HN_ORANGE} !important; }

  /* 顶栏文字保持白字 / 白链接（橙底），不要被通用链接色污染 */
  .pagetop,
  .pagetop a:link,
  .pagetop a:visited,
  .pagetop a:hover { color: #ffffff !important; }
  .hnname a:link,
  .hnname a:visited { color: #ffffff !important; }

  /* 「More」链接：品牌橙 */
  .morelink,
  a.morelink:link,
  a.morelink:visited { color: ${HN_ORANGE} !important; }

  /* ── 其它小件 ─────────────────────────────────────────────── */
  /* 评论树左侧的缩进条本来用 s.gif 撑宽，保持透明即可；这里只统一分隔线颜色 */
  .athing.comtr td,
  .athing.comtr .comhead { background: transparent !important; }
  .votelinks a:hover { color: ${HN_ORANGE} !important; }
  input, textarea, select {
    background: #202020 !important;
    color: ${TEXT} !important;
    border: 1px solid #3a3a3a !important;
  }
`;

function applyStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const parent = document.head || document.documentElement;
  if (!parent) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = HN_CSS;
  parent.appendChild(style);
}

function removeStyle() {
  const style = document.getElementById(STYLE_ID);
  if (style) style.remove();
}

let hnRootWait = null;

function enable() {
  if (!document.head && !document.documentElement) {
    if (!hnRootWait) {
      hnRootWait = new MutationObserver(() => {
        if (!document.documentElement) return;
        hnRootWait.disconnect();
        hnRootWait = null;
        enable();
      });
      hnRootWait.observe(document, { childList: true });
    }
    return;
  }
  applyStyle();
  lsSet(MIRROR_KEY, '1');
}

function disable() {
  if (hnRootWait) {
    hnRootWait.disconnect();
    hnRootWait = null;
  }
  removeStyle();
  lsSet(MIRROR_KEY, '0');
}

function getConfig() {
  return readHushConfig(STORAGE_KEY);
}

// 没写过镜像（首次安装 / 刚升级）按「开」算：插件默认就是开的，别让它先闪一下浅色。
if (lsGet(MIRROR_KEY) !== '0') enable();

let hnToggledByUser = false;

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'updateHnConfig') {
    hnToggledByUser = true;
    if (request.enabled) enable();
    else disable();
    sendResponse({ success: true });
  }
});

(async function init() {
  const config = await getConfig();
  if (hnToggledByUser) return;
  if (config.enabled) enable();
  else disable();
})();
