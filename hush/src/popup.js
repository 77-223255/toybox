// Hush — popup：读配置 → 绑点击 → 存 → 通知当前标签页；材质 / 动画都在 popup.html 的 CSS。
// 主题色来自 netease/omarchy-theme.js（theme-sync.sh 生成）。
// 存储 key 与配置读取一律走 netease/util.js（HUSH_KEYS / readHushConfig，带错误回落）：
// classic script 共享全局作用域，chrome.storage 可能不存在（如扩展刚更新）。

const neteaseBtn = document.getElementById('neteaseBtn');
const hnBtn = document.getElementById('hnBtn');

// popup 是独立文档，主题色要自己写进 CSS 变量。
// 兜底值在 CSS :root；这里写 bg / fg / 由 fg 算出的描边。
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
    // 页面没注入 content script 时忽略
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

// 两个磁贴共用工厂，只有 key / btn / hosts / action 不同，别写两遍。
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

// 脚本都在 </body> 末尾，不需要等 DOMContentLoaded。
// 两套配置都落定后再揭晓：待定期间 CSS 保持中性空态，避免错态首帧。
function revealTiles() {
  document.body.classList.add('ready');
}

Promise.all([
  initToggle({ key: HUSH_KEYS.netease, btn: neteaseBtn, hosts: ['music.163.com'], action: 'updateConfig' }),
  initToggle({ key: HUSH_KEYS.hn, btn: hnBtn, hosts: ['news.ycombinator.com'], action: 'updateHnConfig' }),
]).catch((e) => console.error(e)).finally(revealTiles);
