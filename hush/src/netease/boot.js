// Hush — 网易云 Content Script 入口（popup 单个 ON/OFF 开关控制）
// 换肤 / 隐藏 UI / 英文化（ui.js）/ 封面背景（backdrop.js）/ 首页亮档（home.js）/ 全屏与热区（player.js）。
// manifest.json 按以下顺序加载，共享 isolated world 全局作用域；不动哈希类名，只用稳定 ID / 语义类名 / 前缀选择器。

// 站点是 SPA：任何 DOM 变化都节流 400ms 后整体重跑一次
let uiObserver = null;
let uiTimer = 0;

// 观察器 + 抓封面在多处复用。
function syncCover() {
  ensureBackdropWatcher();
  updateBackdropCover();
  // 进出首页要换背景配色档；轻路径（底栏在动）也可能跨路由，所以挂在两条路径都会走的这里
  if (typeof syncHomeBackdrop === 'function') syncHomeBackdrop();
}

function syncUi() {
  applyRenames();
  // 观察目标随换页 / 重渲染变化，每次重跑都同步一遍
  ensureVinylObserver();
  syncCover();
  // 顶栏热区的几何缓存：只有 HeaderRow 换了元素才作废（别每 400ms 强制布局）
  if (typeof syncHeaderSpanTarget === 'function') syncHeaderSpanTarget();
  // 底栏 / 侧栏节点可能整块重挂：补一遍 inert（焦点链）
  if (typeof refreshChromeInert === 'function') refreshChromeInert();
}

// 底栏的时间 / 进度 / 封面每秒都在变，只可能引起换封面；全站重命名对它无用。
// 别删轻路径：mutation 全落在底栏时只跑封面 / 背景，跳过十几趟全文档 query。
const BAR_SCOPE_SELECTOR =
  'footer, [class*="DefaultBarWrapper"], [class*="VinylPageBarWrapper"], [class*="StyledSliderContainer"]';

function inBarScope(node) {
  const el = node.nodeType === 1 ? node : node.parentElement;
  if (!el || !el.closest) return false;
  return !!el.closest(BAR_SCOPE_SELECTOR);
}

// 只看 target：childList 的增删节点必在 target 里；removedNodes 回调时已脱离文档
// （parentElement 为 null），查它永远是 false，轻路径会失效。
function onlyBarMutations(records) {
  for (let i = 0; i < records.length; i++) {
    if (!inBarScope(records[i].target)) return false;
  }
  return true;
}

// 这一窗口内的 mutation 是否都只在底栏里。
// 必须跨批次累积，否则紧跟底栏的路由切换会被当成轻路径，中文 UI 漏修。
let uiLight = false;

function startUiSync() {
  if (uiObserver) return;
  uiLight = true;
  syncUi();
  uiObserver = new MutationObserver((records) => {
    uiLight = uiLight && onlyBarMutations(records);
    if (uiTimer) return;
    uiTimer = window.setTimeout(() => {
      uiTimer = 0;
      const light = uiLight;
      uiLight = true; // 下一窗口默认按「都是底栏」起步，由第一批 records 决定
      if (document.hidden) return; // 后台标签页不扫，可见时 onUiVisibility 会补
      if (light) {
        // 轻路径：底栏封面（站点会写回 40y40）+ 封面 / 背景 + 进度条颜色
        if (typeof upscaleBarCover === 'function') upscaleBarCover();
        syncCover();
        return;
      }
      syncUi();
    }, 400);
  });
  uiObserver.observe(document.documentElement, { childList: true, subtree: true });
  // 后台标签页里我们跳过了同步，切回前台补一次（一次性，不常驻监听）
  document.addEventListener('visibilitychange', onUiVisibility, true);
}

function onUiVisibility() {
  if (document.hidden || !uiObserver) return;
  if (uiTimer) return;
  uiLight = false; // 被跳过的这段时间里发生过什么都不知道，按全量同步处理
  uiTimer = window.setTimeout(() => {
    uiTimer = 0;
    uiLight = true;
    syncUi();
  }, 200);
}

function stopUiSync() {
  document.removeEventListener('visibilitychange', onUiVisibility, true);
  uiLight = false;
  if (uiObserver) {
    uiObserver.disconnect();
    uiObserver = null;
  }
  if (uiTimer) {
    clearTimeout(uiTimer);
    uiTimer = 0;
  }
}

// 本次页面加载里皮肤是否已挂上（决定关闭时是否恢复原样）。
let skinOn = false;
let enableWait = null;

function enable() {
  // document_start 时 <html> 可能还没被解析出来（storage 回调偶尔早于它）：等根元素一出现立刻继续，
  // 否则 applySkin() 往 null 上 appendChild 会抛异常，整个 enable 后面全部不执行（箭头 / 封面点击就是这样丢的）。
  if (!document.documentElement) {
    if (!enableWait) {
      enableWait = new MutationObserver(() => {
        if (!document.documentElement) return;
        enableWait.disconnect();
        enableWait = null;
        enable();
      });
      enableWait.observe(document, { childList: true });
    }
    return;
  }
  skinOn = true;
  applySkin();
  applyDarkTheme();
  startUiSync();
  startHotZones();
  startKeyboard();
  startVinylGestures();
  startBackdrop();
  kickBackdrop();
  lsSet(MIRROR_KEY, '1');
}

function disable() {
  // 先取消等待根元素的 enableWait：否则早退分支会让它之后把皮肤又打开
  if (enableWait) {
    enableWait.disconnect();
    enableWait = null;
  }
  // 从没启用过：什么都别动，否则会把站点自己的深色 / 红色主题覆盖成浅色 token。
  if (!skinOn && !skinMounted() && !document.getElementById(THEME_STYLE_ID)) {
    lsSet(MIRROR_KEY, '0');
    return;
  }
  skinOn = false;
  restoreHiddenUi();
  removeSkin();
  applyLightTheme();
  stopUiSync();
  stopVinylObserver();
  stopHotZones();
  stopKeyboard();
  stopVinylGestures();
  stopBackdrop();
  lsSet(MIRROR_KEY, '0');
}

// 读配置：健壮版在 util.js（扩展上下文失效 / storage 报错都回落默认值）
function getConfig() {
  return readHushConfig(STORAGE_KEY);
}

// 页面脚本执行前预判：镜像不是 "0" 就进深色；随后 init 读到关闭会还原。
(function preApply() {
  try {
    if (lsGet(MIRROR_KEY) !== '0') {
      applyDarkTheme();
    }
  } catch (e) {
    /* 忽略 */
  }
})();

// getConfig 异步：别让随后返回的旧配置覆盖用户在返回前点开关的结果。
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
