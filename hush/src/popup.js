// Hush — Popup Script
//
// 两个无文字磁贴，撑满 popup，中间一条 1px 细线，靠颜色区分功能：
//   网易云 = 白底 + 红 logo ⇄ 彩虹底图 + 白 logo
//   HN     = 橙底 + 白 Y   ⇄ 黑底 + 橙 Y
// 材质/动画全在 popup.html 的 CSS 里；这里只负责「读配置 → 绑点击 → 存 → 通知当前标签页」。
//
// 存储 key 与配置读取都走 netease/util.js（唯一来源、带错误回落），
// 主题色从 netease/omarchy-theme.js 来（theme-sync.sh 生成）。
//
// classic script 共享全局作用域：chrome.storage 可能不存在（例如扩展刚被更新），
// 所以读配置一律用 util.js 的 readHushConfig。

const neteaseBtn = document.getElementById('neteaseBtn');
const hnBtn = document.getElementById('hnBtn');

// popup 是独立文档：把主题色写进 CSS 变量，磁贴才能跟着换主题一起变。
// 兜底值在 CSS 的 :root 里，这里只写「主题里真正有的两样」。
function applyThemeVars() {
  if (typeof HUSH_THEME === 'undefined') return;
  const root = document.documentElement.style;
  root.setProperty('--hush-bg', HUSH_THEME.background);
  root.setProperty('--hush-fg', HUSH_THEME.foreground);
  root.setProperty(
    '--hush-hairline',
    `rgba(${hexToRgbParts(HUSH_THEME.foreground, '202, 211, 245')}, 0.1)`
  );
}

applyThemeVars();

// 开关状态：类名只用来切视觉，语义状态给 aria-pressed（读屏能念出来）
function updateUI(btn, enabled) {
  btn.classList.toggle('on', enabled);
  btn.setAttribute('aria-pressed', String(enabled));
}

// 只有当前标签页是对应站点时才发消息，避免 "Receiving end does not exist"。
async function sendToActiveTab(hosts, message) {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.url || !hosts.some((h) => tab.url.includes(h))) return;
    await chrome.tabs.sendMessage(tab.id, message);
  } catch (error) {
    // 页面没有注入 content script（比如刚装好还没刷新）时忽略即可
  }
}

function saveConfig(key, config) {
  return new Promise((resolve) => {
    try {
      chrome.storage.sync.set({ [key]: config }, resolve);
    } catch (e) {
      resolve();
    }
  });
}

// 两个磁贴是同一套逻辑，只有 key / 元素 / host / 消息名不同 —— 合成一个工厂，别写两遍。
async function initToggle({ key, btn, hosts, action }) {
  let enabled = (await readHushConfig(key)).enabled;
  updateUI(btn, enabled);
  btn.addEventListener('click', async () => {
    enabled = !enabled;
    updateUI(btn, enabled); // 先给视觉反馈，别等存储往返
    await saveConfig(key, { enabled });
    await sendToActiveTab(hosts, { action, enabled });
  });
}

// 三个 <script> 都在 </body> 末尾，DOM 已经解析完，不需要等 DOMContentLoaded。
// 首帧之后再加 .ready：在那之前 CSS 关掉了过渡，避免「已关闭」的开关先闪一下开态。
Promise.all([
  initToggle({ key: HUSH_KEYS.netease, btn: neteaseBtn, hosts: ['music.163.com'], action: 'updateConfig' }),
  initToggle({ key: HUSH_KEYS.hn, btn: hnBtn, hosts: ['news.ycombinator.com'], action: 'updateHnConfig' }),
]).catch((e) => console.error(e)).finally(() => document.body.classList.add('ready'));
