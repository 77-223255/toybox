// Hush — 网易云 Content Script 入口
//
// 由 popup 的单个 ON/OFF 开关统一控制，做五类事：
//   1) 换肤：站点自带 design token 主题系统（~80 个 token，dark 场景）。
//      页面脚本执行前先把 localStorage.currentTheme 写成 "dark"（避免闪白），
//      再用 <style>!important 把 token 盖成 Apple Music 深色（色板在 theme.js）。
//   2) 隐藏用不到的 UI（侧栏栏目 / logo / 右上角账户区 / 评论 / 已购徽标 /
//      进度条上的「高潮」小圆点；收藏只在底栏隐藏，VIP 与音质标识保留）
//   3) 中文 UI → 英文（侧栏栏目、页面 tab、表头、搜索页前缀…），见 ui.js
//   4) 整页背景 = 封面驱动的 Apple Music 动画 mesh（vendor/amlbg.js），见 backdrop.js
//   5) 布局与交互：侧栏 / 顶栏 / 底栏的热区自动显隐、全屏只留居中封面、
//      方向键控制播放、Esc 退出全屏，见 player.js
//
// 约定：不动会随构建变化的哈希类名，只用稳定 ID / 未混淆语义类名 / 前缀属性选择器。
//
// 文件划分（manifest.json 里按这个顺序加载，共享同一个 isolated world 全局作用域）：
//   theme.js    色板 / token / 皮肤样式表
//   ui.js       文案改写 + 隐藏
//   backdrop.js amlbg 背景
//   player.js   全屏状态 / 热区 / 键盘
//   boot.js     本条：生命周期与开关
// ─────────────────────────────────────────────────────────────

// 站点是 SPA：任何 DOM 变化都节流 400ms 后整体重跑一次
let uiObserver = null;
let uiTimer = 0;

// 观察目标会随页面结构变化（换页 / 重渲染），每次重跑都同步一遍
function syncDynamicTargets() {
  ensureVinylObserver();
  ensureBackdropWatcher();
  updateBackdropCover();
}

function syncUi() {
  applyRenames();
  syncDynamicTargets();
}

function startUiSync() {
  if (uiObserver) return;
  syncUi();
  uiObserver = new MutationObserver(() => {
    if (uiTimer) return;
    uiTimer = window.setTimeout(() => {
      uiTimer = 0;
      syncUi();
    }, 400);
  });
  uiObserver.observe(document.documentElement, { childList: true, subtree: true });
}

function stopUiSync() {
  if (uiObserver) {
    uiObserver.disconnect();
    uiObserver = null;
  }
  if (uiTimer) {
    clearTimeout(uiTimer);
    uiTimer = 0;
  }
}

// 本次页面加载里皮肤是否已经挂上（关了再开、开了再关都靠这个判断该不该"恢复原样"）
let skinOn = false;

function enable() {
  skinOn = true;
  applySkin();
  applyDarkTheme();
  startUiSync();
  startHotZones();
  startKeyboard();
  startBackdrop();
  kickBackdrop();
  lsSet(MIRROR_KEY, '1');
}

function disable() {
  // 从没启用过（例如配置本来就是关的、preApply 也没跑）：什么都别动，
  // 否则会把站点自己的配色（深色 / 红色主题）覆盖成我们的浅色 token。
  if (!skinOn && !skinMounted() && !document.getElementById(THEME_STYLE_ID)) {
    lsSet(MIRROR_KEY, '0');
    return;
  }
  skinOn = false;
  removeSkin();
  applyLightTheme();
  stopUiSync();
  stopVinylObserver();
  stopHotZones();
  stopKeyboard();
  stopBackdrop();
  lsSet(MIRROR_KEY, '0');
}

async function getConfig() {
  return new Promise((resolve) => {
    chrome.storage.sync.get(STORAGE_KEY, (result) => {
      resolve(result[STORAGE_KEY] || { enabled: true });
    });
  });
}

// 页面脚本执行前同步预判：镜像不是明确的 “0” 就先进深色（扩展默认开启）。
// 若随后从 chrome.storage 读到实际是关闭状态，会在 init 里立刻还原成浅色。
(function preApply() {
  try {
    if (lsGet(MIRROR_KEY) !== '0') {
      applyDarkTheme();
    }
  } catch (e) {
    /* 忽略 */
  }
})();

// getConfig 是异步的：如果用户在它返回之前就点了 popup 的开关，
// 那次的 enable/disable 不能被随后返回的旧配置覆盖，所以记一个标记。
let toggledByUser = false;

async function init() {
  const config = await getConfig();
  if (toggledByUser) return;
  if (config.enabled) enable();
  else disable();
}

// 同步注册消息监听：popup 在 getConfig 返回前点击也不会丢消息
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'updateConfig') {
    toggledByUser = true;
    if (request.enabled) enable();
    else disable();
    sendResponse({ success: true });
  }
});

init();
